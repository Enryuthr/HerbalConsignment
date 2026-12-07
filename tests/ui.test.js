import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { transformSync } from "esbuild";

// Exercise the real shared form handlers with a deferred save, without a database.
const source = readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8");
assert.doesNotMatch(source, /<datalist\b/, "Search suggestions must use the shared combobox, not native datalist UI");
const component = source.slice(source.indexOf("function FormGrid("), source.indexOf("function Field("));
const compiled = transformSync(`${component}\nFormGrid;`, { loader: "jsx" }).code;
const values = [];
const refs = [];
let stateIndex = 0;
let refIndex = 0;
const FormGrid = runInNewContext(compiled, {
  React: { createElement: (tag, props, ...children) => ({ tag, props, children }) },
  useState(initial) {
    const index = stateIndex++;
    if (!(index in values)) values[index] = initial;
    return [values[index], (value) => { values[index] = value; }];
  },
  useRef(initial) {
    const index = refIndex++;
    return refs[index] ||= { current: initial };
  },
  friendlySupabaseError: (error) => error.message,
});
let calls = 0;
let resolveSave;
const save = () => { calls++; return new Promise((resolve) => { resolveSave = resolve; }); };
const entered = { tag: "input", props: { value: "Unsaved entry" } };
function render(onSubmit = save) {
  stateIndex = 0;
  refIndex = 0;
  return FormGrid({ children: entered, onSubmit });
}
const event = { preventDefault() {} };
const form = render();
const first = form.props.onSubmit(event);
await form.props.onSubmit(event);
assert.equal(calls, 1, "Repeated submission must not call save twice");
let pending = render();
assert.equal(pending.props["aria-busy"], true);
assert.equal(pending.children[1].props.disabled, true, "Fields disabled during save");
resolveSave({ ok: false, error: new Error("Connection unavailable") });
await first;
const failed = render();
assert.equal(failed.props["aria-busy"], false);
assert.equal(failed.children[1].children[0], entered, "Keep entered form content after failure");
assert.equal(values[0], "Connection unavailable", "Expose save error inline");
const retry = failed.props.onSubmit(event);
assert.equal(calls, 2, "Retry becomes available after failure");
resolveSave({ ok: true });
await retry;
assert.equal(values[0], "", "Clear stale error on retry");
await render(async () => { throw new Error("Unexpected failure"); }).props.onSubmit(event);
assert.equal(values[0], "Unexpected failure");
assert.equal(render().props["aria-busy"], false);

let homeCalls = 0, closeCalls = 0, busyDialog = false;
const dialogStart = source.indexOf("function Dialog(");
const crudSource = source.slice(source.indexOf("function CrudPage("), dialogStart);
const dialogSource = source.slice(dialogStart, source.indexOf("\nfunction ", dialogStart + 1));
const actionsStart = source.indexOf("function Actions(");
const actionsSource = source.slice(actionsStart, source.indexOf("\nfunction ", actionsStart + 1));
const navigationUi = runInNewContext(transformSync(`const PageVisibility = {}; ${crudSource}\n${dialogSource}\n${actionsSource}\n({ CrudPage, Dialog, Actions });`, { loader: "jsx" }).code, {
  React: { createElement: (tag, props, ...children) => ({ tag, props: props || {}, children }), useContext: () => true },
  useRef: () => ({ current: { querySelector: () => busyDialog } }), useEffect() {},
  createPortal: (node) => node, document: { body: {} }, X: "close-icon", Plus: "add-icon",
  returnToStart: () => { homeCalls++; },
});
const actions = navigationUi.Actions({ back: () => { closeCalls++; } });
actions.children.at(-1).props.onClick();
assert.equal(closeCalls, 1);
assert.equal(homeCalls, 1, "The form Back button must request Mulai");
const formPage = navigationUi.CrudPage({ formTitle: "Tambah penjualan", formOpen: true, onAdd() {}, closeForm() { closeCalls++; } });
const transactionDialog = formPage.children[0].children.find((child) => child.tag === navigationUi.Dialog);
const dialog = navigationUi.Dialog(transactionDialog.props);
const closeButton = dialog.children[0].children.at(-1);
busyDialog = true;
closeButton.props.onClick();
assert.equal(homeCalls, 1, "Saving must still guard against closing the form");
busyDialog = false;
closeButton.props.onClick();
assert.equal(homeCalls, 2, "The X button must request Mulai");
dialog.props.onCancel({ preventDefault() {} });
assert.equal(homeCalls, 3, "Escape must use the same return behavior");
let pharmacyCloses = 0;
const pharmacy = navigationUi.Dialog({ title: "Detail apotek", open: true, onClose: () => { pharmacyCloses++; } });
pharmacy.children[0].children.at(-1).props.onClick();
pharmacy.props.onCancel({ preventDefault() {} });
assert.equal(pharmacyCloses, 2, "X and Escape must close the pharmacy details");
assert.equal(homeCalls, 3, "Closing pharmacy details must leave the underlying tab active");
console.log("UI save feedback and duplicate submission checks passed");
