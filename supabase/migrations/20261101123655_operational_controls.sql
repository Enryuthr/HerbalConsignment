create table public.stock_counts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete restrict,
  date date not null check (isfinite(date)),
  pharmacy_id uuid not null,
  product_id uuid not null,
  quantity_counted integer not null check (quantity_counted >= 0),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (pharmacy_id, business_id) references public.pharmacies(id, business_id) on delete restrict,
  foreign key (product_id, business_id) references public.products(id, business_id) on delete restrict
);
create index stock_counts_business_position_date on public.stock_counts(business_id, pharmacy_id, product_id, date);

create table public.monthly_reviews (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete restrict,
  month date not null check (isfinite(month) and extract(day from month) = 1),
  source_hash text not null check (source_hash ~ '^[a-f0-9]{64}$'),
  summary jsonb not null,
  checks jsonb not null,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, month)
);

create table public.pharmacy_followups (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete restrict,
  pharmacy_id uuid not null,
  next_followup date check (isfinite(next_followup)),
  due_date date check (isfinite(due_date)),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, pharmacy_id),
  foreign key (pharmacy_id, business_id) references public.pharmacies(id, business_id) on delete restrict
);

alter table public.stock_counts enable row level security;
alter table public.monthly_reviews enable row level security;
alter table public.pharmacy_followups enable row level security;
create policy "owner read physical counts" on public.stock_counts for select to authenticated using (private.is_business_owner(business_id));
create policy "owner read month reviews" on public.monthly_reviews for select to authenticated using (private.is_business_owner(business_id));
create policy "member read followups" on public.pharmacy_followups for select to authenticated using (private.is_business_member(business_id));
revoke all on public.stock_counts, public.monthly_reviews, public.pharmacy_followups from public, anon, authenticated;
grant select on public.stock_counts, public.monthly_reviews, public.pharmacy_followups to authenticated;

alter table public.delivery_items add column lot_number text;
alter table public.delivery_items add column expires_on date check (isfinite(expires_on));
alter table public.delivery_items add constraint delivery_lot_number_length check (length(lot_number) <= 120);

-- Retain the existing atomic stock/price/audit implementation behind the same public API.
alter function public.save_delivery(uuid, jsonb) set schema private;
alter function private.save_delivery(uuid, jsonb) rename to save_delivery_base;
revoke execute on function private.save_delivery_base(uuid, jsonb) from public, anon, authenticated;

create function public.save_delivery(p_request_id uuid, p_document jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid;
  prior jsonb;
  result jsonb;
  old_lots jsonb;
begin
  actor := private.assert_access((p_document ->> 'business_id')::uuid, nullif(p_document ->> 'id', '') is not null);
  prior := private.begin_request(p_request_id, actor, 'save_delivery', p_document);
  if prior is not null then return prior; end if;
  if jsonb_typeof(p_document -> 'items') is distinct from 'array' then raise exception 'Product lines are required.' using errcode = '22023'; end if;
  if exists (select 1 from jsonb_array_elements(p_document -> 'items') line where length(coalesce(line ->> 'lot_number', '')) > 120 or (nullif(line ->> 'expires_on', '') is not null and not isfinite((line ->> 'expires_on')::date))) then
    raise exception 'Batch number or expiry date is invalid.' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(p_document -> 'items') line group by line ->> 'product_id' having count(distinct jsonb_build_array(coalesce(line ->> 'lot_number', ''), coalesce(line ->> 'expires_on', ''))) > 1) then
    raise exception 'Use a separate delivery for different batches of the same product.' using errcode = '22023';
  end if;
  perform 1 from public.delivery_batches batch where batch.id = nullif(p_document ->> 'id', '')::uuid and batch.business_id = (p_document ->> 'business_id')::uuid for update;
  select coalesce(jsonb_agg(jsonb_build_object('product_id', item.product_id, 'lot_number', item.lot_number, 'expires_on', item.expires_on)), '[]'::jsonb) into old_lots
  from public.delivery_items item where item.batch_id = nullif(p_document ->> 'id', '')::uuid and item.business_id = (p_document ->> 'business_id')::uuid;
  result := private.save_delivery_base(p_request_id, p_document);
  update public.delivery_items item set lot_number = case when lines.has_lot then nullif(trim(lines.lot_number), '') else old.lot_number end, expires_on = case when lines.has_expiry then nullif(lines.expires_on, '')::date else old.expires_on end
  from (select (line ->> 'product_id')::uuid product_id, min(line ->> 'lot_number') lot_number, min(line ->> 'expires_on') expires_on, bool_or(line ? 'lot_number') has_lot, bool_or(line ? 'expires_on') has_expiry from jsonb_array_elements(p_document -> 'items') line group by 1) lines
  left join jsonb_to_recordset(old_lots) old(product_id uuid, lot_number text, expires_on date) on old.product_id = lines.product_id
  where item.batch_id = (result ->> 'id')::uuid and item.business_id = (p_document ->> 'business_id')::uuid and item.product_id = lines.product_id;
  return result;
end;
$$;

create function public.save_business_check(p_request_id uuid, p_kind text, p_document jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
    if not exists (select 1 from public.pharmacies p where p.id = target_pharmacy and p.business_id = business) then raise exception 'Pharmacy does not belong to this business.' using errcode = '23503'; end if;
  end if;
  if p_kind = 'stock_count' then
    target_product := (p_document ->> 'product_id')::uuid;
    target_date := (p_document ->> 'date')::date;
    quantity := (p_document ->> 'quantity_counted')::numeric;
    if target_date is null or not isfinite(target_date) or target_date > (now() at time zone 'Asia/Jakarta')::date or quantity is null or quantity < 0 or quantity <> trunc(quantity) or quantity = 'NaN'::numeric then raise exception 'Date and nonnegative whole-number count are required.' using errcode = '22023'; end if;
    if not exists (select 1 from public.products p where p.id = target_product and p.business_id = business) then raise exception 'Product does not belong to this business.' using errcode = '23503'; end if;
    insert into public.stock_counts(business_id, owner_id, date, pharmacy_id, product_id, quantity_counted, notes)
    values (business, actor, target_date, target_pharmacy, target_product, quantity::integer, coalesce(p_document ->> 'notes', '')) returning id into result_id;
  elsif p_kind = 'monthly_review' then
    if coalesce(p_document ->> 'month', '') !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'Valid review month is required.' using errcode = '22023'; end if;
    target_date := ((p_document ->> 'month') || '-01')::date;
    if target_date >= date_trunc('month', now() at time zone 'Asia/Jakarta')::date then raise exception 'Review a completed calendar month.' using errcode = '22023'; end if;
    if coalesce(p_document ->> 'source_hash', '') !~ '^[a-f0-9]{64}$' or jsonb_typeof(p_document -> 'summary') is distinct from 'object' then raise exception 'Review source and totals are required.' using errcode = '22023'; end if;
    if (p_document -> 'checks' ->> 'costs')::boolean is distinct from true or (p_document -> 'checks' ->> 'expenses')::boolean is distinct from true or (p_document -> 'checks' ->> 'stock')::boolean is distinct from true then raise exception 'Confirm costs, expenses and stock before reviewing the month.' using errcode = '22023'; end if;
    select to_jsonb(row) into old_record from public.monthly_reviews row where row.business_id = business and row.month = target_date;
    insert into public.monthly_reviews(business_id, owner_id, month, source_hash, summary, checks, notes)
    values (business, actor, target_date, p_document ->> 'source_hash', p_document -> 'summary', p_document -> 'checks', coalesce(p_document ->> 'notes', ''))
    on conflict (business_id, month) do update set owner_id = actor, source_hash = excluded.source_hash, summary = excluded.summary, checks = excluded.checks, notes = excluded.notes, updated_at = now() returning id into result_id;
  elsif p_kind = 'followup' then
    select to_jsonb(row) into old_record from public.pharmacy_followups row where row.business_id = business and row.pharmacy_id = target_pharmacy;
    insert into public.pharmacy_followups(business_id, owner_id, pharmacy_id, next_followup, due_date, notes)
    values (business, actor, target_pharmacy, nullif(p_document ->> 'next_followup', '')::date, nullif(p_document ->> 'due_date', '')::date, coalesce(p_document ->> 'notes', ''))
    on conflict (business_id, pharmacy_id) do update set owner_id = actor, next_followup = excluded.next_followup, due_date = excluded.due_date, notes = excluded.notes, updated_at = now() returning id into result_id;
  else
    raise exception 'Unknown business check.' using errcode = '22023';
  end if;
  insert into public.audit_logs(business_id, actor_id, action, entity, record_code, details)
  values (business, actor, case when old_record is null then 'create' else 'update' end, p_kind, result_id::text, jsonb_build_object('before', old_record, 'after', p_document, 'document_id', result_id));
  return private.finish_request(p_request_id, jsonb_build_object('id', result_id, 'kind', p_kind));
end;
$$;

revoke execute on function public.save_delivery(uuid, jsonb), public.save_business_check(uuid, text, jsonb) from public, anon;
grant execute on function public.save_delivery(uuid, jsonb), public.save_business_check(uuid, text, jsonb) to authenticated;
