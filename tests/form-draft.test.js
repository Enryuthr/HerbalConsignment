import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { transformSync } from "esbuild";
import * as icons from "lucide-react";
import { displayName, formatDisplayDate, shiftMonth } from "../src/locale.js";
import * as reports from "../src/reports.js";
import * as dailyWorkflow from "../src/dailyWorkflow.js";

// Remount the real forms after typing, as a browser reload does, keeping tab storage.
const source = readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8");
const names = ["ProductForm", "PharmacyForm", "DeliveryForm", "SaleForm", "InventoryReturnForm", "PaymentForm", "SupplierPaymentForm", "ExpenseForm", "TeamForm"];
const stored = new Map();
let scope = "user-a:business-a";
let states = [], dependencies = [], effects = [], stateIndex = 0, effectIndex = 0;
let requestId = 0;
let replaceDeliveryDraft = false;
const replacementPrompts = [];
const sessionStorage = {
  getItem: (key) => stored.get(key) ?? null,
  setItem: (key, value) => stored.set(key, value),
  removeItem: (key) => stored.delete(key),
};
const ui = runInNewContext(transformSync(`${source.slice(source.indexOf("const THEME_KEY"), source.lastIndexOf("createRoot(document"))}\n({ ${names.join(", ")}, Field, Lines });`, { loader: "jsx" }).code, {
  ...reports, ...icons, ...dailyWorkflow, Map, Set, displayName, formatDisplayDate, shiftMonth, sessionStorage, crypto: { randomUUID: () => `request-${++requestId}` },
  confirm: (message) => { replacementPrompts.push(message); return replaceDeliveryDraft; },
  useId: () => "test-input",
  useRef: (value) => ({ current: value }),
  useMemo: (calculate) => calculate(),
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
function button(tree, label) {
  if (tree?.tag === "button" && (tree.props["aria-label"] === label || tree.children.includes(label))) return tree;
  for (const child of tree?.children || []) { const match = button(child, label); if (match) return match; }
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
let deliveryClosed = false;
const deliveryBackProps = { defaultPharmacyId: "a", clear: () => { deliveryClosed = true; } };
field(render("DeliveryForm", deliveryBackProps), "Catatan").props.set("Draf pengiriman");
const deliveryActions = render("DeliveryForm", deliveryBackProps).children.flatMap((child) => [child, ...(child?.children || [])]).find((child) => child?.tag?.name === "Actions");
assert.equal(typeof deliveryActions.props.back, "function", "New deliveries need the same Back action as sales and payments");
deliveryActions.props.back();
assert.equal(deliveryClosed, true);
remount();
assert.equal(field(render("DeliveryForm", deliveryBackProps), "Catatan").props.value, "Draf pengiriman", "Leaving a delivery must keep its unfinished draft");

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

stored.clear(); remount();
field(render("SaleForm"), "Apotek").props.set("a");
field(render("SaleForm"), "Catatan").props.set("Legacy draft for A");
remount();
assert.equal(field(render("SaleForm", { defaultPharmacyId: "a" }), "Catatan").props.value, "Legacy draft for A", "A matching older draft remains recoverable after per-pharmacy drafts are introduced");
field(render("SaleForm", { defaultPharmacyId: "a" }), "Catatan").props.set("Separate draft A");
data.pharmacies.push({ id: "b", name: "Apotek B" });
remount();
assert.equal(field(render("SaleForm", { defaultPharmacyId: "b" }), "Catatan").props.value, "", "Changing pharmacy must not silently reopen another pharmacy's draft");
field(render("SaleForm", { defaultPharmacyId: "b" }), "Catatan").props.set("Separate draft B");
remount();
assert.equal(field(render("SaleForm", { defaultPharmacyId: "a" }), "Catatan").props.value, "Separate draft A");
await render("SaleForm", { defaultPharmacyId: "a", onSave: async () => ({ ok: true }) }).props.onSubmit();
remount();
assert.equal(field(render("SaleForm", { defaultPharmacyId: "b" }), "Catatan").props.value, "Separate draft B", "Saving one pharmacy must retain the other pharmacy's unfinished entry");

for (const name of ["SaleForm", "PaymentForm", "DeliveryForm"]) {
  stored.clear(); remount();
  let pharmacy = "a";
  const props = () => ({ defaultPharmacyId: pharmacy, onChoosePharmacy: (id) => { pharmacy = id; } });
  field(render(name, props()), "Catatan").props.set("Draft A");
  field(render(name, props()), "Apotek").props.set("b");
  assert.equal(field(render(name, props()), "Apotek").props.value, "b");
  assert.equal(field(render(name, props()), "Catatan").props.value, "", `${name}: pharmacy picker opens a separate draft`);
  field(render(name, props()), "Catatan").props.set("Draft B");
  field(render(name, props()), "Apotek").props.set("a");
  assert.equal(field(render(name, props()), "Catatan").props.value, "Draft A");
  field(render(name, props()), "Apotek").props.set("");
  field(render(name, props()), "Apotek").props.set("a");
  assert.equal(field(render(name, props()), "Apotek").props.value, "a");
}

stored.clear(); remount();
const batch = { id: "batch-1", date: "2026-10-01", pharmacy_id: "a", notes: "", code: "DB001" };
data.deliveryItems = [{ id: "line-1", batch_id: batch.id, product_id: "p", quantity_sent: 3, purchase_price: 10000, lot_number: "LOT-01", expires_on: "2027-01-01" }];
assert.equal(field(render("DeliveryForm", { edit: batch }), "Produk").props.rows[0].lot_number, "LOT-01", "Editing must display recorded lot metadata");
assert.equal(field(render("DeliveryForm", { edit: batch }), "Produk").props.rows[0].expires_on, "2027-01-01");
field(render("DeliveryForm", { edit: batch }), "Produk").props.set([{ product_id: "p", quantity_sent: 4, purchase_price: 10000 }]);
remount();
assert.equal(field(render("DeliveryForm", { edit: batch }), "Produk").props.rows[0].quantity_sent, 4, "Older unfinished edits without optional batch fields remain recoverable");

stored.clear(); remount();
data.salesReports = [{ id: "s", date: "2026-11-01", pharmacy_id: "a" }];
data.salesItems = [{ report_id: "s", product_id: "p", quantity_sold: 2, selling_price: 18000, purchase_price: 10000 }];
data.payments = [{ id: "pay", date: "2026-11-01", pharmacy_id: "a", amount_paid: 6000, notes: "", code: "PAY001" }];
const paymentProps = { defaultPharmacyId: "a" };
assert.equal(render("PaymentForm", paymentProps).children.some((child) => child?.props?.className?.startsWith("wide payment-preview")), false, "A blank payment should not announce an unsaved balance change");
button(render("PaymentForm", paymentProps), "Bayar lunas").props.onClick();
assert.equal(field(render("PaymentForm", paymentProps), "Pembayaran diterima (Rp)").props.value, "30000");
field(render("PaymentForm", paymentProps), "Pembayaran diterima (Rp)").props.set("12000");
assert.equal(field(render("PaymentForm", paymentProps), "Pembayaran diterima (Rp)").props.value, "12000", "The suggested full amount remains editable");
assert.equal(render("PaymentForm", paymentProps).children.some((child) => child?.props?.className?.startsWith("wide payment-preview")), true, "An entered payment shows the remaining balance before saving");
remount();
const editingPayment = { ...paymentProps, edit: data.payments[0] };
button(render("PaymentForm", editingPayment), "Bayar lunas").props.onClick();
assert.equal(field(render("PaymentForm", editingPayment), "Pembayaran diterima (Rp)").props.value, "36000", "Replacing a payment restores its original contribution before calculating full payment");
field(render("PaymentForm", editingPayment), "Apotek").props.set("b");
assert.equal(button(render("PaymentForm", editingPayment), "Bayar lunas").props.disabled, true, "Moving an edit must not add the old pharmacy's payment to another pharmacy's debt");
remount();
assert.equal(button(render("PaymentForm", { ...paymentProps, pendingEntries: [{ name: "save_money_record", args: { p_kind: "payment", p_document: { pharmacy_id: "a" } } }] }), "Bayar lunas").props.disabled, true);
data.payments[0].amount_paid = 40000;
remount();
assert.equal(button(render("PaymentForm", paymentProps), "Bayar lunas").props.disabled, true, "Credit must not generate a full-payment amount");

for (const name of ["DeliveryForm", "SaleForm", "PaymentForm"]) {
  stored.clear(); remount();
  const tree = render(name, { defaultPharmacyId: "a" });
  const extra = tree.children.find((child) => child?.tag === "details");
  assert.equal(extra.props.open, false, `${name}: optional details start compact`);
  const disclosure = { open: false };
  extra.props.onInvalidCapture({ currentTarget: disclosure });
  assert.equal(disclosure.open, true, `${name}: reveal an invalid required date so it can receive focus`);
  field(tree, "Tanggal").props.set("");
  remount();
  assert.equal(field(render(name, { defaultPharmacyId: "a" }), "Tanggal").props.value, "", `${name}: collapsing details must not replace the user's date`);
}

let quantity = "1";
const quantityProps = () => ({ label: "Jumlah", type: "number", value: quantity, set: (value) => { quantity = value; }, min: 1, max: 8, stepper: true });
remount();
assert.equal(button(render("Field", quantityProps()), "Kurangi Jumlah").props.disabled, true);
button(render("Field", quantityProps()), "Tambah Jumlah").props.onClick();
assert.equal(quantity, "2");
button(render("Field", quantityProps()), "Kurangi Jumlah").props.onClick();
assert.equal(quantity, "1");
quantity = "8";
assert.equal(button(render("Field", quantityProps()), "Tambah Jumlah").props.disabled, true);
assert.equal(button(render("Field", { ...quantityProps(), max: 0 }), "Tambah Jumlah").props.disabled, true);

let productRows = [{ product_id: "p", quantity_sold: 3, purchase_price: 10000, selling_price: 18000 }];
const lineProps = () => ({ label: "Produk", rows: productRows, products: [{ id: "p", name: "Nama produk panjang yang harus terbaca lengkap" }, { id: "other", name: "Produk pengganti" }], qtyKey: "quantity_sold", set: (rows) => { productRows = rows; }, stock: new Map([["p", 8]]), stockLimit: () => 8 });
let lineTree = render("Lines", lineProps());
const picker = field(lineTree, "Produk");
assert.equal(picker.props.showLabel, false, "The chosen product is the list trigger");
assert.equal(picker.props.triggerLabel, "Ganti produk Nama produk panjang yang harus terbaca lengkap, Sisa stok 8 unit");
assert.equal(picker.props.optionDetail({ id: "p" }), "Sisa stok 8 unit");
assert.equal(picker.props.optionDetail({ id: "other" }), "Sisa stok 0 unit");
field(lineTree, "Produk").props.set("p");
assert.equal(productRows[0].selling_price, 18000, "Opening or reselecting a product keeps its recorded price");
field(render("Lines", lineProps()), "Produk").props.set("other");
assert.equal(productRows[0].quantity_sold, 3, "Changing the product preserves the entered quantity");
assert.equal(productRows[0].selling_price, undefined, "Changing the product discards the previous product's price snapshot");
productRows = [{ product_id: "", quantity_sold: 1 }];
lineTree = render("Lines", lineProps());
assert.equal(field(lineTree, "Produk").props.triggerLabel, undefined, "New product rows expose the search control directly");
assert.equal(field(lineTree, "Produk").props.showLabel, true);

stored.clear(); remount();
const copyData = { ...data, deliveryBatches: [{ id: "copy-source", pharmacy_id: "a", code: "DB099", date: "2026-10-01", notes: "Historical note" }], deliveryItems: [{ batch_id: "copy-source", product_id: "p", quantity_sent: 6, purchase_price: 123, lot_number: "OLD-LOT", expires_on: "2026-10-02" }] };
let copiedSaves = 0;
const copyProps = { data: copyData, defaultPharmacyId: "a", onSave: async () => { copiedSaves++; return { ok: true }; } };
const formBeforeCopy = render("DeliveryForm", copyProps);
const requestBeforeCopy = states[0].value.request_id;
button(formBeforeCopy, "Ulangi pengiriman terakhir").props.onClick();
let copiedForm = render("DeliveryForm", copyProps);
assert.deepEqual(JSON.parse(JSON.stringify(field(copiedForm, "Produk").props.rows)), [{ product_id: "p", quantity_sent: 6 }]);
assert.equal(field(copiedForm, "Tanggal").props.value, reports.today());
assert.equal(field(copiedForm, "Catatan").props.value, "");
assert.equal(states[0].value.id, undefined);
assert.notEqual(states[0].value.request_id, requestBeforeCopy);
assert.equal(copiedSaves, 0, "Repeating opens an editable draft and never saves automatically");
assert.equal(replacementPrompts.length, 0, "An empty new form can be filled without an overwrite prompt");
field(copiedForm, "Catatan").props.set("Keep this draft");
button(render("DeliveryForm", copyProps), "Ulangi pengiriman terakhir").props.onClick();
assert.equal(field(render("DeliveryForm", copyProps), "Catatan").props.value, "Keep this draft", "Declining replacement preserves unfinished work");
replaceDeliveryDraft = true;
button(render("DeliveryForm", copyProps), "Ulangi pengiriman terakhir").props.onClick();
assert.equal(field(render("DeliveryForm", copyProps), "Catatan").props.value, "");
const copiedRequest = states[0].value.request_id;
remount();
assert.equal(states[0]?.value?.request_id, undefined);
copiedForm = render("DeliveryForm", copyProps);
assert.equal(states[0].value.request_id, copiedRequest, "A repeated draft retains its request ID across reload");
assert.equal(field(copiedForm, "Produk").props.rows[0].quantity_sent, 6);
remount();
assert.equal(button(render("DeliveryForm", { ...copyProps, edit: copyData.deliveryBatches[0] }), "Ulangi pengiriman terakhir"), undefined, "Editing a recorded delivery cannot turn into copying a new one");

for (const [name, kind, quantityKey] of [["DeliveryForm", "delivery", "quantity_sent"], ["SaleForm", "sale", "quantity_sold"], ["PaymentForm", "payment", null]]) {
  stored.clear(); remount();
  let pharmacy = "";
  const props = () => ({ defaultPharmacyId: pharmacy, onChoosePharmacy: (id) => { pharmacy = id; } });
  const tree = render(name, props());
  if (quantityKey) field(tree, "Produk").props.set([{ product_id: "p", [quantityKey]: 3 }]);
  else field(tree, "Pembayaran diterima (Rp)").props.set("97500");
  const unassignedKey = `herbal_draft:v1:${scope}:${kind}:new`;
  const draft = JSON.parse(stored.get(unassignedKey));
  field(render(name, props()), "Apotek").props.set("a");
  assert.equal(pharmacy, "a");
  remount();
  const restored = render(name, props());
  assert.equal(field(restored, "Apotek").props.value, "a");
  if (quantityKey) assert.equal(field(restored, "Produk").props.rows[0][quantityKey], 3);
  else assert.equal(field(restored, "Pembayaran diterima (Rp)").props.value, "97500");
  assert.equal(JSON.parse(stored.get(`${unassignedKey}:a`)).request_id, draft.request_id);
  assert.equal(stored.has(unassignedKey), false);
}

stored.clear(); remount();
const firstPayment = "Pembayaran diterima (Rp)";
field(render("PaymentForm", { defaultPharmacyId: "a" }), firstPayment).props.set("50000");
remount();
let movedToOccupied = false;
const unassigned = { onChoosePharmacy: () => { movedToOccupied = true; } };
field(render("PaymentForm", unassigned), firstPayment).props.set("97500");
field(render("PaymentForm", unassigned), "Apotek").props.set("a");
assert.equal(movedToOccupied, false, "An existing named draft must never be overwritten");
assert.equal(field(render("PaymentForm", unassigned), firstPayment).props.value, "97500");
await render("PaymentForm", { defaultPharmacyId: "a", onSave: async () => ({ ok: true }) }).props.onSubmit();
remount();
assert.equal(field(render("PaymentForm"), firstPayment).props.value, "97500", "Saving a separate draft cannot remove the unassigned one");

stored.clear(); remount();
const normalSale = { defaultPharmacyId: "a" };
const repairSale = { ...normalSale, repair: { form: { request_id: "queued-sale", code: "", date: "2026-11-02", pharmacy_id: "a", notes: "Antrean lama", items: [{ product_id: "p", quantity_sold: 2 }] } } };
field(render("SaleForm", normalSale), "Catatan").props.set("Draf baru");
assert.equal(field(render("SaleForm", repairSale), "Catatan").props.value, "Antrean lama");
field(render("SaleForm", repairSale), "Catatan").props.set("Perbaikan");
remount();
assert.equal(field(render("SaleForm", repairSale), "Catatan").props.value, "Perbaikan");
await render("SaleForm", { ...repairSale, onSave: async () => ({ ok: true }) }).props.onSubmit();
remount();
assert.equal(field(render("SaleForm", normalSale), "Catatan").props.value, "Draf baru");

stored.clear(); remount();
const datedSale = { data: copyData, defaultPharmacyId: "a" };
const sale = render("SaleForm", datedSale);
field(sale, "Produk").props.set([{ product_id: "p", quantity_sold: 1 }]);
field(render("SaleForm", datedSale), "Tanggal").props.set("2026-09-30");
const beforeDelivery = field(render("SaleForm", datedSale), "Produk").props;
assert.equal(beforeDelivery.stock.get("p") || 0, 0);
assert.equal(beforeDelivery.stockLimit(beforeDelivery.rows[0], 0), 0);

for (const key of stored.keys()) stored.set(key, "{broken JSON");
remount();
assert.doesNotThrow(() => render("SaleForm"), "Bad storage must not prevent opening a form");
sessionStorage.getItem = sessionStorage.setItem = sessionStorage.removeItem = () => { throw new Error("Storage blocked"); };
remount();
assert.doesNotThrow(() => field(render("SaleForm"), "Catatan").props.set("Still usable"));
assert.equal(field(render("SaleForm"), "Catatan").props.value, "Still usable");

console.log("Form reload recovery, save/cancel cleanup and draft isolation passed");
