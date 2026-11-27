create schema if not exists private;

alter table public.delivery_batches add column if not exists voided_at timestamptz;
alter table public.delivery_batches add column if not exists voided_by uuid references auth.users(id) on delete restrict;
alter table public.sales_reports add column if not exists voided_at timestamptz;
alter table public.sales_reports add column if not exists voided_by uuid references auth.users(id) on delete restrict;
alter table public.inventory_returns add column if not exists voided_at timestamptz;
alter table public.inventory_returns add column if not exists voided_by uuid references auth.users(id) on delete restrict;
alter table public.payments add column if not exists voided_at timestamptz;
alter table public.payments add column if not exists voided_by uuid references auth.users(id) on delete restrict;
alter table public.expenses add column if not exists voided_at timestamptz;
alter table public.expenses add column if not exists voided_by uuid references auth.users(id) on delete restrict;

create table if not exists public.supplier_payments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete restrict,
  business_id uuid not null references public.businesses(id) on delete cascade,
  code text not null,
  date date not null,
  amount numeric not null check (amount > 0 and amount <> 'NaN'::numeric),
  supplier text not null,
  reference text not null default '',
  notes text not null default '',
  voided_at timestamptz,
  voided_by uuid references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, code)
);

alter table public.supplier_payments enable row level security;

create table if not exists private.operation_requests (
  request_id uuid primary key,
  actor_id uuid not null references auth.users(id) on delete restrict,
  operation text not null,
  payload_hash text not null,
  result jsonb,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create table if not exists private.code_counters (
  business_id uuid not null references public.businesses(id) on delete cascade,
  entity text not null,
  value bigint not null check (value >= 0),
  primary key (business_id, entity)
);

create unique index if not exists products_id_business_key on public.products(id, business_id);
create unique index if not exists pharmacies_id_business_key on public.pharmacies(id, business_id);
create unique index if not exists delivery_batches_id_business_key on public.delivery_batches(id, business_id);
create unique index if not exists sales_reports_id_business_key on public.sales_reports(id, business_id);

alter table public.delivery_batches drop constraint if exists delivery_batches_pharmacy_business_fkey;
alter table public.delivery_batches add constraint delivery_batches_pharmacy_business_fkey
  foreign key (pharmacy_id, business_id) references public.pharmacies(id, business_id) on delete restrict;
alter table public.delivery_items drop constraint if exists delivery_items_batch_business_fkey;
alter table public.delivery_items add constraint delivery_items_batch_business_fkey
  foreign key (batch_id, business_id) references public.delivery_batches(id, business_id) on delete cascade;
alter table public.delivery_items drop constraint if exists delivery_items_product_business_fkey;
alter table public.delivery_items add constraint delivery_items_product_business_fkey
  foreign key (product_id, business_id) references public.products(id, business_id) on delete restrict;
alter table public.sales_reports drop constraint if exists sales_reports_pharmacy_business_fkey;
alter table public.sales_reports add constraint sales_reports_pharmacy_business_fkey
  foreign key (pharmacy_id, business_id) references public.pharmacies(id, business_id) on delete restrict;
alter table public.sales_items drop constraint if exists sales_items_report_business_fkey;
alter table public.sales_items add constraint sales_items_report_business_fkey
  foreign key (report_id, business_id) references public.sales_reports(id, business_id) on delete cascade;
alter table public.sales_items drop constraint if exists sales_items_product_business_fkey;
alter table public.sales_items add constraint sales_items_product_business_fkey
  foreign key (product_id, business_id) references public.products(id, business_id) on delete restrict;
alter table public.inventory_returns drop constraint if exists inventory_returns_pharmacy_business_fkey;
alter table public.inventory_returns add constraint inventory_returns_pharmacy_business_fkey
  foreign key (pharmacy_id, business_id) references public.pharmacies(id, business_id) on delete restrict;
alter table public.inventory_returns drop constraint if exists inventory_returns_product_business_fkey;
alter table public.inventory_returns add constraint inventory_returns_product_business_fkey
  foreign key (product_id, business_id) references public.products(id, business_id) on delete restrict;
alter table public.payments drop constraint if exists payments_pharmacy_business_fkey;
alter table public.payments add constraint payments_pharmacy_business_fkey
  foreign key (pharmacy_id, business_id) references public.pharmacies(id, business_id) on delete restrict;

create index if not exists audit_logs_actor_id_idx on public.audit_logs(actor_id);
create index if not exists audit_logs_business_created_idx on public.audit_logs(business_id, created_at desc);
create index if not exists business_invites_invited_by_idx on public.business_invites(invited_by);
create index if not exists business_members_user_id_idx on public.business_members(user_id);
create index if not exists delivery_batches_pharmacy_id_idx on public.delivery_batches(pharmacy_id);
create index if not exists delivery_items_batch_id_idx on public.delivery_items(batch_id);
create index if not exists delivery_items_product_id_idx on public.delivery_items(product_id);
create index if not exists payments_pharmacy_id_idx on public.payments(pharmacy_id);
create index if not exists sales_items_product_id_idx on public.sales_items(product_id);
create index if not exists sales_items_report_id_idx on public.sales_items(report_id);
create index if not exists sales_reports_pharmacy_id_idx on public.sales_reports(pharmacy_id);
create index if not exists supplier_payments_business_date_idx on public.supplier_payments(business_id, date);

create or replace function private.business_role(target_business_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select role
  from public.business_members
  where business_id = target_business_id and user_id = (select auth.uid())
  limit 1
$$;

create or replace function private.is_business_member(target_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null and private.business_role(target_business_id) is not null
$$;

create or replace function private.is_business_owner(target_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null and private.business_role(target_business_id) = 'owner'
$$;

create or replace function private.business_invite_role(target_business_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select role
  from public.business_invites
  where business_id = target_business_id
    and lower(email) = lower(coalesce((select auth.jwt()) ->> 'email', ''))
  limit 1
$$;

create or replace function private.assert_access(target_business_id uuid, owner_only boolean default false)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  actor_role text;
begin
  if actor is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  actor_role := private.business_role(target_business_id);
  if actor_role is null or (owner_only and actor_role <> 'owner') then
    raise exception 'Not permitted for this business.' using errcode = '42501';
  end if;
  return actor;
end;
$$;

create or replace function private.begin_request(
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
  insert into private.operation_requests(request_id, actor_id, operation, payload_hash)
  values (target_request_id, target_actor_id, target_operation, target_hash)
  on conflict (request_id) do nothing;

  select * into existing
  from private.operation_requests
  where request_id = target_request_id
  for update;

  if existing.actor_id <> target_actor_id or existing.operation <> target_operation or existing.payload_hash <> target_hash then
    raise exception 'Request identifier was already used for a different operation.' using errcode = '22023';
  end if;
  return existing.result;
end;
$$;

create or replace function private.finish_request(target_request_id uuid, target_result jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  update private.operation_requests
  set result = target_result, completed_at = clock_timestamp()
  where request_id = target_request_id;
  return target_result;
end;
$$;

create or replace function private.next_code(target_business_id uuid, target_entity text, target_prefix text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  next_value bigint;
begin
  insert into private.code_counters(business_id, entity, value)
  values (target_business_id, target_entity, 1)
  on conflict (business_id, entity) do update
  set value = private.code_counters.value + 1
  returning value into next_value;
  return target_prefix || lpad(next_value::text, 3, '0');
end;
$$;

insert into private.code_counters(business_id, entity, value)
select business_id, entity, max(number)
from (
  select business_id, 'product' entity, substring(code from '^P([0-9]+)$')::bigint number from public.products where code ~ '^P[0-9]+$'
  union all select business_id, 'pharmacy', substring(code from '^PH([0-9]+)$')::bigint from public.pharmacies where code ~ '^PH[0-9]+$'
  union all select business_id, 'delivery', substring(code from '^DB([0-9]+)$')::bigint from public.delivery_batches where code ~ '^DB[0-9]+$'
  union all select business_id, 'sale', substring(code from '^S([0-9]+)$')::bigint from public.sales_reports where code ~ '^S[0-9]+$'
  union all select business_id, 'return', substring(code from '^R([0-9]+)$')::bigint from public.inventory_returns where code ~ '^R[0-9]+$'
  union all select business_id, 'payment', substring(code from '^PAY([0-9]+)$')::bigint from public.payments where code ~ '^PAY[0-9]+$'
  union all select business_id, 'expense', substring(code from '^E([0-9]+)$')::bigint from public.expenses where code ~ '^E[0-9]+$'
) codes
group by business_id, entity
on conflict (business_id, entity) do update
set value = greatest(private.code_counters.value, excluded.value);

create or replace function private.stock_timeline(target_business_id uuid, target_pharmacy_id uuid, target_product_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with daily as (
    select movement_date, sum(delta) delta
    from (
      select batch.date movement_date, item.quantity_sent::bigint delta
      from public.delivery_items item
      join public.delivery_batches batch on batch.id = item.batch_id
      where item.business_id = target_business_id
        and batch.business_id = target_business_id
        and batch.pharmacy_id = target_pharmacy_id
        and item.product_id = target_product_id
        and batch.voided_at is null
      union all
      select report.date, -item.quantity_sold::bigint
      from public.sales_items item
      join public.sales_reports report on report.id = item.report_id
      where item.business_id = target_business_id
        and report.business_id = target_business_id
        and report.pharmacy_id = target_pharmacy_id
        and item.product_id = target_product_id
        and report.voided_at is null
      union all
      select item.date, -item.quantity_returned::bigint
      from public.inventory_returns item
      where item.business_id = target_business_id
        and item.pharmacy_id = target_pharmacy_id
        and item.product_id = target_product_id
        and item.voided_at is null
    ) movements
    group by movement_date
  ), balances as (
    select movement_date, sum(delta) over (order by movement_date rows unbounded preceding) balance
    from daily
  )
  select coalesce(jsonb_agg(jsonb_build_object('date', movement_date, 'balance', balance) order by movement_date), '[]'::jsonb)
  from balances
$$;

create or replace function private.lock_stock_keys(target_keys text[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  stock_key text;
  before_values jsonb := '{}'::jsonb;
  v_business_id uuid;
  v_pharmacy_id uuid;
  v_product_id uuid;
begin
  foreach stock_key in array coalesce(target_keys, array[]::text[]) loop
    perform pg_advisory_xact_lock(hashtextextended(stock_key, 0));
    v_business_id := split_part(stock_key, '|', 1)::uuid;
    v_pharmacy_id := split_part(stock_key, '|', 2)::uuid;
    v_product_id := split_part(stock_key, '|', 3)::uuid;
    before_values := before_values || jsonb_build_object(stock_key, private.stock_timeline(v_business_id, v_pharmacy_id, v_product_id));
  end loop;
  return before_values;
end;
$$;

create or replace function private.assert_stock_not_worse(target_keys text[], before_values jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  stock_key text;
  before_timeline jsonb;
  after_timeline jsonb;
begin
  foreach stock_key in array coalesce(target_keys, array[]::text[]) loop
    before_timeline := coalesce(before_values -> stock_key, '[]'::jsonb);
    after_timeline := private.stock_timeline(
      split_part(stock_key, '|', 1)::uuid,
      split_part(stock_key, '|', 2)::uuid,
      split_part(stock_key, '|', 3)::uuid
    );
    if exists (
      with before_rows as (
        select row.date, row.balance
        from jsonb_to_recordset(before_timeline) row(date date, balance bigint)
      ), after_rows as (
        select row.date, row.balance
        from jsonb_to_recordset(after_timeline) row(date date, balance bigint)
      ), dates as (
        select date from before_rows union select date from after_rows
      )
      select 1
      from dates point
      cross join lateral (
        select coalesce((select balance from before_rows where date <= point.date order by date desc limit 1), 0) balance
      ) before_at
      cross join lateral (
        select coalesce((select balance from after_rows where date <= point.date order by date desc limit 1), 0) balance
      ) after_at
      where after_at.balance < least(0, before_at.balance)
    ) then
      raise exception 'Stock would become negative on the transaction date.' using errcode = '23514';
    end if;
  end loop;
end;
$$;

create or replace function public.save_delivery(p_request_id uuid, p_document jsonb)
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
  if v_document_date is null or not isfinite(v_document_date) or jsonb_typeof(p_document -> 'items') is distinct from 'array' then raise exception 'Date and product lines are required.' using errcode = '22023'; end if;
  if not exists (select 1 from public.pharmacies pharmacy where pharmacy.id = v_pharmacy_id and pharmacy.business_id = v_business_id) then raise exception 'Pharmacy does not belong to this business.' using errcode = '23503'; end if;
  select to_jsonb(row) into prior from public.delivery_batches row where row.id = v_document_id and row.business_id = v_business_id for update;
  select coalesce(jsonb_agg(jsonb_build_object('product_id', item.product_id, 'purchase_price', item.purchase_price)), '[]'::jsonb)
  into v_prior_items from public.delivery_items item where item.batch_id = v_document_id and item.business_id = v_business_id;
  if v_document_id is not null and prior is null then raise exception 'Delivery was not found.' using errcode = 'P0002'; end if;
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
  ) then raise exception 'Product does not belong to this business.' using errcode = '23503'; end if;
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
    insert into public.delivery_batches(id, owner_id, business_id, code, date, pharmacy_id, notes)
    values (v_document_id, actor, v_business_id, v_code, v_document_date, v_pharmacy_id, coalesce(p_document ->> 'notes', ''));
  else
    v_code := prior ->> 'code';
    update public.delivery_batches batch set date = v_document_date, pharmacy_id = v_pharmacy_id, notes = coalesce(p_document ->> 'notes', ''), updated_at = now()
    where batch.id = v_document_id and batch.business_id = v_business_id;
    delete from public.delivery_items item where item.batch_id = v_document_id and item.business_id = v_business_id;
  end if;
  insert into public.delivery_items(owner_id, business_id, batch_id, product_id, quantity_sent, purchase_price)
  select actor, v_business_id, v_document_id, lines.product_id, lines.quantity::integer, coalesce(old.purchase_price, product.purchase_price)
  from (
    select (line ->> 'product_id')::uuid product_id, sum((line ->> 'quantity')::numeric) quantity
    from jsonb_array_elements(p_document -> 'items') line group by 1
  ) lines
  join public.products product on product.id = lines.product_id and product.business_id = v_business_id
  left join lateral (
    select snapshot.purchase_price from jsonb_to_recordset(v_prior_items) snapshot(product_id uuid, purchase_price numeric)
    where snapshot.product_id = lines.product_id limit 1
  ) old on true;
  perform private.assert_stock_not_worse(v_keys, v_before_values);
  insert into public.audit_logs(business_id, actor_id, action, entity, record_code, details)
  values (v_business_id, actor, case when prior is null then 'create' else 'update' end, 'delivery', v_code, jsonb_build_object('before', prior, 'after', p_document, 'document_id', v_document_id));
  return private.finish_request(p_request_id, jsonb_build_object('id', v_document_id, 'code', v_code));
end;
$$;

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
  if v_document_date is null or not isfinite(v_document_date) or jsonb_typeof(p_document -> 'items') is distinct from 'array' then raise exception 'Date and product lines are required.' using errcode = '22023'; end if;
  if not exists (select 1 from public.pharmacies pharmacy where pharmacy.id = v_pharmacy_id and pharmacy.business_id = v_business_id) then raise exception 'Pharmacy does not belong to this business.' using errcode = '23503'; end if;
  select to_jsonb(row) into prior from public.sales_reports row where row.id = v_document_id and row.business_id = v_business_id for update;
  select coalesce(jsonb_agg(jsonb_build_object('product_id', item.product_id, 'purchase_price', item.purchase_price, 'selling_price', item.selling_price)), '[]'::jsonb)
  into v_prior_items from public.sales_items item where item.report_id = v_document_id and item.business_id = v_business_id;
  if v_document_id is not null and prior is null then raise exception 'Sale was not found.' using errcode = 'P0002'; end if;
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
  ) then raise exception 'Product does not belong to this business.' using errcode = '23503'; end if;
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
    insert into public.sales_reports(id, owner_id, business_id, code, date, pharmacy_id, notes)
    values (v_document_id, actor, v_business_id, v_code, v_document_date, v_pharmacy_id, coalesce(p_document ->> 'notes', ''));
  else
    v_code := prior ->> 'code';
    update public.sales_reports report set date = v_document_date, pharmacy_id = v_pharmacy_id, notes = coalesce(p_document ->> 'notes', ''), updated_at = now()
    where report.id = v_document_id and report.business_id = v_business_id;
    delete from public.sales_items item where item.report_id = v_document_id and item.business_id = v_business_id;
  end if;
  insert into public.sales_items(owner_id, business_id, report_id, product_id, quantity_sold, purchase_price, selling_price)
  select actor, v_business_id, v_document_id, lines.product_id, lines.quantity::integer,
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
  values (v_business_id, actor, case when prior is null then 'create' else 'update' end, 'sale', v_code, jsonb_build_object('before', prior, 'after', p_document, 'document_id', v_document_id));
  return private.finish_request(p_request_id, jsonb_build_object('id', v_document_id, 'code', v_code));
end;
$$;

create or replace function public.save_inventory_return(p_request_id uuid, p_document jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := (p_document ->> 'business_id')::uuid;
  v_pharmacy_id uuid := (p_document ->> 'pharmacy_id')::uuid;
  v_product_id uuid := (p_document ->> 'product_id')::uuid;
  v_quantity numeric := (p_document ->> 'quantity')::numeric;
  v_document_date date := (p_document ->> 'date')::date;
  actor uuid;
  existing_result jsonb;
  v_document_id uuid := gen_random_uuid();
  v_code text;
  v_keys text[];
  v_before_values jsonb;
begin
  actor := private.assert_access(v_business_id, false);
  existing_result := private.begin_request(p_request_id, actor, 'save_inventory_return', p_document);
  if existing_result is not null then return existing_result; end if;
  if v_document_date is null or not isfinite(v_document_date) then raise exception 'Return date is required.' using errcode = '22023'; end if;
  if v_quantity is null or v_quantity <= 0 or v_quantity <> trunc(v_quantity) or v_quantity = 'NaN'::numeric then raise exception 'Return quantity must be a positive whole number.' using errcode = '22023'; end if;
  if p_document ->> 'reason' is null or p_document ->> 'reason' not in ('damaged', 'expired') then raise exception 'Return reason is invalid.' using errcode = '22023'; end if;
  if not exists (select 1 from public.pharmacies pharmacy where pharmacy.id = v_pharmacy_id and pharmacy.business_id = v_business_id) then raise exception 'Pharmacy does not belong to this business.' using errcode = '23503'; end if;
  if not exists (select 1 from public.products product where product.id = v_product_id and product.business_id = v_business_id) then raise exception 'Product does not belong to this business.' using errcode = '23503'; end if;
  v_keys := array[v_business_id::text || '|' || v_pharmacy_id::text || '|' || v_product_id::text];
  v_before_values := private.lock_stock_keys(v_keys);
  v_code := private.next_code(v_business_id, 'return', 'R');
  insert into public.inventory_returns(id, owner_id, business_id, code, date, pharmacy_id, product_id, quantity_returned, reason, purchase_price, notes)
  select v_document_id, actor, v_business_id, v_code, v_document_date, v_pharmacy_id, v_product_id, v_quantity::integer, p_document ->> 'reason', product.purchase_price, coalesce(p_document ->> 'notes', '')
  from public.products product where product.id = v_product_id and product.business_id = v_business_id;
  perform private.assert_stock_not_worse(v_keys, v_before_values);
  insert into public.audit_logs(business_id, actor_id, action, entity, record_code, details)
  values (v_business_id, actor, 'create', 'inventory return', v_code, p_document || jsonb_build_object('document_id', v_document_id));
  return private.finish_request(p_request_id, jsonb_build_object('id', v_document_id, 'code', v_code));
end;
$$;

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
  if p_kind not in ('payment', 'expense', 'supplier_payment') then raise exception 'Money record type is invalid.' using errcode = '22023'; end if;
  if v_document_date is null or not isfinite(v_document_date) then raise exception 'Record date is required.' using errcode = '22023'; end if;
  if v_amount is null or v_amount <= 0 or v_amount = 'NaN'::numeric then raise exception 'Amount must be greater than zero.' using errcode = '22023'; end if;
  if p_kind = 'payment' then
    if not exists (select 1 from public.pharmacies pharmacy where pharmacy.id = (p_document ->> 'pharmacy_id')::uuid and pharmacy.business_id = v_business_id) then raise exception 'Pharmacy does not belong to this business.' using errcode = '23503'; end if;
    select to_jsonb(row) into prior from public.payments row where row.id = v_document_id and row.business_id = v_business_id for update;
    prefix := 'PAY';
  elsif p_kind = 'expense' then
    if nullif(btrim(p_document ->> 'category'), '') is null then raise exception 'Expense category is required.' using errcode = '22023'; end if;
    select to_jsonb(row) into prior from public.expenses row where row.id = v_document_id and row.business_id = v_business_id for update;
    prefix := 'E';
  else
    if nullif(btrim(p_document ->> 'supplier'), '') is null then raise exception 'Supplier is required.' using errcode = '22023'; end if;
    select to_jsonb(row) into prior from public.supplier_payments row where row.id = v_document_id and row.business_id = v_business_id for update;
    prefix := 'SPAY';
  end if;
  if v_document_id is not null and prior is null then raise exception 'Money record was not found.' using errcode = 'P0002'; end if;
  if v_document_id is null then v_document_id := gen_random_uuid(); v_code := private.next_code(v_business_id, p_kind, prefix); else v_code := prior ->> 'code'; end if;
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

create or replace function public.save_master_record(p_request_id uuid, p_kind text, p_document jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid := (p_document ->> 'business_id')::uuid;
  v_document_id uuid := nullif(p_document ->> 'id', '')::uuid;
  actor uuid;
  existing_result jsonb;
  prior jsonb;
  v_code text;
begin
  actor := private.assert_access(v_business_id, true);
  existing_result := private.begin_request(p_request_id, actor, 'save_' || p_kind, p_document);
  if existing_result is not null then return existing_result; end if;
  if p_kind not in ('product', 'pharmacy') or nullif(btrim(p_document ->> 'name'), '') is null then raise exception 'Master record is invalid.' using errcode = '22023'; end if;
  if p_kind = 'product' then
    if (p_document ->> 'purchase_price')::numeric is null or (p_document ->> 'selling_price')::numeric is null
      or (p_document ->> 'purchase_price')::numeric < 0 or (p_document ->> 'selling_price')::numeric < 0
      or (p_document ->> 'purchase_price')::numeric = 'NaN'::numeric or (p_document ->> 'selling_price')::numeric = 'NaN'::numeric
    then raise exception 'Prices must be valid non-negative values.' using errcode = '22023'; end if;
    select to_jsonb(row) into prior from public.products row where row.id = v_document_id and row.business_id = v_business_id for update;
  else
    select to_jsonb(row) into prior from public.pharmacies row where row.id = v_document_id and row.business_id = v_business_id for update;
  end if;
  if v_document_id is not null and prior is null then raise exception 'Master record was not found.' using errcode = 'P0002'; end if;
  if v_document_id is null then v_document_id := gen_random_uuid(); v_code := private.next_code(v_business_id, p_kind, case when p_kind = 'product' then 'P' else 'PH' end); else v_code := prior ->> 'code'; end if;
  if p_kind = 'product' then
    insert into public.products(id, owner_id, business_id, code, name, supplier_name, purchase_price, selling_price, notes)
    values (v_document_id, actor, v_business_id, v_code, btrim(p_document ->> 'name'), coalesce(p_document ->> 'supplier_name', ''), (p_document ->> 'purchase_price')::numeric, (p_document ->> 'selling_price')::numeric, coalesce(p_document ->> 'notes', ''))
    on conflict (id) do update set name = excluded.name, supplier_name = excluded.supplier_name, purchase_price = excluded.purchase_price, selling_price = excluded.selling_price, notes = excluded.notes, updated_at = now();
  else
    insert into public.pharmacies(id, owner_id, business_id, code, name, address, contact_person, phone_number, notes)
    values (v_document_id, actor, v_business_id, v_code, btrim(p_document ->> 'name'), coalesce(p_document ->> 'address', ''), coalesce(p_document ->> 'contact_person', ''), coalesce(p_document ->> 'phone_number', ''), coalesce(p_document ->> 'notes', ''))
    on conflict (id) do update set name = excluded.name, address = excluded.address, contact_person = excluded.contact_person, phone_number = excluded.phone_number, notes = excluded.notes, updated_at = now();
  end if;
  insert into public.audit_logs(business_id, actor_id, action, entity, record_code, details)
  values (v_business_id, actor, case when prior is null then 'create' else 'update' end, p_kind, v_code, jsonb_build_object('before', prior, 'after', p_document, 'document_id', v_document_id));
  return private.finish_request(p_request_id, jsonb_build_object('id', v_document_id, 'code', v_code));
end;
$$;

create or replace function public.void_document(p_request_id uuid, p_kind text, p_document_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid;
  actor uuid;
  prior jsonb;
  existing_result jsonb;
  v_code text;
  v_keys text[];
  v_before_values jsonb;
  payload jsonb := jsonb_build_object('kind', p_kind, 'id', p_document_id);
begin
  if p_kind = 'delivery' then select row.business_id, row.code, to_jsonb(row) into v_business_id, v_code, prior from public.delivery_batches row where row.id = p_document_id for update;
  elsif p_kind = 'sale' then select row.business_id, row.code, to_jsonb(row) into v_business_id, v_code, prior from public.sales_reports row where row.id = p_document_id for update;
  elsif p_kind = 'return' then select row.business_id, row.code, to_jsonb(row) into v_business_id, v_code, prior from public.inventory_returns row where row.id = p_document_id for update;
  elsif p_kind = 'payment' then select row.business_id, row.code, to_jsonb(row) into v_business_id, v_code, prior from public.payments row where row.id = p_document_id for update;
  elsif p_kind = 'expense' then select row.business_id, row.code, to_jsonb(row) into v_business_id, v_code, prior from public.expenses row where row.id = p_document_id for update;
  elsif p_kind = 'supplier_payment' then select row.business_id, row.code, to_jsonb(row) into v_business_id, v_code, prior from public.supplier_payments row where row.id = p_document_id for update;
  else raise exception 'Document type is invalid.' using errcode = '22023'; end if;
  if prior is null then raise exception 'Document was not found.' using errcode = 'P0002'; end if;
  actor := private.assert_access(v_business_id, true);
  existing_result := private.begin_request(p_request_id, actor, 'void_' || p_kind, payload);
  if existing_result is not null then return existing_result; end if;
  if prior ->> 'voided_at' is not null then return private.finish_request(p_request_id, jsonb_build_object('id', p_document_id, 'code', v_code, 'already_voided', true)); end if;
  if p_kind = 'delivery' then
    select array_agg(stock_key order by stock_key) into v_keys from (
      select distinct v_business_id::text || '|' || batch.pharmacy_id::text || '|' || item.product_id::text stock_key
      from public.delivery_items item join public.delivery_batches batch on batch.id = item.batch_id where batch.id = p_document_id
    ) affected;
  elsif p_kind = 'return' then v_keys := array[v_business_id::text || '|' || (prior ->> 'pharmacy_id') || '|' || (prior ->> 'product_id')];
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

create or replace function public.delete_master_record(p_request_id uuid, p_kind text, p_document_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business_id uuid;
  actor uuid;
  prior jsonb;
  existing_result jsonb;
  v_code text;
  payload jsonb := jsonb_build_object('kind', p_kind, 'id', p_document_id);
begin
  if p_kind = 'product' then
    select row.business_id, row.code, to_jsonb(row) into v_business_id, v_code, prior from public.products row where row.id = p_document_id for update;
  elsif p_kind = 'pharmacy' then
    select row.business_id, row.code, to_jsonb(row) into v_business_id, v_code, prior from public.pharmacies row where row.id = p_document_id for update;
  else
    raise exception 'Master record type is invalid.' using errcode = '22023';
  end if;
  if prior is null then raise exception 'Master record was not found.' using errcode = 'P0002'; end if;
  actor := private.assert_access(v_business_id, true);
  existing_result := private.begin_request(p_request_id, actor, 'delete_' || p_kind, payload);
  if existing_result is not null then return existing_result; end if;
  if p_kind = 'product' then
    if exists (select 1 from public.delivery_items where product_id = p_document_id)
      or exists (select 1 from public.sales_items where product_id = p_document_id)
      or exists (select 1 from public.inventory_returns where product_id = p_document_id) then
      raise exception 'Product is already used and cannot be deleted.' using errcode = '23503';
    end if;
    delete from public.products where id = p_document_id;
  else
    if exists (select 1 from public.delivery_batches where pharmacy_id = p_document_id)
      or exists (select 1 from public.sales_reports where pharmacy_id = p_document_id)
      or exists (select 1 from public.inventory_returns where pharmacy_id = p_document_id)
      or exists (select 1 from public.payments where pharmacy_id = p_document_id) then
      raise exception 'Pharmacy is already used and cannot be deleted.' using errcode = '23503';
    end if;
    delete from public.pharmacies where id = p_document_id;
  end if;
  insert into public.audit_logs(business_id, actor_id, action, entity, record_code, details)
  values (v_business_id, actor, 'delete', p_kind, v_code, jsonb_build_object('before', prior, 'document_id', p_document_id));
  return private.finish_request(p_request_id, jsonb_build_object('id', p_document_id, 'code', v_code, 'deleted', true));
end;
$$;

revoke all on schema private from public, anon, authenticated;
revoke all on all tables in schema private from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_business_member(uuid) to authenticated;
grant execute on function private.is_business_owner(uuid) to authenticated;
grant execute on function private.business_invite_role(uuid) to authenticated;

grant select on public.supplier_payments to authenticated;
grant execute on function public.save_delivery(uuid, jsonb) to authenticated;
grant execute on function public.save_sale(uuid, jsonb) to authenticated;
grant execute on function public.save_inventory_return(uuid, jsonb) to authenticated;
grant execute on function public.save_money_record(uuid, text, jsonb) to authenticated;
grant execute on function public.save_master_record(uuid, text, jsonb) to authenticated;
grant execute on function public.void_document(uuid, text, uuid) to authenticated;
grant execute on function public.delete_master_record(uuid, text, uuid) to authenticated;
revoke execute on function public.save_delivery(uuid, jsonb) from public, anon;
revoke execute on function public.save_sale(uuid, jsonb) from public, anon;
revoke execute on function public.save_inventory_return(uuid, jsonb) from public, anon;
revoke execute on function public.save_money_record(uuid, text, jsonb) from public, anon;
revoke execute on function public.save_master_record(uuid, text, jsonb) from public, anon;
revoke execute on function public.void_document(uuid, text, uuid) from public, anon;
revoke execute on function public.delete_master_record(uuid, text, uuid) from public, anon;

drop policy if exists "owner read supplier payments" on public.supplier_payments;
create policy "owner read supplier payments" on public.supplier_payments
for select to authenticated using (private.is_business_owner(business_id));
