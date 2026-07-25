create extension if not exists "pgcrypto";

create table if not exists businesses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users(id) on delete cascade,
  name text not null default 'My business',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists business_members (
  business_id uuid not null references businesses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  email text not null default '',
  role text not null check (role in ('owner', 'salesperson')),
  display_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (business_id, user_id)
);

create table if not exists business_invites (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  email text not null,
  role text not null check (role in ('owner', 'salesperson')),
  display_name text not null default '',
  invited_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, email)
);

create table if not exists audit_logs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  actor_id uuid not null references auth.users(id) on delete cascade,
  action text not null,
  entity text not null,
  record_code text default '',
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table business_members add column if not exists email text not null default '';
alter table business_members add column if not exists display_name text not null default '';
alter table business_invites add column if not exists display_name text not null default '';

create table if not exists products (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  code text not null,
  name text not null,
  supplier_name text default '',
  purchase_price numeric not null default 0,
  selling_price numeric not null default 0,
  notes text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, code)
);

create table if not exists pharmacies (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  code text not null,
  name text not null,
  address text default '',
  contact_person text default '',
  phone_number text default '',
  notes text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, code)
);

create table if not exists delivery_batches (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  code text not null,
  date date not null,
  pharmacy_id uuid not null references pharmacies(id) on delete restrict,
  notes text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, code)
);

create table if not exists delivery_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  batch_id uuid not null references delivery_batches(id) on delete cascade,
  product_id uuid not null references products(id) on delete restrict,
  quantity_sent integer not null check (quantity_sent > 0),
  purchase_price numeric not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists sales_reports (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  code text not null,
  date date not null,
  pharmacy_id uuid not null references pharmacies(id) on delete restrict,
  notes text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, code)
);

create table if not exists sales_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  report_id uuid not null references sales_reports(id) on delete cascade,
  product_id uuid not null references products(id) on delete restrict,
  quantity_sold integer not null check (quantity_sold > 0),
  purchase_price numeric not null default 0,
  selling_price numeric not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

with ranked as (
  select
    ctid,
    row_number() over (partition by owner_id, batch_id, product_id order by created_at, id) as row_number,
    sum(quantity_sent) over (partition by owner_id, batch_id, product_id) as total_quantity
  from delivery_items
)
update delivery_items item
set quantity_sent = ranked.total_quantity
from ranked
where item.ctid = ranked.ctid and ranked.row_number = 1;

with ranked as (
  select
    ctid,
    row_number() over (partition by owner_id, batch_id, product_id order by created_at, id) as row_number
  from delivery_items
)
delete from delivery_items item
using ranked
where item.ctid = ranked.ctid and ranked.row_number > 1;

with ranked as (
  select
    ctid,
    row_number() over (partition by owner_id, report_id, product_id order by created_at, id) as row_number,
    sum(quantity_sold) over (partition by owner_id, report_id, product_id) as total_quantity
  from sales_items
)
update sales_items item
set quantity_sold = ranked.total_quantity
from ranked
where item.ctid = ranked.ctid and ranked.row_number = 1;

with ranked as (
  select
    ctid,
    row_number() over (partition by owner_id, report_id, product_id order by created_at, id) as row_number
  from sales_items
)
delete from sales_items item
using ranked
where item.ctid = ranked.ctid and ranked.row_number > 1;

create unique index if not exists delivery_items_one_product_per_batch
on delivery_items(owner_id, batch_id, product_id);

create unique index if not exists sales_items_one_product_per_report
on sales_items(owner_id, report_id, product_id);

create table if not exists payments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  code text not null,
  date date not null,
  pharmacy_id uuid not null references pharmacies(id) on delete restrict,
  amount_paid numeric not null check (amount_paid > 0),
  notes text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, code)
);

create table if not exists expenses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  code text not null,
  date date not null,
  category text not null,
  amount numeric not null check (amount > 0),
  notes text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, code)
);

with owners as (
  select owner_id from products
  union select owner_id from pharmacies
  union select owner_id from delivery_batches
  union select owner_id from delivery_items
  union select owner_id from sales_reports
  union select owner_id from sales_items
  union select owner_id from payments
  union select owner_id from expenses
)
insert into businesses (owner_id, name)
select owner_id, 'My business'
from owners
where owner_id is not null
on conflict (owner_id) do nothing;

insert into business_members (business_id, user_id, role)
select id, owner_id, 'owner'
from businesses
on conflict (business_id, user_id) do update set role = 'owner';

alter table products add column if not exists business_id uuid;
alter table pharmacies add column if not exists business_id uuid;
alter table delivery_batches add column if not exists business_id uuid;
alter table delivery_items add column if not exists business_id uuid;
alter table sales_reports add column if not exists business_id uuid;
alter table sales_items add column if not exists business_id uuid;
alter table payments add column if not exists business_id uuid;
alter table expenses add column if not exists business_id uuid;

update products set business_id = businesses.id from businesses where products.business_id is null and products.owner_id = businesses.owner_id;
update pharmacies set business_id = businesses.id from businesses where pharmacies.business_id is null and pharmacies.owner_id = businesses.owner_id;
update delivery_batches set business_id = businesses.id from businesses where delivery_batches.business_id is null and delivery_batches.owner_id = businesses.owner_id;
update delivery_items set business_id = businesses.id from businesses where delivery_items.business_id is null and delivery_items.owner_id = businesses.owner_id;
update sales_reports set business_id = businesses.id from businesses where sales_reports.business_id is null and sales_reports.owner_id = businesses.owner_id;
update sales_items set business_id = businesses.id from businesses where sales_items.business_id is null and sales_items.owner_id = businesses.owner_id;
update payments set business_id = businesses.id from businesses where payments.business_id is null and payments.owner_id = businesses.owner_id;
update expenses set business_id = businesses.id from businesses where expenses.business_id is null and expenses.owner_id = businesses.owner_id;

alter table products alter column business_id set not null;
alter table pharmacies alter column business_id set not null;
alter table delivery_batches alter column business_id set not null;
alter table delivery_items alter column business_id set not null;
alter table sales_reports alter column business_id set not null;
alter table sales_items alter column business_id set not null;
alter table payments alter column business_id set not null;
alter table expenses alter column business_id set not null;

alter table products drop constraint if exists products_business_id_fkey;
alter table products
  add constraint products_business_id_fkey
  foreign key (business_id) references businesses(id) on delete cascade;

alter table pharmacies drop constraint if exists pharmacies_business_id_fkey;
alter table pharmacies
  add constraint pharmacies_business_id_fkey
  foreign key (business_id) references businesses(id) on delete cascade;

alter table delivery_batches drop constraint if exists delivery_batches_business_id_fkey;
alter table delivery_batches
  add constraint delivery_batches_business_id_fkey
  foreign key (business_id) references businesses(id) on delete cascade;

alter table delivery_items drop constraint if exists delivery_items_business_id_fkey;
alter table delivery_items
  add constraint delivery_items_business_id_fkey
  foreign key (business_id) references businesses(id) on delete cascade;

alter table sales_reports drop constraint if exists sales_reports_business_id_fkey;
alter table sales_reports
  add constraint sales_reports_business_id_fkey
  foreign key (business_id) references businesses(id) on delete cascade;

alter table sales_items drop constraint if exists sales_items_business_id_fkey;
alter table sales_items
  add constraint sales_items_business_id_fkey
  foreign key (business_id) references businesses(id) on delete cascade;

alter table payments drop constraint if exists payments_business_id_fkey;
alter table payments
  add constraint payments_business_id_fkey
  foreign key (business_id) references businesses(id) on delete cascade;

alter table expenses drop constraint if exists expenses_business_id_fkey;
alter table expenses
  add constraint expenses_business_id_fkey
  foreign key (business_id) references businesses(id) on delete cascade;

create unique index if not exists products_business_code_key on products(business_id, code);
create unique index if not exists pharmacies_business_code_key on pharmacies(business_id, code);
create unique index if not exists delivery_batches_business_code_key on delivery_batches(business_id, code);
create unique index if not exists sales_reports_business_code_key on sales_reports(business_id, code);
create unique index if not exists payments_business_code_key on payments(business_id, code);
create unique index if not exists expenses_business_code_key on expenses(business_id, code);
create unique index if not exists delivery_items_business_product_batch_key on delivery_items(business_id, batch_id, product_id);
create unique index if not exists sales_items_business_product_report_key on sales_items(business_id, report_id, product_id);

alter table delivery_batches drop constraint if exists delivery_batches_pharmacy_id_fkey;
alter table delivery_batches
  add constraint delivery_batches_pharmacy_id_fkey
  foreign key (pharmacy_id) references pharmacies(id) on delete restrict;

alter table delivery_items drop constraint if exists delivery_items_product_id_fkey;
alter table delivery_items
  add constraint delivery_items_product_id_fkey
  foreign key (product_id) references products(id) on delete restrict;

alter table sales_reports drop constraint if exists sales_reports_pharmacy_id_fkey;
alter table sales_reports
  add constraint sales_reports_pharmacy_id_fkey
  foreign key (pharmacy_id) references pharmacies(id) on delete restrict;

alter table sales_items drop constraint if exists sales_items_product_id_fkey;
alter table sales_items
  add constraint sales_items_product_id_fkey
  foreign key (product_id) references products(id) on delete restrict;

alter table delivery_items add column if not exists purchase_price numeric;
alter table sales_items add column if not exists purchase_price numeric;
alter table sales_items add column if not exists selling_price numeric;

update delivery_items
set purchase_price = products.purchase_price
from products
where delivery_items.purchase_price is null
  and delivery_items.product_id = products.id;

update sales_items
set purchase_price = products.purchase_price,
    selling_price = products.selling_price
from products
where (sales_items.purchase_price is null or sales_items.selling_price is null)
  and sales_items.product_id = products.id;

update delivery_items set purchase_price = 0 where purchase_price is null;
update sales_items set purchase_price = 0 where purchase_price is null;
update sales_items set selling_price = 0 where selling_price is null;

alter table delivery_items alter column purchase_price set default 0;
alter table delivery_items alter column purchase_price set not null;
alter table sales_items alter column purchase_price set default 0;
alter table sales_items alter column purchase_price set not null;
alter table sales_items alter column selling_price set default 0;
alter table sales_items alter column selling_price set not null;

alter table payments drop constraint if exists payments_pharmacy_id_fkey;
alter table payments
  add constraint payments_pharmacy_id_fkey
  foreign key (pharmacy_id) references pharmacies(id) on delete restrict;

alter table businesses enable row level security;
alter table business_members enable row level security;
alter table business_invites enable row level security;
alter table audit_logs enable row level security;
alter table products enable row level security;
alter table pharmacies enable row level security;
alter table delivery_batches enable row level security;
alter table delivery_items enable row level security;
alter table sales_reports enable row level security;
alter table sales_items enable row level security;
alter table payments enable row level security;
alter table expenses enable row level security;

create or replace function public.business_role(target_business_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role
  from public.business_members
  where business_id = target_business_id and user_id = auth.uid()
  limit 1
$$;

create or replace function public.is_business_member(target_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.business_role(target_business_id) is not null
$$;

create or replace function public.is_business_owner(target_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.business_role(target_business_id) = 'owner'
$$;

create or replace function public.business_invite_role(target_business_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role
  from public.business_invites
  where business_id = target_business_id and lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  limit 1
$$;

drop policy if exists "read businesses" on businesses;
drop policy if exists "insert own business" on businesses;
drop policy if exists "update own business" on businesses;
drop policy if exists "delete own business" on businesses;
drop policy if exists "read memberships" on business_members;
drop policy if exists "insert memberships" on business_members;
drop policy if exists "update memberships" on business_members;
drop policy if exists "delete memberships" on business_members;
drop policy if exists "read invites" on business_invites;
drop policy if exists "owner insert invites" on business_invites;
drop policy if exists "owner update invites" on business_invites;
drop policy if exists "delete invites" on business_invites;
drop policy if exists "owner read audit logs" on audit_logs;
drop policy if exists "member insert audit logs" on audit_logs;
drop policy if exists "own products" on products;
drop policy if exists "own pharmacies" on pharmacies;
drop policy if exists "own delivery batches" on delivery_batches;
drop policy if exists "own delivery items" on delivery_items;
drop policy if exists "own sales reports" on sales_reports;
drop policy if exists "own sales items" on sales_items;
drop policy if exists "own payments" on payments;
drop policy if exists "own expenses" on expenses;
drop policy if exists "member read products" on products;
drop policy if exists "owner manage products" on products;
drop policy if exists "member read pharmacies" on pharmacies;
drop policy if exists "owner manage pharmacies" on pharmacies;
drop policy if exists "member read delivery batches" on delivery_batches;
drop policy if exists "member insert delivery batches" on delivery_batches;
drop policy if exists "owner manage delivery batches" on delivery_batches;
drop policy if exists "member read delivery items" on delivery_items;
drop policy if exists "member insert delivery items" on delivery_items;
drop policy if exists "owner manage delivery items" on delivery_items;
drop policy if exists "member read sales reports" on sales_reports;
drop policy if exists "member insert sales reports" on sales_reports;
drop policy if exists "owner update sales reports" on sales_reports;
drop policy if exists "owner delete sales reports" on sales_reports;
drop policy if exists "member read sales items" on sales_items;
drop policy if exists "member insert sales items" on sales_items;
drop policy if exists "owner update sales items" on sales_items;
drop policy if exists "owner delete sales items" on sales_items;
drop policy if exists "member read payments" on payments;
drop policy if exists "member insert payments" on payments;
drop policy if exists "owner manage payments" on payments;
drop policy if exists "owner manage expenses" on expenses;

create policy "read businesses" on businesses for select using (owner_id = auth.uid() or public.is_business_member(id));
create policy "insert own business" on businesses for insert with check (owner_id = auth.uid());
create policy "update own business" on businesses for update using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "delete own business" on businesses for delete using (owner_id = auth.uid());

create policy "read memberships" on business_members for select using (user_id = auth.uid() or public.is_business_owner(business_id));
create policy "insert memberships" on business_members for insert with check (
  public.is_business_owner(business_id)
  or (
    user_id = auth.uid()
    and role = 'owner'
    and exists (select 1 from businesses where businesses.id = business_members.business_id and businesses.owner_id = auth.uid())
  )
  or (
    user_id = auth.uid()
    and role = public.business_invite_role(business_id)
  )
);
create policy "update memberships" on business_members for update using (public.is_business_owner(business_id)) with check (public.is_business_owner(business_id));
create policy "delete memberships" on business_members for delete using (public.is_business_owner(business_id) and user_id <> auth.uid());

create policy "read invites" on business_invites for select using (public.is_business_owner(business_id) or lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));
create policy "owner insert invites" on business_invites for insert with check (public.is_business_owner(business_id));
create policy "owner update invites" on business_invites for update using (public.is_business_owner(business_id)) with check (public.is_business_owner(business_id));
create policy "delete invites" on business_invites for delete using (public.is_business_owner(business_id) or lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));

create policy "owner read audit logs" on audit_logs for select using (public.is_business_owner(business_id));
create policy "member insert audit logs" on audit_logs for insert with check (public.is_business_member(business_id) and actor_id = auth.uid());

create policy "member read products" on products for select using (public.is_business_member(business_id));
create policy "owner manage products" on products for all using (public.is_business_owner(business_id)) with check (public.is_business_owner(business_id));

create policy "member read pharmacies" on pharmacies for select using (public.is_business_member(business_id));
create policy "owner manage pharmacies" on pharmacies for all using (public.is_business_owner(business_id)) with check (public.is_business_owner(business_id));

create policy "member read delivery batches" on delivery_batches for select using (public.is_business_member(business_id));
create policy "member insert delivery batches" on delivery_batches for insert with check (public.is_business_member(business_id) and owner_id = auth.uid());
create policy "owner manage delivery batches" on delivery_batches for all using (public.is_business_owner(business_id)) with check (public.is_business_owner(business_id));

create policy "member read delivery items" on delivery_items for select using (public.is_business_member(business_id));
create policy "member insert delivery items" on delivery_items for insert with check (public.is_business_member(business_id) and owner_id = auth.uid());
create policy "owner manage delivery items" on delivery_items for all using (public.is_business_owner(business_id)) with check (public.is_business_owner(business_id));

create policy "member read sales reports" on sales_reports for select using (public.is_business_member(business_id));
create policy "member insert sales reports" on sales_reports for insert with check (public.is_business_member(business_id) and owner_id = auth.uid());
create policy "owner update sales reports" on sales_reports for update using (public.is_business_owner(business_id)) with check (public.is_business_owner(business_id));
create policy "owner delete sales reports" on sales_reports for delete using (public.is_business_owner(business_id));

create policy "member read sales items" on sales_items for select using (public.is_business_member(business_id));
create policy "member insert sales items" on sales_items for insert with check (public.is_business_member(business_id) and owner_id = auth.uid());
create policy "owner update sales items" on sales_items for update using (public.is_business_owner(business_id)) with check (public.is_business_owner(business_id));
create policy "owner delete sales items" on sales_items for delete using (public.is_business_owner(business_id));

create policy "member read payments" on payments for select using (public.is_business_member(business_id));
create policy "member insert payments" on payments for insert with check (public.is_business_member(business_id) and owner_id = auth.uid());
create policy "owner manage payments" on payments for all using (public.is_business_owner(business_id)) with check (public.is_business_owner(business_id));
create policy "owner manage expenses" on expenses for all using (public.is_business_owner(business_id)) with check (public.is_business_owner(business_id));

create table if not exists inventory_returns (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  business_id uuid not null references businesses(id) on delete cascade,
  code text not null,
  date date not null,
  pharmacy_id uuid not null references pharmacies(id) on delete restrict,
  product_id uuid not null references products(id) on delete restrict,
  quantity_returned integer not null check (quantity_returned > 0),
  reason text not null check (reason in ('damaged', 'expired')),
  purchase_price numeric not null default 0 check (purchase_price >= 0),
  notes text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, code)
);

create index if not exists inventory_returns_owner_id_idx on inventory_returns(owner_id);
create index if not exists inventory_returns_pharmacy_id_idx on inventory_returns(pharmacy_id);
create index if not exists inventory_returns_product_id_idx on inventory_returns(product_id);
create index if not exists inventory_returns_stock_lookup_idx on inventory_returns(business_id, pharmacy_id, product_id);

alter table inventory_returns enable row level security;

drop policy if exists "member read inventory returns" on inventory_returns;
drop policy if exists "member insert inventory returns" on inventory_returns;
drop policy if exists "owner delete inventory returns" on inventory_returns;

create policy "member read inventory returns" on inventory_returns
for select to authenticated
using (public.is_business_member(business_id));

create policy "member insert inventory returns" on inventory_returns
for insert to authenticated
with check (public.is_business_member(business_id) and owner_id = (select auth.uid()));

create policy "owner delete inventory returns" on inventory_returns
for delete to authenticated
using (public.is_business_owner(business_id));

grant select, insert, delete on inventory_returns to authenticated;

create or replace function public.validate_inventory_return_stock()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  available_quantity bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended(new.business_id::text || ':' || new.pharmacy_id::text || ':' || new.product_id::text, 0));

  if not exists (
    select 1 from public.pharmacies
    where id = new.pharmacy_id and business_id = new.business_id
  ) then
    raise exception 'Pharmacy does not belong to this business.';
  end if;

  if not exists (
    select 1 from public.products
    where id = new.product_id and business_id = new.business_id
  ) then
    raise exception 'Product does not belong to this business.';
  end if;

  select greatest(0,
    coalesce((
      select sum(item.quantity_sent)
      from public.delivery_items item
      join public.delivery_batches batch on batch.id = item.batch_id
      where item.business_id = new.business_id
        and batch.pharmacy_id = new.pharmacy_id
        and item.product_id = new.product_id
    ), 0)
    - coalesce((
      select sum(item.quantity_sold)
      from public.sales_items item
      join public.sales_reports report on report.id = item.report_id
      where item.business_id = new.business_id
        and report.pharmacy_id = new.pharmacy_id
        and item.product_id = new.product_id
    ), 0)
    - coalesce((
      select sum(item.quantity_returned)
      from public.inventory_returns item
      where item.business_id = new.business_id
        and item.pharmacy_id = new.pharmacy_id
        and item.product_id = new.product_id
    ), 0)
  ) into available_quantity;

  if new.quantity_returned > available_quantity then
    raise exception 'Only % item(s) are available to return.', available_quantity
      using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke execute on function public.validate_inventory_return_stock() from public, anon, authenticated;

drop trigger if exists inventory_returns_validate_stock on inventory_returns;
create trigger inventory_returns_validate_stock
before insert on inventory_returns
for each row execute function public.validate_inventory_return_stock();
