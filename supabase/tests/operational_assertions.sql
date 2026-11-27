\set ON_ERROR_STOP on
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
do $$
declare
  original jsonb := '{"business_id":"10000000-0000-0000-0000-000000000001","date":"2026-09-20","pharmacy_id":"30000000-0000-0000-0000-000000000001","items":[{"product_id":"20000000-0000-0000-0000-000000000002","quantity":5,"lot_number":"LOT-A","expires_on":"2027-01-31"}]}'::jsonb;
  result jsonb;
  updated jsonb;
  item_price numeric;
  count_id uuid;
begin
  result := public.save_delivery('80000000-0000-0000-0000-000000000001', original);
  if public.save_delivery('80000000-0000-0000-0000-000000000001', original) <> result then raise exception 'Delivery retry result changed'; end if;
  select purchase_price into item_price from public.delivery_items where batch_id = (result ->> 'id')::uuid;
  perform public.save_master_record('80000000-0000-0000-0000-000000000002', 'product', '{"business_id":"10000000-0000-0000-0000-000000000001","id":"20000000-0000-0000-0000-000000000002","name":"Produk batch","purchase_price":40000,"selling_price":60000}');
  updated := jsonb_set(original, '{id}', result -> 'id');
  updated := jsonb_set(updated, '{items,0,lot_number}', '"LOT-B"');
  perform public.save_delivery('80000000-0000-0000-0000-000000000003', updated);
  perform public.save_delivery('80000000-0000-0000-0000-000000000001', original);
  if not exists (select 1 from public.delivery_items where batch_id = (result ->> 'id')::uuid and lot_number = 'LOT-B' and purchase_price = item_price) then raise exception 'Retry overwrote metadata or edit changed historical cost'; end if;
  updated := updated #- '{items,0,lot_number}' #- '{items,0,expires_on}';
  perform public.save_delivery('80000000-0000-0000-0000-000000000004', updated);
  if not exists (select 1 from public.delivery_items where batch_id = (result ->> 'id')::uuid and lot_number = 'LOT-B' and expires_on = '2027-01-31') then raise exception 'An older client erased lot metadata'; end if;
  begin
    perform public.save_delivery('80000000-0000-0000-0000-000000000005', jsonb_set(original, '{items}', '[{"product_id":"20000000-0000-0000-0000-000000000002","quantity":1,"lot_number":"A"},{"product_id":"20000000-0000-0000-0000-000000000002","quantity":1,"lot_number":"B"}]'));
    raise exception 'Mixed lots should be rejected';
  exception when sqlstate '22023' then null; end;
  result := public.save_business_check('80000000-0000-0000-0000-000000000006', 'stock_count', '{"business_id":"10000000-0000-0000-0000-000000000001","date":"2026-09-20","pharmacy_id":"30000000-0000-0000-0000-000000000001","product_id":"20000000-0000-0000-0000-000000000002","quantity_counted":0}');
  count_id := (result ->> 'id')::uuid;
  if public.save_business_check('80000000-0000-0000-0000-000000000006', 'stock_count', '{"business_id":"10000000-0000-0000-0000-000000000001","date":"2026-09-20","pharmacy_id":"30000000-0000-0000-0000-000000000001","product_id":"20000000-0000-0000-0000-000000000002","quantity_counted":0}') <> result then raise exception 'Physical count was duplicated'; end if;
  if (select count(*) from public.stock_counts where id = count_id) <> 1 then raise exception 'Count retry duplicated a record'; end if;
  begin
    perform public.save_business_check('80000000-0000-0000-0000-000000000007', 'stock_count', '{"business_id":"10000000-0000-0000-0000-000000000001","date":"2026-09-20","pharmacy_id":"30000000-0000-0000-0000-000000000001","product_id":"20000000-0000-0000-0000-000000000003","quantity_counted":1}');
    raise exception 'Cross-business product should be rejected';
  exception when foreign_key_violation then null; end;
  begin
    perform public.save_business_check('80000000-0000-0000-0000-000000000008', 'stock_count', jsonb_build_object('business_id','10000000-0000-0000-0000-000000000001','date',((now() at time zone 'Asia/Jakarta')::date + 1),'pharmacy_id','30000000-0000-0000-0000-000000000001','product_id','20000000-0000-0000-0000-000000000002','quantity_counted',1));
    raise exception 'Future physical counts should be rejected';
  exception when sqlstate '22023' then null; end;
  begin
    perform public.save_business_check('80000000-0000-0000-0000-000000000009', 'monthly_review', jsonb_build_object('business_id','10000000-0000-0000-0000-000000000001','month','2026-09','source_hash',repeat('a',64),'summary','{}'::jsonb,'checks','{"costs":true,"expenses":false,"stock":true}'::jsonb));
    raise exception 'Unconfirmed expenses should block review';
  exception when sqlstate '22023' then null; end;
  perform public.save_business_check('80000000-0000-0000-0000-000000000010', 'monthly_review', jsonb_build_object('business_id','10000000-0000-0000-0000-000000000001','month','2026-09','source_hash',repeat('a',64),'summary','{"profit":9}'::jsonb,'checks','{"costs":true,"expenses":true,"stock":true}'::jsonb));
  begin
    perform public.save_business_check('80000000-0000-0000-0000-000000000011', 'monthly_review', jsonb_build_object('business_id','10000000-0000-0000-0000-000000000001','month',to_char(now() at time zone 'Asia/Jakarta','YYYY-MM'),'source_hash',repeat('a',64),'summary','{}'::jsonb,'checks','{"costs":true,"expenses":true,"stock":true}'::jsonb));
    raise exception 'An ongoing month should not be reviewed';
  exception when sqlstate '22023' then null; end;
end;
$$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', false);
do $$
begin
  perform public.save_business_check('80000000-0000-0000-0000-000000000012', 'followup', '{"business_id":"10000000-0000-0000-0000-000000000001","pharmacy_id":"30000000-0000-0000-0000-000000000001","next_followup":"2026-11-03","due_date":"","notes":"Telepon apotek"}');
  if (select count(*) from public.monthly_reviews) <> 0 or (select count(*) from public.stock_counts) <> 0 then raise exception 'Staff can read owner-only reviews or stock counts'; end if;
  if not exists (select 1 from public.pharmacy_followups where due_date is null) then raise exception 'An unagreed due date was invented'; end if;
  begin
    perform public.save_business_check('80000000-0000-0000-0000-000000000013', 'stock_count', '{"business_id":"10000000-0000-0000-0000-000000000001","date":"2026-09-20","pharmacy_id":"30000000-0000-0000-0000-000000000001","product_id":"20000000-0000-0000-0000-000000000002","quantity_counted":1}');
    raise exception 'Staff wrote an owner-only count';
  exception when insufficient_privilege then null; end;
end;
$$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', false);
do $$
begin
  if exists (select 1 from public.monthly_reviews) or exists (select 1 from public.stock_counts) or exists (select 1 from public.pharmacy_followups) then raise exception 'Another business can read operational controls'; end if;
  begin
    perform public.save_business_check('80000000-0000-0000-0000-000000000014', 'followup', '{"business_id":"10000000-0000-0000-0000-000000000001","pharmacy_id":"30000000-0000-0000-0000-000000000001","next_followup":"2026-11-03"}');
    raise exception 'Another business wrote a followup';
  exception when insufficient_privilege then null; end;
end;
$$;
reset role;
do $$
begin
  if has_function_privilege('anon', 'public.save_business_check(uuid,text,jsonb)', 'EXECUTE') or has_function_privilege('authenticated', 'private.save_delivery_base(uuid,jsonb)', 'EXECUTE') then raise exception 'Privileged function access is too broad'; end if;
  if has_table_privilege('authenticated', 'public.stock_counts', 'INSERT') then raise exception 'Direct writes bypass the audited RPC'; end if;
end;
$$;
select 'Operational controls, batch metadata, historical prices, permissions and idempotency passed' as result;
