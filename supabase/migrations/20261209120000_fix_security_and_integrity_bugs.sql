-- Migration: Fix security, RLS, trigger, idempotency, constraint, and audit integrity bugs
-- Safe & idempotent: backwards-compatible with existing frontend RPC signatures.

-- ============================================================================
-- 1. C4: Remove obsolete inventory_returns trigger that double-counted voided rows
--    (public.save_inventory_return already enforces full date-ordered stock
--     validation excluding voided documents via private.assert_stock_not_worse.)
-- ============================================================================
drop trigger if exists inventory_returns_validate_stock on public.inventory_returns;
drop function if exists public.validate_inventory_return_stock();

-- ============================================================================
-- 2. H12: Drop legacy per-owner unique constraints superseded by business-scoped keys
-- ============================================================================
alter table public.products drop constraint if exists products_owner_id_code_key;
alter table public.pharmacies drop constraint if exists pharmacies_owner_id_code_key;
alter table public.delivery_batches drop constraint if exists delivery_batches_owner_id_code_key;
alter table public.sales_reports drop constraint if exists sales_reports_owner_id_code_key;
alter table public.payments drop constraint if exists payments_owner_id_code_key;
alter table public.expenses drop constraint if exists expenses_owner_id_code_key;
drop index if exists public.delivery_items_one_product_per_batch;
drop index if exists public.sales_items_one_product_per_report;

-- ============================================================================
-- 3. H11: Normalize business_invites emails and enforce case-insensitive uniqueness
-- ============================================================================
delete from public.business_invites
where btrim(coalesce(email, '')) = '';

with ranked as (
  select
    id,
    row_number() over (
      partition by business_id, lower(btrim(email))
      order by updated_at desc, created_at desc, id desc
    ) as rn
  from public.business_invites
)
delete from public.business_invites
where id in (select id from ranked where rn > 1);

update public.business_invites
set email = lower(btrim(email)), updated_at = now()
where email <> lower(btrim(email));

create unique index if not exists business_invites_business_lower_email_key
  on public.business_invites(business_id, lower(email));

alter table public.business_invites drop constraint if exists business_invites_email_normalized_check;
alter table public.business_invites add constraint business_invites_email_normalized_check
  check (email = lower(btrim(email)) and email <> '');

-- ============================================================================
-- 4. H10 & H15: Harden business_members RLS & protect primary/sole business owner
-- ============================================================================
drop policy if exists "insert memberships" on public.business_members;
drop policy if exists "update memberships" on public.business_members;
drop policy if exists "delete memberships" on public.business_members;

-- Only allow:
-- (a) the primary owner bootstrapping their own business membership, or
-- (b) an authenticated user accepting an invite matching their JWT email.
-- Owners must invite new users via business_invites (cannot inject arbitrary user_ids).
create policy "insert memberships" on public.business_members for insert to authenticated
with check (
  (
    user_id = (select auth.uid())
    and role = 'owner'
    and exists (
      select 1 from public.businesses b
      where b.id = business_members.business_id
        and b.owner_id = (select auth.uid())
    )
  )
  or (
    user_id = (select auth.uid())
    and role = private.business_invite_role(business_id)
  )
);

-- Owners may update member profiles/roles within their business,
-- but may never demote the primary business owner (businesses.owner_id).
create policy "update memberships" on public.business_members for update to authenticated
using (private.is_business_owner(business_id))
with check (
  private.is_business_owner(business_id)
  and (
    role = 'owner'
    or not exists (
      select 1 from public.businesses b
      where b.id = business_members.business_id
        and b.owner_id = business_members.user_id
    )
  )
);

-- Owners may remove other non-primary members; non-primary members may leave voluntarily.
-- The primary business owner (businesses.owner_id) cannot be deleted by anyone.
create policy "delete memberships" on public.business_members for delete to authenticated
using (
  not exists (
    select 1 from public.businesses b
    where b.id = business_members.business_id
      and b.owner_id = business_members.user_id
  )
  and (
    (private.is_business_owner(business_id) and user_id <> (select auth.uid()))
    or user_id = (select auth.uid())
  )
);

-- Defense-in-depth trigger preventing primary owner removal/demotion or last-owner lockout.
create or replace function private.guard_business_owner_membership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_primary_owner uuid;
  v_other_owners integer;
begin
  select owner_id into v_primary_owner
  from public.businesses
  where id = old.business_id;

  -- Allow cascade deletion when the parent business itself is being deleted.
  if v_primary_owner is null then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  if tg_op = 'DELETE' then
    if old.user_id = v_primary_owner then
      raise exception 'Primary business owner cannot be removed.' using errcode = '42501';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' then
    if old.user_id = v_primary_owner and (new.role <> 'owner' or new.user_id <> old.user_id or new.business_id <> old.business_id) then
      raise exception 'Primary business owner cannot be demoted.' using errcode = '42501';
    end if;
    if old.role = 'owner' and new.role <> 'owner' then
      select count(*) into v_other_owners
      from public.business_members
      where business_id = old.business_id
        and user_id <> old.user_id
        and role = 'owner';
      if v_other_owners = 0 then
        raise exception 'Primary business owner cannot be demoted while sole owner.' using errcode = '42501';
      end if;
    end if;
    return new;
  end if;

  return new;
end;
$$;

revoke execute on function private.guard_business_owner_membership() from public, anon, authenticated;

drop trigger if exists business_members_guard_primary_owner on public.business_members;
create trigger business_members_guard_primary_owner
before update or delete on public.business_members
for each row execute function private.guard_business_owner_membership();

-- ============================================================================
-- 5. C5 & H11: Atomic invite acceptance RPC (supports role promotions cleanly)
-- ============================================================================
create or replace function public.accept_business_invite(p_invite_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  actor_email text := lower(btrim(coalesce((select auth.jwt()) ->> 'email', '')));
  v_invite public.business_invites%rowtype;
  v_primary_owner uuid;
  v_final_role text;
begin
  if actor is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  if actor_email = '' then
    raise exception 'Invite does not match your account.' using errcode = '42501';
  end if;

  select * into v_invite
  from public.business_invites
  where id = p_invite_id
    and lower(btrim(email)) = actor_email
  for update;

  if not found then
    raise exception 'Invite not found or does not match your account.' using errcode = 'P0002';
  end if;

  select owner_id into v_primary_owner
  from public.businesses
  where id = v_invite.business_id;

  v_final_role := case when v_primary_owner = actor then 'owner' else v_invite.role end;

  insert into public.business_members(business_id, user_id, email, role, display_name)
  values (v_invite.business_id, actor, actor_email, v_final_role, coalesce(v_invite.display_name, ''))
  on conflict (business_id, user_id) do update
  set email = excluded.email,
      role = case when v_primary_owner = actor then 'owner' else excluded.role end,
      display_name = case
        when btrim(excluded.display_name) <> '' then excluded.display_name
        else public.business_members.display_name
      end,
      updated_at = now();

  delete from public.business_invites where id = v_invite.id;

  insert into public.audit_logs(business_id, actor_id, action, entity, record_code, details)
  values (
    v_invite.business_id,
    actor,
    'accept',
    'invite',
    v_invite.email,
    jsonb_build_object('invite_id', v_invite.id, 'role', v_final_role, 'display_name', v_invite.display_name)
  );

  return jsonb_build_object('business_id', v_invite.business_id, 'role', v_final_role);
end;
$$;

revoke execute on function public.accept_business_invite(uuid) from public, anon;
grant execute on function public.accept_business_invite(uuid) to authenticated;

-- ============================================================================
-- 6. H13 & M16: Reject edits on voided documents, preserve original owner_id
--    on replaced line items, and record pre-edit line items in audit_logs.
-- ============================================================================
create or replace function private.save_delivery_base(p_request_id uuid, p_document jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := (p_document ->> 'business_id')::uuid;
  v_document_id uuid := nullif(p_document ->> 'id', '')::uuid;
  v_pharmacy_id uuid := (p_document ->> 'pharmacy_id')::uuid;
  v_document_date date := (p_document ->> 'date')::date;
  actor uuid;
  v_item_owner uuid;
  prior jsonb;
  existing_result jsonb;
  v_code text;
  v_keys text[];
  v_before_values jsonb;
  v_prior_items jsonb := '[]'::jsonb;
  line_count integer;
begin
  actor := private.assert_access(v_business_id, v_document_id is not null);
  existing_result := private.begin_request(p_request_id, actor, 'save_delivery', p_document);
  if existing_result is not null then return existing_result; end if;
  if v_document_date is null or not isfinite(v_document_date) or jsonb_typeof(p_document -> 'items') is distinct from 'array' then
    raise exception 'Date and product lines are required.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.pharmacies pharmacy where pharmacy.id = v_pharmacy_id and pharmacy.business_id = v_business_id) then
    raise exception 'Pharmacy does not belong to this business.' using errcode = '23503';
  end if;
  select to_jsonb(row) into prior
  from public.delivery_batches row
  where row.id = v_document_id and row.business_id = v_business_id
  for update;
  if v_document_id is not null and prior is null then
    raise exception 'Delivery was not found.' using errcode = 'P0002';
  end if;
  if prior is not null and prior ->> 'voided_at' is not null then
    raise exception 'Voided documents cannot be edited.' using errcode = '22023';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'product_id', item.product_id,
    'quantity_sent', item.quantity_sent,
    'purchase_price', item.purchase_price,
    'lot_number', item.lot_number,
    'expires_on', item.expires_on
  )), '[]'::jsonb)
  into v_prior_items
  from public.delivery_items item
  where item.batch_id = v_document_id and item.business_id = v_business_id;
  line_count := jsonb_array_length(p_document -> 'items');
  if line_count = 0 or exists (
    select 1 from jsonb_array_elements(p_document -> 'items') line
    where nullif(line ->> 'product_id', '') is null
      or nullif(line ->> 'quantity', '') is null
      or (line ->> 'quantity')::numeric <= 0
      or (line ->> 'quantity')::numeric <> trunc((line ->> 'quantity')::numeric)
      or (line ->> 'quantity')::numeric = 'NaN'::numeric
  ) then
    raise exception 'Every product line needs a positive whole-number quantity.' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_document -> 'items') line
    left join public.products product on product.id = (line ->> 'product_id')::uuid and product.business_id = v_business_id
    where product.id is null
  ) then
    raise exception 'Product does not belong to this business.' using errcode = '23503';
  end if;
  select array_agg(stock_key order by stock_key) into v_keys from (
    select distinct v_business_id::text || '|' || v_pharmacy_id::text || '|' || (line ->> 'product_id')::uuid::text stock_key
    from jsonb_array_elements(p_document -> 'items') line
    union
    select distinct old.business_id::text || '|' || batch.pharmacy_id::text || '|' || old.product_id::text
    from public.delivery_items old join public.delivery_batches batch on batch.id = old.batch_id
    where batch.id = v_document_id
  ) affected;
  v_before_values := private.lock_stock_keys(v_keys);
  if v_document_id is null then
    v_document_id := gen_random_uuid();
    v_code := private.next_code(v_business_id, 'delivery', 'DB');
    v_item_owner := actor;
    insert into public.delivery_batches(id, owner_id, business_id, code, date, pharmacy_id, notes)
    values (v_document_id, actor, v_business_id, v_code, v_document_date, v_pharmacy_id, coalesce(p_document ->> 'notes', ''));
  else
    v_code := prior ->> 'code';
    v_item_owner := coalesce((prior ->> 'owner_id')::uuid, actor);
    update public.delivery_batches batch
    set date = v_document_date, pharmacy_id = v_pharmacy_id, notes = coalesce(p_document ->> 'notes', ''), updated_at = now()
    where batch.id = v_document_id and batch.business_id = v_business_id;
    delete from public.delivery_items item where item.batch_id = v_document_id and item.business_id = v_business_id;
  end if;
  insert into public.delivery_items(owner_id, business_id, batch_id, product_id, quantity_sent, purchase_price)
  select v_item_owner, v_business_id, v_document_id, lines.product_id, lines.quantity::integer, coalesce(old.purchase_price, product.purchase_price)
  from (
    select (line ->> 'product_id')::uuid product_id, sum((line ->> 'quantity')::numeric) quantity
    from jsonb_array_elements(p_document -> 'items') line group by 1
  ) lines
  join public.products product on product.id = lines.product_id and product.business_id = v_business_id
  left join lateral (
    select snapshot.purchase_price
    from jsonb_to_recordset(v_prior_items) snapshot(product_id uuid, purchase_price numeric)
    where snapshot.product_id = lines.product_id limit 1
  ) old on true;
  perform private.assert_stock_not_worse(v_keys, v_before_values);
  insert into public.audit_logs(business_id, actor_id, action, entity, record_code, details)
  values (
    v_business_id,
    actor,
    case when prior is null then 'create' else 'update' end,
    'delivery',
    v_code,
    jsonb_build_object(
      'before', case when prior is null then null else prior || jsonb_build_object('items', v_prior_items) end,
      'after', p_document,
      'document_id', v_document_id
    )
  );
  return private.finish_request(p_request_id, jsonb_build_object('id', v_document_id, 'code', v_code));
end;
$$;

revoke execute on function private.save_delivery_base(uuid, jsonb) from public, anon, authenticated;

create or replace function public.save_sale(p_request_id uuid, p_document jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := (p_document ->> 'business_id')::uuid;
  v_document_id uuid := nullif(p_document ->> 'id', '')::uuid;
  v_pharmacy_id uuid := (p_document ->> 'pharmacy_id')::uuid;
  v_document_date date := (p_document ->> 'date')::date;
  actor uuid;
  v_item_owner uuid;
  prior jsonb;
  existing_result jsonb;
  v_code text;
  v_keys text[];
  v_before_values jsonb;
  v_prior_items jsonb := '[]'::jsonb;
  line_count integer;
begin
  actor := private.assert_access(v_business_id, v_document_id is not null);
  existing_result := private.begin_request(p_request_id, actor, 'save_sale', p_document);
  if existing_result is not null then return existing_result; end if;
  if v_document_date is null or not isfinite(v_document_date) or jsonb_typeof(p_document -> 'items') is distinct from 'array' then
    raise exception 'Date and product lines are required.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.pharmacies pharmacy where pharmacy.id = v_pharmacy_id and pharmacy.business_id = v_business_id) then
    raise exception 'Pharmacy does not belong to this business.' using errcode = '23503';
  end if;
  select to_jsonb(row) into prior
  from public.sales_reports row
  where row.id = v_document_id and row.business_id = v_business_id
  for update;
  if v_document_id is not null and prior is null then
    raise exception 'Sale was not found.' using errcode = 'P0002';
  end if;
  if prior is not null and prior ->> 'voided_at' is not null then
    raise exception 'Voided documents cannot be edited.' using errcode = '22023';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'product_id', item.product_id,
    'quantity_sold', item.quantity_sold,
    'purchase_price', item.purchase_price,
    'selling_price', item.selling_price
  )), '[]'::jsonb)
  into v_prior_items
  from public.sales_items item
  where item.report_id = v_document_id and item.business_id = v_business_id;
  line_count := jsonb_array_length(p_document -> 'items');
  if line_count = 0 or exists (
    select 1 from jsonb_array_elements(p_document -> 'items') line
    where nullif(line ->> 'product_id', '') is null
      or nullif(line ->> 'quantity', '') is null
      or (line ->> 'quantity')::numeric <= 0
      or (line ->> 'quantity')::numeric <> trunc((line ->> 'quantity')::numeric)
      or (line ->> 'quantity')::numeric = 'NaN'::numeric
  ) then
    raise exception 'Every product line needs a positive whole-number quantity.' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_document -> 'items') line
    left join public.products product on product.id = (line ->> 'product_id')::uuid and product.business_id = v_business_id
    where product.id is null
  ) then
    raise exception 'Product does not belong to this business.' using errcode = '23503';
  end if;
  select array_agg(stock_key order by stock_key) into v_keys from (
    select distinct v_business_id::text || '|' || v_pharmacy_id::text || '|' || (line ->> 'product_id')::uuid::text stock_key
    from jsonb_array_elements(p_document -> 'items') line
    union
    select distinct old.business_id::text || '|' || report.pharmacy_id::text || '|' || old.product_id::text
    from public.sales_items old join public.sales_reports report on report.id = old.report_id
    where report.id = v_document_id
  ) affected;
  v_before_values := private.lock_stock_keys(v_keys);
  if v_document_id is null then
    v_document_id := gen_random_uuid();
    v_code := private.next_code(v_business_id, 'sale', 'S');
    v_item_owner := actor;
    insert into public.sales_reports(id, owner_id, business_id, code, date, pharmacy_id, notes)
    values (v_document_id, actor, v_business_id, v_code, v_document_date, v_pharmacy_id, coalesce(p_document ->> 'notes', ''));
  else
    v_code := prior ->> 'code';
    v_item_owner := coalesce((prior ->> 'owner_id')::uuid, actor);
    update public.sales_reports report
    set date = v_document_date, pharmacy_id = v_pharmacy_id, notes = coalesce(p_document ->> 'notes', ''), updated_at = now()
    where report.id = v_document_id and report.business_id = v_business_id;
    delete from public.sales_items item where item.report_id = v_document_id and item.business_id = v_business_id;
  end if;
  insert into public.sales_items(owner_id, business_id, report_id, product_id, quantity_sold, purchase_price, selling_price)
  select v_item_owner, v_business_id, v_document_id, lines.product_id, lines.quantity::integer,
    coalesce(old.purchase_price, product.purchase_price), coalesce(old.selling_price, product.selling_price)
  from (
    select (line ->> 'product_id')::uuid product_id, sum((line ->> 'quantity')::numeric) quantity
    from jsonb_array_elements(p_document -> 'items') line group by 1
  ) lines
  join public.products product on product.id = lines.product_id and product.business_id = v_business_id
  left join lateral (
    select snapshot.purchase_price, snapshot.selling_price
    from jsonb_to_recordset(v_prior_items) snapshot(product_id uuid, purchase_price numeric, selling_price numeric)
    where snapshot.product_id = lines.product_id limit 1
  ) old on true;
  perform private.assert_stock_not_worse(v_keys, v_before_values);
  insert into public.audit_logs(business_id, actor_id, action, entity, record_code, details)
  values (
    v_business_id,
    actor,
    case when prior is null then 'create' else 'update' end,
    'sale',
    v_code,
    jsonb_build_object(
      'before', case when prior is null then null else prior || jsonb_build_object('items', v_prior_items) end,
      'after', p_document,
      'document_id', v_document_id
    )
  );
  return private.finish_request(p_request_id, jsonb_build_object('id', v_document_id, 'code', v_code));
end;
$$;

revoke execute on function public.save_sale(uuid, jsonb) from public, anon;
grant execute on function public.save_sale(uuid, jsonb) to authenticated;

create or replace function public.save_money_record(p_request_id uuid, p_kind text, p_document jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := (p_document ->> 'business_id')::uuid;
  v_document_id uuid := nullif(p_document ->> 'id', '')::uuid;
  v_document_date date := (p_document ->> 'date')::date;
  v_amount numeric := (p_document ->> 'amount')::numeric;
  actor uuid;
  owner_only boolean := p_kind in ('expense', 'supplier_payment') or v_document_id is not null;
  existing_result jsonb;
  prior jsonb;
  v_code text;
  prefix text;
begin
  actor := private.assert_access(v_business_id, owner_only);
  existing_result := private.begin_request(p_request_id, actor, 'save_' || p_kind, p_document);
  if existing_result is not null then return existing_result; end if;
  if p_kind not in ('payment', 'expense', 'supplier_payment') then
    raise exception 'Money record type is invalid.' using errcode = '22023';
  end if;
  if v_document_date is null or not isfinite(v_document_date) then
    raise exception 'Record date is required.' using errcode = '22023';
  end if;
  if v_amount is null or v_amount <= 0 or v_amount = 'NaN'::numeric then
    raise exception 'Amount must be greater than zero.' using errcode = '22023';
  end if;
  if p_kind = 'payment' then
    if not exists (select 1 from public.pharmacies pharmacy where pharmacy.id = (p_document ->> 'pharmacy_id')::uuid and pharmacy.business_id = v_business_id) then
      raise exception 'Pharmacy does not belong to this business.' using errcode = '23503';
    end if;
    select to_jsonb(row) into prior from public.payments row where row.id = v_document_id and row.business_id = v_business_id for update;
    prefix := 'PAY';
  elsif p_kind = 'expense' then
    if nullif(btrim(p_document ->> 'category'), '') is null then
      raise exception 'Expense category is required.' using errcode = '22023';
    end if;
    select to_jsonb(row) into prior from public.expenses row where row.id = v_document_id and row.business_id = v_business_id for update;
    prefix := 'E';
  else
    if nullif(btrim(p_document ->> 'supplier'), '') is null then
      raise exception 'Supplier is required.' using errcode = '22023';
    end if;
    select to_jsonb(row) into prior from public.supplier_payments row where row.id = v_document_id and row.business_id = v_business_id for update;
    prefix := 'SPAY';
  end if;
  if v_document_id is not null and prior is null then
    raise exception 'Money record was not found.' using errcode = 'P0002';
  end if;
  if prior is not null and prior ->> 'voided_at' is not null then
    raise exception 'Voided documents cannot be edited.' using errcode = '22023';
  end if;
  if v_document_id is null then
    v_document_id := gen_random_uuid();
    v_code := private.next_code(v_business_id, p_kind, prefix);
  else
    v_code := prior ->> 'code';
  end if;
  if p_kind = 'payment' then
    insert into public.payments(id, owner_id, business_id, code, date, pharmacy_id, amount_paid, notes)
    values (v_document_id, actor, v_business_id, v_code, v_document_date, (p_document ->> 'pharmacy_id')::uuid, v_amount, coalesce(p_document ->> 'notes', ''))
    on conflict (id) do update set date = excluded.date, pharmacy_id = excluded.pharmacy_id, amount_paid = excluded.amount_paid, notes = excluded.notes, updated_at = now();
  elsif p_kind = 'expense' then
    insert into public.expenses(id, owner_id, business_id, code, date, category, amount, notes)
    values (v_document_id, actor, v_business_id, v_code, v_document_date, btrim(p_document ->> 'category'), v_amount, coalesce(p_document ->> 'notes', ''))
    on conflict (id) do update set date = excluded.date, category = excluded.category, amount = excluded.amount, notes = excluded.notes, updated_at = now();
  else
    insert into public.supplier_payments(id, owner_id, business_id, code, date, amount, supplier, reference, notes)
    values (v_document_id, actor, v_business_id, v_code, v_document_date, v_amount, btrim(p_document ->> 'supplier'), coalesce(p_document ->> 'reference', ''), coalesce(p_document ->> 'notes', ''))
    on conflict (id) do update set date = excluded.date, amount = excluded.amount, supplier = excluded.supplier, reference = excluded.reference, notes = excluded.notes, updated_at = now();
  end if;
  insert into public.audit_logs(business_id, actor_id, action, entity, record_code, details)
  values (v_business_id, actor, case when prior is null then 'create' else 'update' end, replace(p_kind, '_', ' '), v_code, jsonb_build_object('before', prior, 'after', p_document, 'document_id', v_document_id));
  return private.finish_request(p_request_id, jsonb_build_object('id', v_document_id, 'code', v_code));
end;
$$;

revoke execute on function public.save_money_record(uuid, text, jsonb) from public, anon;
grant execute on function public.save_money_record(uuid, text, jsonb) to authenticated;

-- ============================================================================
-- 7. M15: Lock monthly_reviews and pharmacy_followups rows FOR UPDATE before upsert
-- ============================================================================
create or replace function public.save_business_check(p_request_id uuid, p_kind text, p_document jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  business uuid := (p_document ->> 'business_id')::uuid;
  actor uuid;
  prior jsonb;
  result_id uuid;
  old_record jsonb;
  target_pharmacy uuid;
  target_product uuid;
  target_date date;
  quantity numeric;
begin
  actor := private.assert_access(business, p_kind <> 'followup');
  prior := private.begin_request(p_request_id, actor, 'business_check:' || p_kind, p_document);
  if prior is not null then return prior; end if;
  if p_kind in ('stock_count', 'followup') then
    target_pharmacy := (p_document ->> 'pharmacy_id')::uuid;
    if not exists (select 1 from public.pharmacies p where p.id = target_pharmacy and p.business_id = business) then
      raise exception 'Pharmacy does not belong to this business.' using errcode = '23503';
    end if;
  end if;
  if p_kind = 'stock_count' then
    target_product := (p_document ->> 'product_id')::uuid;
    target_date := (p_document ->> 'date')::date;
    quantity := (p_document ->> 'quantity_counted')::numeric;
    if target_date is null or not isfinite(target_date) or target_date > (now() at time zone 'Asia/Jakarta')::date or quantity is null or quantity < 0 or quantity <> trunc(quantity) or quantity = 'NaN'::numeric then
      raise exception 'Date and nonnegative whole-number count are required.' using errcode = '22023';
    end if;
    if not exists (select 1 from public.products p where p.id = target_product and p.business_id = business) then
      raise exception 'Product does not belong to this business.' using errcode = '23503';
    end if;
    insert into public.stock_counts(business_id, owner_id, date, pharmacy_id, product_id, quantity_counted, notes)
    values (business, actor, target_date, target_pharmacy, target_product, quantity::integer, coalesce(p_document ->> 'notes', ''))
    returning id into result_id;
  elsif p_kind = 'monthly_review' then
    if coalesce(p_document ->> 'month', '') !~ '^\d{4}-(0[1-9]|1[0-2])$' then
      raise exception 'Valid review month is required.' using errcode = '22023';
    end if;
    target_date := ((p_document ->> 'month') || '-01')::date;
    if target_date >= date_trunc('month', now() at time zone 'Asia/Jakarta')::date then
      raise exception 'Review a completed calendar month.' using errcode = '22023';
    end if;
    if coalesce(p_document ->> 'source_hash', '') !~ '^[a-f0-9]{64}$' or jsonb_typeof(p_document -> 'summary') is distinct from 'object' then
      raise exception 'Review source and totals are required.' using errcode = '22023';
    end if;
    if (p_document -> 'checks' ->> 'costs')::boolean is distinct from true or (p_document -> 'checks' ->> 'expenses')::boolean is distinct from true or (p_document -> 'checks' ->> 'stock')::boolean is distinct from true then
      raise exception 'Confirm costs, expenses and stock before reviewing the month.' using errcode = '22023';
    end if;
    select to_jsonb(row) into old_record
    from public.monthly_reviews row
    where row.business_id = business and row.month = target_date
    for update;
    insert into public.monthly_reviews(business_id, owner_id, month, source_hash, summary, checks, notes)
    values (business, actor, target_date, p_document ->> 'source_hash', p_document -> 'summary', p_document -> 'checks', coalesce(p_document ->> 'notes', ''))
    on conflict (business_id, month) do update
    set owner_id = actor, source_hash = excluded.source_hash, summary = excluded.summary, checks = excluded.checks, notes = excluded.notes, updated_at = now()
    returning id into result_id;
  elsif p_kind = 'followup' then
    select to_jsonb(row) into old_record
    from public.pharmacy_followups row
    where row.business_id = business and row.pharmacy_id = target_pharmacy
    for update;
    insert into public.pharmacy_followups(business_id, owner_id, pharmacy_id, next_followup, due_date, notes)
    values (business, actor, target_pharmacy, nullif(p_document ->> 'next_followup', '')::date, nullif(p_document ->> 'due_date', '')::date, coalesce(p_document ->> 'notes', ''))
    on conflict (business_id, pharmacy_id) do update
    set owner_id = actor, next_followup = excluded.next_followup, due_date = excluded.due_date, notes = excluded.notes, updated_at = now()
    returning id into result_id;
  else
    raise exception 'Unknown business check.' using errcode = '22023';
  end if;
  insert into public.audit_logs(business_id, actor_id, action, entity, record_code, details)
  values (business, actor, case when old_record is null then 'create' else 'update' end, p_kind, result_id::text, jsonb_build_object('before', old_record, 'after', p_document, 'document_id', result_id));
  return private.finish_request(p_request_id, jsonb_build_object('id', result_id, 'kind', p_kind));
end;
$$;

revoke execute on function public.save_business_check(uuid, text, jsonb) from public, anon;
grant execute on function public.save_business_check(uuid, text, jsonb) to authenticated;

-- ============================================================================
-- 8. H14: Fix auth, cross-tenant lock/oracle & idempotency retry in
--    public.void_document and public.delete_master_record
-- ============================================================================
create or replace function private.find_existing_request(
  target_request_id uuid,
  target_actor_id uuid,
  target_operation text,
  target_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_hash text := encode(extensions.digest(target_payload::text, 'sha256'), 'hex');
  existing private.operation_requests%rowtype;
begin
  if target_request_id is null then
    raise exception 'Request identifier is required.' using errcode = '22023';
  end if;
  select * into existing
  from private.operation_requests
  where request_id = target_request_id
  for update;
  if not found then
    return null;
  end if;
  if existing.actor_id <> target_actor_id or existing.operation <> target_operation or existing.payload_hash <> target_hash then
    raise exception 'Request identifier was already used for a different operation.' using errcode = '22023';
  end if;
  return existing.result;
end;
$$;

revoke execute on function private.find_existing_request(uuid, uuid, text, jsonb) from public, anon, authenticated;

create or replace function public.void_document(p_request_id uuid, p_kind text, p_document_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid;
  actor uuid := (select auth.uid());
  prior jsonb;
  existing_result jsonb;
  v_code text;
  v_keys text[];
  v_before_values jsonb;
  payload jsonb := jsonb_build_object('kind', p_kind, 'id', p_document_id);
begin
  if actor is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  if p_kind not in ('delivery', 'sale', 'return', 'payment', 'expense', 'supplier_payment') then
    raise exception 'Document type is invalid.' using errcode = '22023';
  end if;

  existing_result := private.find_existing_request(p_request_id, actor, 'void_' || p_kind, payload);
  if existing_result is not null then return existing_result; end if;

  -- Scope lookup & FOR UPDATE lock strictly to businesses owned by actor (no cross-tenant lock or existence oracle).
  if p_kind = 'delivery' then
    select row.business_id, row.code, to_jsonb(row) into v_business_id, v_code, prior
    from public.delivery_batches row
    where row.id = p_document_id
      and exists (select 1 from public.business_members m where m.business_id = row.business_id and m.user_id = actor and m.role = 'owner')
    for update;
  elsif p_kind = 'sale' then
    select row.business_id, row.code, to_jsonb(row) into v_business_id, v_code, prior
    from public.sales_reports row
    where row.id = p_document_id
      and exists (select 1 from public.business_members m where m.business_id = row.business_id and m.user_id = actor and m.role = 'owner')
    for update;
  elsif p_kind = 'return' then
    select row.business_id, row.code, to_jsonb(row) into v_business_id, v_code, prior
    from public.inventory_returns row
    where row.id = p_document_id
      and exists (select 1 from public.business_members m where m.business_id = row.business_id and m.user_id = actor and m.role = 'owner')
    for update;
  elsif p_kind = 'payment' then
    select row.business_id, row.code, to_jsonb(row) into v_business_id, v_code, prior
    from public.payments row
    where row.id = p_document_id
      and exists (select 1 from public.business_members m where m.business_id = row.business_id and m.user_id = actor and m.role = 'owner')
    for update;
  elsif p_kind = 'expense' then
    select row.business_id, row.code, to_jsonb(row) into v_business_id, v_code, prior
    from public.expenses row
    where row.id = p_document_id
      and exists (select 1 from public.business_members m where m.business_id = row.business_id and m.user_id = actor and m.role = 'owner')
    for update;
  else
    select row.business_id, row.code, to_jsonb(row) into v_business_id, v_code, prior
    from public.supplier_payments row
    where row.id = p_document_id
      and exists (select 1 from public.business_members m where m.business_id = row.business_id and m.user_id = actor and m.role = 'owner')
    for update;
  end if;

  if prior is null then
    raise exception 'Document was not found.' using errcode = 'P0002';
  end if;

  actor := private.assert_access(v_business_id, true);
  existing_result := private.begin_request(p_request_id, actor, 'void_' || p_kind, payload);
  if existing_result is not null then return existing_result; end if;

  if prior ->> 'voided_at' is not null then
    return private.finish_request(p_request_id, jsonb_build_object('id', p_document_id, 'code', v_code, 'already_voided', true));
  end if;

  if p_kind = 'delivery' then
    select array_agg(stock_key order by stock_key) into v_keys from (
      select distinct v_business_id::text || '|' || batch.pharmacy_id::text || '|' || item.product_id::text stock_key
      from public.delivery_items item join public.delivery_batches batch on batch.id = item.batch_id where batch.id = p_document_id
    ) affected;
  elsif p_kind = 'return' then
    v_keys := array[v_business_id::text || '|' || (prior ->> 'pharmacy_id') || '|' || (prior ->> 'product_id')];
  elsif p_kind = 'sale' then
    select array_agg(stock_key order by stock_key) into v_keys from (
      select distinct v_business_id::text || '|' || report.pharmacy_id::text || '|' || item.product_id::text stock_key
      from public.sales_items item join public.sales_reports report on report.id = item.report_id where report.id = p_document_id
    ) affected;
  end if;

  v_before_values := private.lock_stock_keys(v_keys);

  if p_kind = 'delivery' then update public.delivery_batches set voided_at = now(), voided_by = actor, updated_at = now() where id = p_document_id;
  elsif p_kind = 'sale' then update public.sales_reports set voided_at = now(), voided_by = actor, updated_at = now() where id = p_document_id;
  elsif p_kind = 'return' then update public.inventory_returns set voided_at = now(), voided_by = actor, updated_at = now() where id = p_document_id;
  elsif p_kind = 'payment' then update public.payments set voided_at = now(), voided_by = actor, updated_at = now() where id = p_document_id;
  elsif p_kind = 'expense' then update public.expenses set voided_at = now(), voided_by = actor, updated_at = now() where id = p_document_id;
  else update public.supplier_payments set voided_at = now(), voided_by = actor, updated_at = now() where id = p_document_id; end if;

  perform private.assert_stock_not_worse(v_keys, v_before_values);

  insert into public.audit_logs(business_id, actor_id, action, entity, record_code, details)
  values (v_business_id, actor, 'void', replace(p_kind, '_', ' '), v_code, jsonb_build_object('before', prior, 'document_id', p_document_id));

  return private.finish_request(p_request_id, jsonb_build_object('id', p_document_id, 'code', v_code, 'voided', true));
end;
$$;

revoke execute on function public.void_document(uuid, text, uuid) from public, anon;
grant execute on function public.void_document(uuid, text, uuid) to authenticated;

create or replace function public.delete_master_record(p_request_id uuid, p_kind text, p_document_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid;
  actor uuid := (select auth.uid());
  prior jsonb;
  existing_result jsonb;
  v_code text;
  payload jsonb := jsonb_build_object('kind', p_kind, 'id', p_document_id);
begin
  if actor is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  if p_kind not in ('product', 'pharmacy') then
    raise exception 'Master record type is invalid.' using errcode = '22023';
  end if;

  -- Check completed idempotent result FIRST so retrying a completed delete returns the original result instead of P0002.
  existing_result := private.find_existing_request(p_request_id, actor, 'delete_' || p_kind, payload);
  if existing_result is not null then return existing_result; end if;

  -- Scope lookup & FOR UPDATE lock strictly to businesses owned by actor.
  if p_kind = 'product' then
    select row.business_id, row.code, to_jsonb(row) into v_business_id, v_code, prior
    from public.products row
    where row.id = p_document_id
      and exists (select 1 from public.business_members m where m.business_id = row.business_id and m.user_id = actor and m.role = 'owner')
    for update;
  else
    select row.business_id, row.code, to_jsonb(row) into v_business_id, v_code, prior
    from public.pharmacies row
    where row.id = p_document_id
      and exists (select 1 from public.business_members m where m.business_id = row.business_id and m.user_id = actor and m.role = 'owner')
    for update;
  end if;

  if prior is null then
    raise exception 'Master record was not found.' using errcode = 'P0002';
  end if;

  actor := private.assert_access(v_business_id, true);
  existing_result := private.begin_request(p_request_id, actor, 'delete_' || p_kind, payload);
  if existing_result is not null then return existing_result; end if;

  if p_kind = 'product' then
    if exists (select 1 from public.delivery_items where product_id = p_document_id)
      or exists (select 1 from public.sales_items where product_id = p_document_id)
      or exists (select 1 from public.inventory_returns where product_id = p_document_id)
      or exists (select 1 from public.stock_counts where product_id = p_document_id) then
      raise exception 'Product is already used and cannot be deleted.' using errcode = '23503';
    end if;
    delete from public.products where id = p_document_id;
  else
    if exists (select 1 from public.delivery_batches where pharmacy_id = p_document_id)
      or exists (select 1 from public.sales_reports where pharmacy_id = p_document_id)
      or exists (select 1 from public.inventory_returns where pharmacy_id = p_document_id)
      or exists (select 1 from public.payments where pharmacy_id = p_document_id)
      or exists (select 1 from public.stock_counts where pharmacy_id = p_document_id)
      or exists (select 1 from public.pharmacy_followups where pharmacy_id = p_document_id) then
      raise exception 'Pharmacy is already used and cannot be deleted.' using errcode = '23503';
    end if;
    delete from public.pharmacies where id = p_document_id;
  end if;

  insert into public.audit_logs(business_id, actor_id, action, entity, record_code, details)
  values (v_business_id, actor, 'delete', p_kind, v_code, jsonb_build_object('before', prior, 'document_id', p_document_id));

  return private.finish_request(p_request_id, jsonb_build_object('id', p_document_id, 'code', v_code, 'deleted', true));
end;
$$;

revoke execute on function public.delete_master_record(uuid, text, uuid) from public, anon;
grant execute on function public.delete_master_record(uuid, text, uuid) to authenticated;

-- ============================================================================
-- 9. L10: Protect historical ledger & audit records from auth.users CASCADE deletes
-- ============================================================================
do $$
declare
  rec record;
  target_tables text[][] := array[
    array['products', 'owner_id'],
    array['pharmacies', 'owner_id'],
    array['delivery_batches', 'owner_id'],
    array['delivery_items', 'owner_id'],
    array['sales_reports', 'owner_id'],
    array['sales_items', 'owner_id'],
    array['inventory_returns', 'owner_id'],
    array['payments', 'owner_id'],
    array['expenses', 'owner_id'],
    array['audit_logs', 'actor_id']
  ];
  pair text[];
  v_table text;
  v_col text;
  v_con text;
begin
  foreach pair slice 1 in array target_tables loop
    v_table := pair[1];
    v_col := pair[2];
    for rec in
      select c.conname
      from pg_constraint c
      join pg_class t on t.oid = c.conrelid
      join pg_namespace n on n.oid = t.relnamespace
      join pg_attribute a on a.attrelid = t.oid and a.attnum = any(c.conkey)
      where n.nspname = 'public'
        and t.relname = v_table
        and a.attname = v_col
        and c.contype = 'f'
        and array_length(c.conkey, 1) = 1
        and c.confrelid = 'auth.users'::regclass
    loop
      execute format('alter table public.%I drop constraint if exists %I', v_table, rec.conname);
    end loop;
    v_con := v_table || '_' || v_col || '_fkey';
    execute format(
      'alter table public.%I add constraint %I foreign key (%I) references auth.users(id) on delete restrict',
      v_table, v_con, v_col
    );
  end loop;
end;
$$;

-- ============================================================================
-- 10. Defense-in-depth: Enable RLS on internal private tables
--     (All access goes through SECURITY DEFINER RPCs owned by postgres.)
-- ============================================================================
alter table private.operation_requests enable row level security;
alter table private.code_counters enable row level security;

