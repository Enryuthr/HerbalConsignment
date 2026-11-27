\set ON_ERROR_STOP on

do $$
begin
  if has_table_privilege('authenticated', 'public.sales_reports', 'INSERT') then
    raise exception 'Authenticated users still have direct INSERT on sales reports.';
  end if;
  if has_table_privilege('authenticated', 'public.products', 'UPDATE') then
    raise exception 'Authenticated users still have direct UPDATE on products.';
  end if;
  if has_table_privilege('authenticated', 'public.audit_logs', 'INSERT') then
    raise exception 'Authenticated users can forge audit entries.';
  end if;
  if has_function_privilege('anon', 'public.save_sale(uuid,jsonb)', 'EXECUTE') then
    raise exception 'Anonymous users can execute transaction RPCs.';
  end if;
  if to_regprocedure('public.is_business_owner(uuid)') is not null then
    raise exception 'Legacy public authorization helper still exists.';
  end if;
  if has_schema_privilege('authenticated', 'private', 'USAGE') then
    raise exception 'Authenticated users can access the private schema directly.';
  end if;
end;
$$;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);

do $$
begin
  if (select count(*) from public.products) <> 2 then
    raise exception 'Owner can read outside their business or cannot read their own products.';
  end if;
  begin
    insert into public.sales_reports(owner_id, business_id, code, date, pharmacy_id)
    values (
      '00000000-0000-0000-0000-000000000001',
      '10000000-0000-0000-0000-000000000001',
      'DIRECT-WRITE',
      '2026-09-12',
      '30000000-0000-0000-0000-000000000001'
    );
    raise exception 'Direct sale INSERT succeeded.';
  exception when insufficient_privilege then null;
  end;
end;
$$;

select public.save_money_record(
  '60000000-0000-0000-0000-000000000001',
  'supplier_payment',
  '{"business_id":"10000000-0000-0000-0000-000000000001","date":"2026-09-12","amount":125000,"supplier":"Pemasok A","reference":"INV-1","notes":"Lunas"}'::jsonb
);

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);
do $$
begin
  if (select count(*) from public.products) <> 2 then
    raise exception 'Salesperson cannot read their business products.';
  end if;
  if (select count(*) from public.expenses) <> 0 then
    raise exception 'Salesperson can read owner-only expenses.';
  end if;
  if (select count(*) from public.supplier_payments) <> 0 then
    raise exception 'Salesperson can read owner-only supplier payments.';
  end if;
end;
$$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', false);
do $$
begin
  if (select count(*) from public.products) <> 1 then
    raise exception 'Unrelated owner has cross-business product visibility.';
  end if;
end;
$$;

reset role;
set role anon;
do $$
begin
  if (select count(*) from public.products) <> 0 then
    raise exception 'Anonymous user can read products.';
  end if;
  begin
    perform public.save_sale(
      '60000000-0000-0000-0000-000000000002',
      '{}'::jsonb
    );
    raise exception 'Anonymous transaction RPC call succeeded.';
  exception when insufficient_privilege or undefined_function then null;
  end;
end;
$$;
reset role;

select 'enforcement assertions passed' result;
