import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { transformSync } from "esbuild";
import * as icons from "lucide-react";
import * as reports from "../src/reports.js";
import * as dailyWorkflow from "../src/dailyWorkflow.js";
import { displayName, formatDisplayDate, shiftMonth } from "../src/locale.js";

const source = readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8");
const stored = new Map();
let active, homeCalls = 0, request = 0;
const ui = runInNewContext(transformSync(`${source.slice(source.indexOf("const THEME_KEY"), source.lastIndexOf("createRoot(document"))}\n({ Deliveries, Sales, Payments, DeliveryForm, SaleForm, PaymentForm });`, { loader: "jsx" }).code, {
  ...icons, ...reports, ...dailyWorkflow, Map, Set, displayName, formatDisplayDate, shiftMonth,
  React: { createElement: (tag, props, ...children) => ({ tag, props: props || {}, children: children.flat() }), memo: (value) => value, createContext: (initial) => ({ initial }), useContext: (context) => context.initial === true ? active.visible : "u:b" },
  sessionStorage: { getItem: (key) => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value), removeItem: (key) => stored.delete(key) },
  crypto: { randomUUID: () => `request-${++request}` }, returnToStart: () => { homeCalls++; },
  useState(initial) { const owner = active, i = owner.stateIndex++; if (!(i in owner.states)) owner.states[i] = typeof initial === "function" ? initial() : initial; return [owner.states[i], (value) => { owner.states[i] = typeof value === "function" ? value(owner.states[i]) : value; }]; },
  useRef(initial) { return active.refs[active.refIndex++] ||= { current: initial }; },
  useMemo: (calculate) => calculate(),
  useEffect(effect, deps) { const i = active.effectIndex++; if (!active.deps[i] || deps.some((value, index) => !Object.is(value, active.deps[i][index]))) active.effects.push(effect); active.deps[i] = deps; },
});
function model(name) {
  const state = { states: [], deps: [], effects: [], refs: [], visible: true };
  function draw(props) { active = state; state.stateIndex = state.effectIndex = state.refIndex = 0; return ui[name](props); }
  return { draw, setVisible(value) { state.visible = value; }, render(props) {
    for (let attempt = 0; attempt < 8; attempt++) {
      const tree = draw(props), effects = state.effects.splice(0);
      if (!effects.length) return tree;
      effects.forEach((effect) => { active = state; effect(); });
    }
    assert.fail("Component did not settle");
  } };
}
function field(tree, label) {
  if (tree?.props?.label === label) return tree;
  for (const child of tree?.children || []) { const found = field(child, label); if (found) return found; }
}
const data = reports.emptyData();
data.products = [{ id: "p", name: "Herbal", selling_price: 18000, purchase_price: 10000 }];
data.pharmacies = [{ id: "a", name: "Apotek" }];
data.deliveryBatches = [{ id: "d", code: "D1", date: "2026-11-01", pharmacy_id: "a" }];
data.deliveryItems = [{ id: "di", batch_id: "d", product_id: "p", quantity_sent: 10, selling_price: 18000, purchase_price: 10000 }];
data.salesReports = [{ id: "s", code: "S1", date: "2026-11-02", pharmacy_id: "a" }];
data.salesItems = [{ id: "si", report_id: "s", product_id: "p", quantity_sold: 2, selling_price: 18000, purchase_price: 10000 }];
data.payments = [{ id: "m", code: "M1", date: "2026-11-02", pharmacy_id: "a", amount_paid: 18000 }];

for (const [name, formName, permission, editId, kind] of [["Deliveries", "DeliveryForm", "canManage", "d", "delivery"], ["Sales", "SaleForm", "canDelete", "s", "sale"], ["Payments", "PaymentForm", "canDelete", "m", "payment"]]) {
  stored.clear(); homeCalls = 0;
  const page = model(name), form = model(formName);
  let props = { data, filters: { month: "" }, setFilters() {}, run() {}, userId: "u", businessId: "b", quickActionKey: 1, quickEditId: editId, [permission]: true };
  const editing = page.render(props);
  assert.equal(editing.props.formOpen, true);
  field(form.render(editing.props.form.props), "Catatan").props.set("Perubahan belum disimpan");
  form.render(editing.props.form.props);
  const key = `herbal_draft:v1:u:b:${kind}:${editId}`;
  const draft = stored.get(key);
  assert.equal(JSON.parse(draft).notes, "Perubahan belum disimpan");

  props = { ...props, [permission]: false };
  assert.equal(page.draw(props).props.formOpen, false, `${name}: hide the edit dialog immediately when editing access is lost`);
  const closed = page.render(props);
  assert.equal(closed.props.formOpen, false);
  assert.equal(closed.props.form.props.edit, null);
  assert.equal(homeCalls, 1, `${name}: return to Mulai after losing edit permission`);
  form.render(closed.props.form.props);
  assert.equal(stored.get(key), draft, `${name}: closing for permissions must not cancel or delete the saved edit draft`);

  props = { ...props, [permission]: true, quickActionKey: 2 };
  const reopened = page.render(props);
  assert.equal(reopened.props.formOpen, true);
  assert.equal(field(form.render(reopened.props.form.props), "Catatan").props.value, "Perubahan belum disimpan", `${name}: owner can recover their edit draft after access returns`);

  reopened.props.closeForm();
  props = { ...props, [permission]: false };
  assert.equal(page.render(props).props.formOpen, false);
  assert.equal(homeCalls, 1, `${name}: an already closed edit must not interrupt navigation after a role change`);

  props = { ...props, [permission]: true, quickActionKey: 3, quickEditId: "" };
  const adding = page.render(props);
  field(form.render(adding.props.form.props), "Catatan").props.set("Catatan baru");
  form.render(adding.props.form.props);
  props = { ...props, [permission]: false };
  const allowed = page.render(props);
  assert.equal(allowed.props.formOpen, true, `${name}: staff can continue a new recording`);
  assert.equal(field(form.render(allowed.props.form.props), "Catatan").props.value, "Catatan baru");
  assert.equal(homeCalls, 1);

  const hiddenPage = model(name);
  let hiddenProps = { ...props, [permission]: true, quickActionKey: 4, quickEditId: editId };
  assert.equal(hiddenPage.render(hiddenProps).props.formOpen, true);
  hiddenPage.setVisible(false);
  hiddenPage.render(hiddenProps);
  hiddenProps = { ...hiddenProps, [permission]: false };
  const hiddenClosed = hiddenPage.render(hiddenProps);
  assert.equal(hiddenClosed.props.formOpen, false, `${name}: clear a forbidden edit while its page is hidden`);
  assert.equal(homeCalls, 1, `${name}: a hidden page must not redirect the user's current task`);
  assert.equal(stored.get(key), draft);
  hiddenPage.setVisible(true);
  assert.equal(hiddenPage.render(hiddenProps).props.formOpen, false);
  assert.equal(homeCalls, 1, `${name}: returning to history must not bounce back to Mulai`);
}
console.log("Delivery, sales and payment edit permissions, Mulai return and draft recovery passed");
