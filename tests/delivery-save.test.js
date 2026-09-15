import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8");
const saveDelivery = source.slice(source.indexOf("async function saveDelivery"), source.indexOf("async function saveSale"));
const select = source.slice(source.indexOf("async function select(table"), source.indexOf("async function selectOptional"));
const tableOrders = source.slice(source.indexOf("const TABLE_ORDER_COLUMNS"), source.indexOf("async function select(table"));
const loadAll = source.slice(source.indexOf("async function loadAll"), source.indexOf("async function acceptBusinessInvites"));

assert.match(saveDelivery, /if \(!items\.length\) throw new Error\("Tambahkan setidaknya satu produk dengan jumlah lebih dari nol\."\)/);
assert.ok(saveDelivery.indexOf("if (!items.length)") < saveDelivery.indexOf('upsert("delivery_batches"'));
for (const [, table] of loadAll.matchAll(/select(?:Optional)?\("([^"]+)"/g)) {
  assert.match(tableOrders, new RegExp(`\\b${table}:`));
}
assert.match(tableOrders, /business_members: "user_id"/);
assert.match(select, /if \(!idColumn\) throw new Error\(`Urutan halaman untuk \$\{table\} belum tersedia\.`\)/);
assert.match(select, /\.order\("created_at"\)\.order\(idColumn\)/);
assert.match(select, /\.range\(from, from \+ pageSize - 1\)/);
assert.match(select, /rows\.push\(\.\.\.\(data \|\| \[\]\)\)/);

console.log("delivery save regression test passed");
