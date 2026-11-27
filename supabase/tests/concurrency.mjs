import { spawn, spawnSync } from 'node:child_process'

const container = process.argv[2] || 'herbal-audit-test'
const database = process.argv[3] || 'herbal_release_test2'
const owner = '00000000-0000-0000-0000-000000000001'
const business = '10000000-0000-0000-0000-000000000001'
const pharmacy = '30000000-0000-0000-0000-000000000001'
const product = '20000000-0000-0000-0000-000000000004'

function args(sql) {
  return ['exec', '-i', container, 'psql', '-X', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', database, '-q', '-c', sql]
}

function run(sql) {
  const result = spawnSync('docker', args(sql), { encoding: 'utf8' })
  if (result.status !== 0) throw new Error(result.stderr || result.stdout)
  return result.stdout
}

function concurrent(sql) {
  return new Promise(resolve => {
    const child = spawn('docker', args(sql))
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', chunk => { stdout += chunk })
    child.stderr.on('data', chunk => { stderr += chunk })
    child.on('close', status => resolve({ status, stdout, stderr }))
  })
}

const authenticated = `set role authenticated; select set_config('request.jwt.claim.sub', '${owner}', false);`
run(`
  insert into public.products(id, owner_id, business_id, code, name, purchase_price, selling_price)
  values ('${product}', '${owner}', '${business}', 'P900', 'Produk Konkuren', 10000, 15000);
  insert into public.delivery_batches(id, owner_id, business_id, code, date, pharmacy_id)
  values ('70000000-0000-0000-0000-000000000010', '${owner}', '${business}', 'CONCURRENT-STOCK', '2026-09-13', '${pharmacy}');
  insert into public.delivery_items(owner_id, business_id, batch_id, product_id, quantity_sent, purchase_price)
  values ('${owner}', '${business}', '70000000-0000-0000-0000-000000000010', '${product}', 5, 10000);
`)

const sale = requestId => `${authenticated} begin; select public.save_sale(
  '${requestId}',
  '{"business_id":"${business}","date":"2026-09-13","pharmacy_id":"${pharmacy}","items":[{"product_id":"${product}","quantity":4}]}'::jsonb
); select pg_sleep(1); commit;`

const saleResults = await Promise.all([
  concurrent(sale('70000000-0000-0000-0000-000000000001')),
  concurrent(sale('70000000-0000-0000-0000-000000000002'))
])
if (saleResults.filter(result => result.status === 0).length !== 1) {
  throw new Error(`Expected one successful concurrent sale.\n${saleResults.map(result => result.stderr || result.stdout).join('\n')}`)
}
if (!saleResults.some(result => /Stock would become negative/.test(result.stderr))) {
  throw new Error(`Expected the rejected sale to report a stock violation.\n${saleResults.map(result => result.stderr).join('\n')}`)
}

run(`
  insert into private.code_counters(business_id, entity, value)
  select '${business}', 'product', max(substring(code from '^P([0-9]+)$')::bigint)
  from public.products where business_id = '${business}' and code ~ '^P[0-9]+$'
  on conflict (business_id, entity) do update set value = excluded.value;
`)

const master = (requestId, name) => `${authenticated} begin; select public.save_master_record(
  '${requestId}', 'product',
  '{"business_id":"${business}","name":"${name}","purchase_price":1000,"selling_price":1500}'::jsonb
); select pg_sleep(1); commit;`
const masterResults = await Promise.all([
  concurrent(master('70000000-0000-0000-0000-000000000003', 'Produk Kode Konkuren A')),
  concurrent(master('70000000-0000-0000-0000-000000000004', 'Produk Kode Konkuren B'))
])
if (masterResults.some(result => result.status !== 0)) {
  throw new Error(`Concurrent code generation failed.\n${masterResults.map(result => result.stderr || result.stdout).join('\n')}`)
}

run(`
  do $$
  begin
    if (select count(*) from public.sales_reports where business_id = '${business}' and code not in ('S001', 'LEGACY-NEGATIVE')) <> 1 then
      raise exception 'Concurrent oversell created an unexpected number of sales.';
    end if;
    if (select count(*) from public.audit_logs where entity = 'sale' and details ->> 'document_id' in (
      select id::text from public.sales_reports where business_id = '${business}' and code not in ('S001', 'LEGACY-NEGATIVE')
    )) <> 1 then
      raise exception 'Concurrent sale audit count is incorrect.';
    end if;
    if (select count(distinct code) from public.products where name like 'Produk Kode Konkuren %') <> 2 then
      raise exception 'Concurrent code generation produced a duplicate.';
    end if;
  end;
  $$;
`)

console.log('Concurrent oversell and code generation assertions passed')
