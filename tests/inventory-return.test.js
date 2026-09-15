import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8");
const schema = readFileSync(new URL("../supabase/schema.sql", import.meta.url), "utf8");
const styles = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
const saveReturn = source.slice(source.indexOf("async function saveInventoryReturn"), source.indexOf("async function savePayment"));

assert.match(source, /select\("inventory_returns", businessId\)/);
assert.match(source, /inventory_returns: "id"/);
assert.match(source, /actionLabel="Tambah retur"/);
assert.ok(saveReturn.indexOf("validateInventoryReturn") < saveReturn.indexOf('insertOne("inventory_returns"'));
assert.match(schema, /reason text not null check \(reason in \('damaged', 'expired'\)\)/);
assert.match(schema, /before insert on inventory_returns[\s\S]*validate_inventory_return_stock/);
assert.match(schema, /if new\.quantity_returned > available_quantity then/);
assert.match(styles, /\.sidebar nav \{[\s\S]*?min-height: 0;[\s\S]*?overflow-y: auto;/);

console.log("inventory return regression tests passed");
