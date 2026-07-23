import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8");
const saveDelivery = source.slice(source.indexOf("async function saveDelivery"), source.indexOf("async function saveSale"));
const select = source.slice(source.indexOf("async function select(table"), source.indexOf("async function selectOptional"));

assert.match(saveDelivery, /if \(!items\.length\) throw new Error\("Add at least one product with a quantity greater than zero\."\)/);
assert.ok(saveDelivery.indexOf("if (!items.length)") < saveDelivery.indexOf('upsert("delivery_batches"'));
assert.match(select, /table === "business_members" \? "user_id" : "id"/);
assert.match(select, /\.order\("created_at"\)\.order\(idColumn\)/);
assert.match(select, /\.range\(from, from \+ pageSize - 1\)/);
assert.match(select, /rows\.push\(\.\.\.\(data \|\| \[\]\)\)/);

console.log("delivery save regression test passed");
