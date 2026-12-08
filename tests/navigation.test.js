import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createAppNavigation, resolveTabRoute, returnToStart } from "../src/navigation.js";

const source = readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8");
const styles = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
const ownerTabs = JSON.parse(source.match(/const ownerTabs = (\[[^\n]+\]);/)[1]);
const salespersonTabs = JSON.parse(source.match(/const salespersonTabs = (\[[^\n]+\]);/)[1]);
const groupSource = source.slice(source.indexOf("const navGroups"), source.indexOf("const tabIcons"));
const groupedTabs = [...groupSource.matchAll(/tabs: (\[[^\n]+\])/g)].flatMap((match) => JSON.parse(match[1]));

assert.deepEqual(groupedTabs, ownerTabs);
assert.equal(ownerTabs.length, 10, "Owner navigation should consolidate to 10 clear workspaces");
assert.equal(salespersonTabs.length, 6, "Staff navigation should expose 6 focused operational workspaces");
assert.equal(salespersonTabs.includes("Movements"), false, "Staff must not see Movements with purchase prices");
assert.deepEqual([...groupSource.matchAll(/label: "([^"]+)"/g)].map((match) => match[1]), ["Ringkasan", "Operasional", "Keuangan", "Administrasi"]);
assert.deepEqual(resolveTabRoute("Reports"), { tab: "Dashboard", subtab: "reports" });
assert.deepEqual(resolveTabRoute("Returns"), { tab: "Inventory", subtab: "returns" });
assert.deepEqual(resolveTabRoute("Audit"), { tab: "Team", subtab: "audit" });
assert.match(source, /group\.tabs\.filter\(\(tab\) => tabs\.includes\(tab\)\)/);
assert.match(source, /title="Semua halaman" open={menuOpen}/);
assert.deepEqual(JSON.parse(source.match(/const primaryTabs = (\[[^\n]+\]);/)[1]), ["Start", "Deliveries", "Sales", "Payments"], "Delivery, sales and payments are the primary daily tasks");
assert.match(source, /primaryTabs\.filter\(\(tab\) => tabs\.includes\(tab\)\)/);
assert.match(source, /className="more-navigation"/);
assert.match(styles, /\.sidebar nav \{[\s\S]*?overflow-y: auto;/);

function browserAt(url) {
  const entries = [{ url: new URL(url), state: null }];
  let index = 0;
  const browser = {
    get location() { return entries[index].url; },
    history: {
      get state() { return entries[index].state; },
      get length() { return entries.length; },
      replaceState(state, title, next) { entries[index] = { state, url: new URL(next, entries[index].url) }; },
      pushState(state, title, next) { entries.splice(index + 1); entries.push({ state, url: new URL(next, entries[index].url) }); index++; },
      back() { if (index > 0) index--; },
      forward() { if (index < entries.length - 1) index++; },
    },
  };
  return browser;
}
const browser = browserAt("https://example.test/?check=1#page=Start");
const navigation = createAppNavigation(browser);
for (const page of ["Sales", "Dashboard", "Payments", "Inventory"]) navigation.go(new URLSearchParams({ page }));
assert.equal(browser.history.length, 2, "Changing tabs must not create a trail of old pages before Mulai");
assert.equal(navigation.read().get("page"), "Inventory");
browser.history.back();
assert.equal(navigation.read().get("page"), "Start");
browser.history.forward();
assert.equal(navigation.read().get("page"), "Inventory");
navigation.go(new URLSearchParams({ page: "Start" }));
assert.equal(navigation.read().get("page"), "Start");
for (let i = 0; i < 20; i++) { navigation.go(new URLSearchParams({ page: "Payments" })); navigation.go(new URLSearchParams({ page: "Start" })); }
assert.equal(browser.history.length, 2, "Repeated closing must not grow the history stack");
assert.equal(browser.location.search, "?check=1");

const deepLink = browserAt("https://example.test/#page=Payments");
const direct = createAppNavigation(deepLink);
assert.equal(direct.read().get("page"), "Payments");
createAppNavigation(deepLink);
assert.equal(deepLink.history.length, 2, "Reloading a deep link must not add more history anchors");
deepLink.history.back();
assert.equal(direct.read().get("page"), "Start");
direct.go(new URLSearchParams({ page: "Start", pharmacy: "a" }));
assert.equal(direct.read().get("pharmacy"), "a");
deepLink.history.back();
assert.equal(direct.read().get("pharmacy"), null, "Back from pharmacy details must return to plain Mulai");
direct.openDialog();
direct.openDialog();
assert.equal(deepLink.history.length, 2, "A menu opened on Mulai needs one Back entry without growing the stack");
deepLink.history.back();
assert.equal(direct.read().get("page"), "Start");
assert.equal(deepLink.location.hash, "#page=Start");

const pharmacyTab = browserAt("https://example.test/#page=Pharmacies");
const pharmacyNavigation = createAppNavigation(pharmacyTab);
pharmacyNavigation.go(new URLSearchParams({ page: "Pharmacies", pharmacy: "a" }));
pharmacyTab.history.back();
assert.equal(pharmacyTab.location.hash, "#page=Pharmacies", "Back from details must reveal the pharmacy list");
pharmacyTab.history.back();
assert.equal(pharmacyTab.location.hash, "#page=Start", "Back from the list must still lead to Mulai");

const detailLink = browserAt("https://example.test/#page=Dashboard&pharmacy=a");
const detailNavigation = createAppNavigation(detailLink);
createAppNavigation(detailLink);
assert.equal(detailLink.history.length, 3, "Reloading pharmacy details must reuse the history entry");
detailNavigation.go(new URLSearchParams({ page: "Dashboard" }));
assert.equal(detailNavigation.onPopState().toString(), "page=Dashboard", "Explicit close must return to the tab behind a deep-linked detail");
for (let i = 0; i < 3; i++) {
  detailNavigation.go(new URLSearchParams({ page: "Dashboard", pharmacy: "a" }));
  detailNavigation.go(new URLSearchParams({ page: "Dashboard" }));
  detailNavigation.onPopState();
}
assert.equal(detailLink.history.length, 3, "Opening and closing details repeatedly must not accumulate history");
detailNavigation.go(new URLSearchParams({ page: "Dashboard", pharmacy: "a" }));
detailNavigation.go(new URLSearchParams({ page: "Sales" }));
assert.equal(detailNavigation.onPopState().toString(), "page=Sales", "A transaction shortcut must replace the underlying page after closing the detail");
detailLink.history.back();
assert.equal(detailLink.location.hash, "#page=Start", "A transaction shortcut must keep the single Back step to Mulai");

const previousWindow = globalThis.window;
let event;
try { globalThis.window = { dispatchEvent: (value) => { event = value; } }; returnToStart(); }
finally { if (previousWindow === undefined) delete globalThis.window; else globalThis.window = previousWindow; }
assert.equal(event.type, "herbal-go-home");
console.log("Navigation groups, Mulai back history, deep links and shared return action passed");
