import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { transformSync } from "esbuild";
import * as icons from "lucide-react";
import { displayName } from "../src/locale.js";
import * as reports from "../src/reports.js";

// Remount the real forms after typing, as a browser reload does, keeping tab storage.
const source = readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8");
const names = ["ProductForm", "PharmacyForm", "DeliveryForm", "SaleForm", "InventoryReturnForm", "PaymentForm", "SupplierPaymentForm", "ExpenseForm", "TeamForm"];
const stored = new Map();
let scope = "user-a:business-a";
let states = [], dependencies = [], effects = [], stateIndex = 0, effectIndex = 0;
let requestId = 0;
const sessionStorage = {
  getItem: (key) => stored.get(key) ?? null,
  setItem: (key, value) => stored.set(key, value),
  removeItem: (key) => stored.delete(key),
};
const ui = runInNewContext(transformSync(`${source.slice(source.indexOf("const THEME_KEY"), source.lastIndexOf("createRoot(document"))}\n({ ${names.join(", ")} });`, { loader: "jsx" }).code, {
  ...reports, ...icons, Map, Set, displayName, sessionStorage, crypto: { randomUUID: () => `request-${++requestId}` },
  React: {
    createElement: (tag, props, ...children) => ({ tag, props: props || {}, children: children.flat() }),
    memo: (component) => component,
    createContext: () => ({}),
    useContext: () => scope,
  },
  useState(initial) {
    const index = stateIndex++;
    if (!(index in states)) states[index] = typeof initial === "function" ? initial() : initial;
    return [states[index], (value) => { states[index] = typeof value === "function" ? value(states[index]) : value; }];
  },
  useEffect(effect, deps) {
    const index = effectIndex++;
    if (!dependencies[index] || deps.some((value, i) => value !== dependencies[index][i])) effects.push(effect);
    dependencies[index] = deps;
  },
});
const data = reports.emptyData();
data.products = [{ id: "p", name: "Herbal", selling_price: 18000 }];
data.pharmacies = [{ id: "a", name: "Apotek" }];
function remount() { states = []; dependencies = []; }
function render(name, props = {}) {
  const options = { data, clear() {}, onSave: async () => ({ ok: false }), ...props };
  function draw() { stateIndex = effectIndex = 0; return ui[name](options); }
  draw();
  effects.splice(0).forEach((effect) => effect());
  return draw();
}
function field(tree, label) {
  if (tree?.props?.label === label) return tree;
  for (const child of tree?.children || []) {
    const match = field(child, label);
    if (match) return match;
  }
}

for (const name of names) {
  stored.clear(); remount();
  const label = name === "TeamForm" ? "Nama" : "Catatan";
  field(render(name), label).props.set("Isian sebelum refresh");
  remount();
  assert.equal(field(render(name), label).props.value, "Isian sebelum refresh", `${name}: typing must survive a page reload`);
  await render(name).props.onSubmit();
  remount();
  assert.equal(field(render(name), label).props.value, "Isian sebelum refresh", `${name}: failed save must retain the draft`);
  await render(name, { onSave: async () => ({ ok: true }) }).props.onSubmit();
  remount();
  assert.equal(field(render(name), label).props.value, "", `${name}: successful save must discard the draft`);
}

stored.clear(); remount();
field(render("SaleForm"), "Apotek").props.set("a");
field(render("SaleForm"), "Produk").props.set([{ product_id: "p", quantity_sold: "7" }, { product_id: "p", quantity_sold: "2" }]);
const enteredRequest = states[0].value?.request_id || states[0].request_id;
remount();
assert.equal(field(render("SaleForm"), "Apotek").props.value, "a");
assert.deepEqual(JSON.parse(JSON.stringify(field(render("SaleForm"), "Produk").props.rows)), [{ product_id: "p", quantity_sold: "7" }, { product_id: "p", quantity_sold: "2" }]);
assert.equal(states[0].value.request_id, enteredRequest, "Reload must retain the request ID for safe retries");

scope = "user-b:business-a";
remount();
assert.equal(field(render("SaleForm"), "Apotek").props.value, "", "Drafts must be isolated per user");
scope = "user-a:business-b";
remount();
assert.equal(field(render("SaleForm"), "Apotek").props.value, "", "Drafts must be isolated per business");
scope = "user-a:business-a";
remount();
assert.equal(field(render("SaleForm"), "Apotek").props.value, "a");

const edit = { id: "product-edit", name: "Existing product", notes: "Existing note" };
remount();
field(render("ProductForm", { edit }), "Catatan").props.set("Unfinished edit");
remount();
assert.equal(field(render("ProductForm", { edit }), "Catatan").props.value, "Unfinished edit");
assert.equal(field(render("ProductForm"), "Catatan").props.value, "", "Editing and adding must use separate drafts");
remount();
const editing = render("ProductForm", { edit });
editing.children.at(-1).props.clear();
remount();
assert.equal(field(render("ProductForm", { edit }), "Catatan").props.value, "Existing note", "Cancel must discard the edit draft");

for (const key of stored.keys()) stored.set(key, "{broken JSON");
remount();
assert.doesNotThrow(() => render("SaleForm"), "Bad storage must not prevent opening a form");
sessionStorage.getItem = sessionStorage.setItem = sessionStorage.removeItem = () => { throw new Error("Storage blocked"); };
remount();
assert.doesNotThrow(() => field(render("SaleForm"), "Catatan").props.set("Still usable"));
assert.equal(field(render("SaleForm"), "Catatan").props.value, "Still usable");

console.log("Form reload recovery, save/cancel cleanup and draft isolation passed");
