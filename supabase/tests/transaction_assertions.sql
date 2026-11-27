\set ON_ERROR_STOP on

insert into auth.users(id, email) values
  ('00000000-0000-0000-0000-000000000001', 'owner@example.test'),
  ('00000000-0000-0000-0000-000000000002', 'seller@example.test'),
  ('00000000-0000-0000-0000-000000000003', 'other@example.test');

insert into public.businesses(id, owner_id, name) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Usaha A'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000003', 'Usaha B');

insert into public.business_members(business_id, user_id, email, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'owner@example.test', 'owner'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'seller@example.test', 'salesperson'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000003', 'other@example.test', 'owner');

insert into public.products(id, owner_id, business_id, code, name, purchase_price, selling_price) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'P001', 'Produk A', 10000, 15000),
  ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'P002', 'Produk B', 8000, 12000),
  ('20000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000002', 'P001', 'Produk Usaha B', 5000, 7000);

insert into public.pharmacies(id, owner_id, business_id, code, name) values
  ('30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'PH001', 'Apotek A'),
  ('30000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000002', 'PH001', 'Apotek B');

grant select on all tables in schema public to authenticated;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);

do $$
declare
  first_result jsonb;
  retry_result jsonb;
  delivery_id uuid;
  sale_result jsonb;
  sale_id uuid;
begin
  first_result := public.save_delivery(
    '40000000-0000-0000-0000-000000000001',
    '{"business_id":"10000000-0000-0000-0000-000000000001","date":"2026-09-10","pharmacy_id":"30000000-0000-0000-0000-000000000001","notes":"Awal","items":[{"product_id":"20000000-0000-0000-0000-000000000001","quantity":5},{"product_id":"20000000-0000-0000-0000-000000000001","quantity":2}]}'::jsonb
  );
  retry_result := public.save_delivery(
    '40000000-0000-0000-0000-000000000001',
    '{"business_id":"10000000-0000-0000-0000-000000000001","date":"2026-09-10","pharmacy_id":"30000000-0000-0000-0000-000000000001","notes":"Awal","items":[{"product_id":"20000000-0000-0000-0000-000000000001","quantity":5},{"product_id":"20000000-0000-0000-0000-000000000001","quantity":2}]}'::jsonb
  );
  if first_result is distinct from retry_result then raise exception 'Idempotent retry returned a different result.'; end if;
  delivery_id := (first_result ->> 'id')::uuid;
  if (select count(*) from public.delivery_batches where id = delivery_id) <> 1 then raise exception 'Retry duplicated the delivery.'; end if;
  if (select count(*) from public.delivery_items where batch_id = delivery_id) <> 1 then raise exception 'Duplicate product lines were not merged.'; end if;
  if (select quantity_sent from public.delivery_items where batch_id = delivery_id) <> 7 then raise exception 'Merged quantity is incorrect.'; end if;
  if (select count(*) from public.audit_logs where entity = 'delivery' and details ->> 'document_id' = delivery_id::text) <> 1 then raise exception 'Retry duplicated the audit entry.'; end if;

  begin
    perform public.save_delivery(
      '40000000-0000-0000-0000-000000000001',
      '{"business_id":"10000000-0000-0000-0000-000000000001","date":"2026-09-10","pharmacy_id":"30000000-0000-0000-0000-000000000001","notes":"Payload berbeda","items":[{"product_id":"20000000-0000-0000-0000-000000000001","quantity":7}]}'::jsonb
    );
    raise exception 'A reused request identifier accepted a different payload.';
  exception when sqlstate '22023' then null;
  end;

  begin
    perform public.save_delivery(
      '40000000-0000-0000-0000-000000000002',
      jsonb_build_object('id', delivery_id, 'business_id', '10000000-0000-0000-0000-000000000001', 'date', '2026-09-11', 'pharmacy_id', '30000000-0000-0000-0000-000000000001', 'notes', 'Tidak boleh tersimpan', 'items', jsonb_build_array(jsonb_build_object('product_id', '20000000-0000-0000-0000-000000000003', 'quantity', 1)))
    );
    raise exception 'A cross-business line was accepted.';
  exception when foreign_key_violation then null;
  end;
  if (select date from public.delivery_batches where id = delivery_id) <> date '2026-09-10' then raise exception 'Failed edit changed the original header.'; end if;
  if (select quantity_sent from public.delivery_items where batch_id = delivery_id) <> 7 then raise exception 'Failed edit changed the original lines.'; end if;

  begin
    perform public.save_sale(
      '40000000-0000-0000-0000-000000000003',
      '{"business_id":"10000000-0000-0000-0000-000000000001","date":"2026-09-09","pharmacy_id":"30000000-0000-0000-0000-000000000001","items":[{"product_id":"20000000-0000-0000-0000-000000000001","quantity":1}]}'::jsonb
    );
    raise exception 'A future delivery justified a backdated sale.';
  exception when check_violation then null;
  end;

  sale_result := public.save_sale(
    '40000000-0000-0000-0000-000000000004',
    '{"business_id":"10000000-0000-0000-0000-000000000001","date":"2026-09-10","pharmacy_id":"30000000-0000-0000-0000-000000000001","notes":"Terjual","items":[{"product_id":"20000000-0000-0000-0000-000000000001","quantity":6}]}'::jsonb
  );
  sale_id := (sale_result ->> 'id')::uuid;
  if (select count(*) from public.audit_logs where entity = 'sale' and details ->> 'document_id' = sale_id::text) <> 1 then raise exception 'Successful sale does not have exactly one audit entry.'; end if;

  begin
    perform public.save_inventory_return(
      '40000000-0000-0000-0000-000000000005',
      '{"business_id":"10000000-0000-0000-0000-000000000001","date":"2026-09-10","pharmacy_id":"30000000-0000-0000-0000-000000000001","product_id":"20000000-0000-0000-0000-000000000001","quantity":2,"reason":"damaged"}'::jsonb
    );
    raise exception 'Return consumed more stock than remained.';
  exception when check_violation then null;
  end;
end;
$$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', false);
do $$
begin
  begin
    perform public.save_sale(
      '40000000-0000-0000-0000-000000000006',
      '{"business_id":"10000000-0000-0000-0000-000000000002","date":"2026-09-10","pharmacy_id":"30000000-0000-0000-0000-000000000002","items":[{"product_id":"20000000-0000-0000-0000-000000000001","quantity":1}]}'::jsonb
    );
    raise exception 'A cross-business product was accepted.';
  exception when foreign_key_violation then null;
  end;
end;
$$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);
do $$
begin
  begin
    perform public.save_money_record(
      '40000000-0000-0000-0000-000000000007', 'expense',
      '{"business_id":"10000000-0000-0000-0000-000000000001","date":"2026-09-10","amount":1000,"category":"Gasoline"}'::jsonb
    );
    raise exception 'A salesperson created an owner-only expense.';
  exception when insufficient_privilege then null;
  end;
end;
$$;

reset role;

insert into public.sales_reports(id, owner_id, business_id, code, date, pharmacy_id)
values ('50000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'LEGACY-NEGATIVE', '2026-08-01', '30000000-0000-0000-0000-000000000001');
insert into public.sales_items(owner_id, business_id, report_id, product_id, quantity_sold, purchase_price, selling_price)
values ('00000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', 1, 8000, 12000);

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
select public.save_delivery(
  '40000000-0000-0000-0000-000000000008',
  '{"business_id":"10000000-0000-0000-0000-000000000001","date":"2026-08-02","pharmacy_id":"30000000-0000-0000-0000-000000000001","items":[{"product_id":"20000000-0000-0000-0000-000000000002","quantity":1}]}'::jsonb
);
reset role;

do $$
begin
  if (select count(*) from public.delivery_batches) <> 2 then raise exception 'Unexpected delivery count after assertions.'; end if;
  if (select count(*) from public.sales_reports) <> 2 then raise exception 'Unexpected sale count after assertions.'; end if;
end;
$$;

select 'transaction assertions passed' result;
