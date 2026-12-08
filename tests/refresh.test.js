import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import * as offlineCache from "../src/offlineSnapshot.js";
import { fakeIndexedDB } from "./helpers/fake-indexeddb.js";
import { emptyData } from "../src/reports.js";

const source = readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8");
const start = source.indexOf("  async function refresh(");
const code = source.slice(start, source.indexOf("\n  useEffect(", start));
const loaderStart = source.indexOf("async function loadCurrentData(");
const loader = source.slice(loaderStart, source.indexOf("\nasync function loadAll(", loaderStart));
const dataset = (version, role = "owner", fields = {}) => ({ ...emptyData(), version, businessMembers: [{ business_id: "business", user_id: "user", role }], ...fields });
function session({ loaded = true, context = { business: { id: "business" }, role: "owner", loadedAt: Date.now() }, initialData = {}, useCache = false, deferContext = false } = {}) {
  const pending = [], loading = [], data = [], errors = [], snapshots = [];
  const roles = [], cacheDates = [], saves = [];
  const contexts = [], contextRequests = [], contextRef = { current: context };
  const flags = { ready: loaded, role: context?.role || "", business: context?.business || null, accessRequired: false };
  const ui = { action: { tab: "Deliveries", key: 1 }, pharmacyId: "old-pharmacy", recentIds: ["old-pharmacy"], preferenceScope: "user:business", filters: { month: "2026-10", pharmacyId: "old-pharmacy", productId: "old-product" } };
  ui.financeFilters = { month: "2026-10", pharmacyId: "old-pharmacy", startDate: "", endDate: "" };
  ui.reportFilters = { month: "", pharmacyId: "old-pharmacy", startDate: "2026-10-01", endDate: "2026-10-31" };
  const writeContexts = [], cleared = [];
  let currentData = initialData;
  let message = "Previous error";
  let notice = { awaitingRefresh: true, receipt: { savedAt: "2026-01-01T00:00:00Z" } };
  const noop = () => {};
  const refresh = runInNewContext(`${loader}\n${code}\nrefresh;`, {
    refreshing: { current: false }, refreshSerial: { current: 0 }, loadedData: { current: loaded },
    contextRef, loadBusinessContext: async (...args) => { contextRequests.push(args); if (deferContext) return new Promise((resolve, reject) => contexts.push({ resolve, reject })); throw new Error("Context unavailable offline"); },
    user: { id: "user" }, navigator: { onLine: true }, normalizeData: (value) => value,
    loadAll: () => new Promise((resolve, reject) => pending.push({ resolve, reject })),
    setLoading: (value) => loading.push(value), setData: (value) => { currentData = typeof value === "function" ? value(currentData) : value; data.push(currentData); },
    setLoadError: (value) => errors.push(value), setWriteNotice: (update) => { notice = typeof update === "function" ? update(notice) : update; },
    saveOfflineSnapshot: async (userId, context, value) => { snapshots.push(value); if (useCache) { const saving = offlineCache.saveOfflineSnapshot(userId, context, value); saves.push(saving); await saving; } },
    loadOfflineSnapshot: useCache ? offlineCache.loadOfflineSnapshot : async () => null,
    clearOfflineSnapshot: async (userId) => { cleared.push(userId); if (useCache) await offlineCache.clearOfflineSnapshot(userId); },
    offlineDataForRole: (...args) => offlineCache.offlineDataForRole(...args), friendlySupabaseError: (error) => error.message,
    setBusiness: (value) => { flags.business = value; }, setRole: (value) => { roles.push(value); flags.role = value; }, setWriteContext: (...value) => writeContexts.push(value), setCachedAt: (value) => cacheDates.push(value), setDataReady: (value) => { flags.ready = value; },
    setAccessRequired: (value) => { flags.accessRequired = value; }, setPendingEntries: noop, setPendingError: noop, emptyData,
    setQuickAction: (value) => { ui.action = value; }, setQuickPharmacyId: (value) => { ui.pharmacyId = value; }, setRecentPharmacyIds: (value) => { ui.recentIds = value; }, setPharmacyPreferenceScope: (value) => { ui.preferenceScope = value; }, setFilters: (update) => { ui.filters = update(ui.filters); },
    setFinanceFilters: (update) => { ui.financeFilters = update(ui.financeFilters); },
    setReportFilters: (update) => { ui.reportFilters = update(ui.reportFilters); },
    setMessage: (value) => { message = value; }, toast: (set, value) => set(value),
  });
  return { refresh, pending, loading, data, errors, snapshots, roles, cacheDates, saves, contexts, contextRequests, contextRef, flags, ui, writeContexts, cleared, notice: () => notice, message: () => message };
}

const s = session();
const older = s.refresh();
const newer = s.refresh();
s.pending[0].resolve(dataset("older"));
await older;
assert.equal(s.data.length, 0, "An older completion cannot replace the newer request's data");
assert.deepEqual(s.loading, [true, true], "An older request must not clear loading while the latest request is pending");
assert.equal(s.notice().awaitingRefresh, true, "Old data cannot unlock a pending saved-record confirmation");
await s.refresh({ quiet: true });
assert.equal(s.pending.length, 2, "Quiet refresh stays suppressed until the current request finishes");
s.pending[1].resolve(dataset("newer"));
await newer;
assert.deepEqual(s.data, [dataset("newer")]);
assert.deepEqual(s.snapshots, [dataset("newer")]);
assert.equal(s.loading.at(-1), false);
assert.equal(s.notice().awaitingRefresh, false);
assert.equal(s.message(), "", "A successful refresh clears a stale error message");

const f = session();
const oldFailure = f.refresh();
const current = f.refresh();
f.pending[0].reject(new Error("Old network failure"));
await oldFailure;
assert.equal(f.errors.length, 0, "A superseded failure must not display an error over a newer request");
assert.deepEqual(f.loading, [true, true]);
f.pending[1].reject(new Error("Current network failure"));
await current;
assert.deepEqual(f.errors, ["Current network failure"]);
assert.equal(f.data.length, 0);
assert.equal(f.snapshots.length, 0);
assert.equal(f.loading.at(-1), false);
assert.equal(f.notice().awaitingRefresh, true);

const contextRace = session({ context: null, deferContext: true });
const oldContext = contextRace.refresh(), newContext = contextRace.refresh();
contextRace.contexts[1].resolve({ business: { id: "business" }, role: "salesperson" });
contextRace.contexts[0].resolve({ business: { id: "business" }, role: "owner" });
await oldContext;
assert.equal(contextRace.contextRef.current.role, "salesperson", "Older context lookup cannot restore superseded owner access");
assert.equal(contextRace.pending.length, 1, "Superseded context lookup must not fetch or cache obsolete data");
contextRace.pending[0].resolve(dataset("latest-staff", "salesperson"));
await newContext;
assert.equal(contextRace.roles.at(-1), "salesperson");

const expiredContext = session({ context: { business: { id: "business" }, role: "owner", loadedAt: Date.now() - 600000 }, deferContext: true });
const pinnedRefresh = expiredContext.refresh();
assert.equal(expiredContext.contextRequests[0][1], "business", "Expired context refresh must keep the active business ID");
expiredContext.contexts[0].resolve({ business: { id: "business" }, role: "owner" });
await new Promise(setImmediate);
expiredContext.pending[0].resolve(dataset("same-business"));
await pinnedRefresh;
assert.equal(expiredContext.flags.business.id, "business");

const originalDatabase = globalThis.indexedDB;
globalThis.indexedDB = fakeIndexedDB();
try {
  const owner = { business: { id: "business" }, role: "owner", loadedAt: Date.now() }, staff = { ...owner, role: "salesperson" };
  const savedAt = Date.now() - 86400000;
  const staffData = { ...emptyData(), businessMembers: [{ business_id: "business", user_id: "user", role: "salesperson" }] };
  await offlineCache.saveOfflineSnapshot("user", staff, staffData, savedAt);
  const promotion = session({ loaded: false, context: owner, useCache: true });
  const failedPromotion = promotion.refresh();
  promotion.pending[0].reject(new Error("Incomplete owner refresh"));
  await failedPromotion;
  assert.equal(promotion.roles.at(-1), "salesperson", "Failed owner loading cannot make incomplete staff data into owner reports");
  assert.equal(promotion.cacheDates.at(-1), savedAt);

  const ownerData = { ...staffData, businessMembers: [{ business_id: "business", user_id: "user", role: "owner" }], expenses: [{ business_id: "business", amount: 5000 }] };
  await offlineCache.saveOfflineSnapshot("user", owner, ownerData, savedAt);
  const downgrade = session({ loaded: false, context: staff, useCache: true });
  const failedDowngrade = downgrade.refresh();
  downgrade.pending[0].reject(new Error("Staff data unavailable"));
  await failedDowngrade;
  assert.equal(downgrade.roles.at(-1), "salesperson");
  assert.equal(downgrade.data.at(-1).expenses.length, 0);
  assert.equal((await offlineCache.loadOfflineSnapshot("user")).role, "salesperson");
  const reload = session({ loaded: false, context: null, useCache: true });
  await reload.refresh();
  assert.equal(reload.roles.at(-1), "salesperson", "A later fully offline reload keeps the downgraded role");
  assert.equal(reload.cacheDates.at(-1), savedAt);

  await offlineCache.saveOfflineSnapshot("user", owner, ownerData, savedAt);
  const alreadyLoaded = session({ context: staff, initialData: ownerData, useCache: true });
  const failedLoaded = alreadyLoaded.refresh();
  alreadyLoaded.pending[0].reject(new Error("Refresh unavailable after role change"));
  await failedLoaded;
  assert.equal(alreadyLoaded.roles.at(-1), "salesperson");
  assert.equal(alreadyLoaded.data.at(-1).expenses.length, 0);
  assert.equal((await offlineCache.loadOfflineSnapshot("user")).role, "salesperson");

  const recovered = session({ loaded: false, context: owner, useCache: true });
  const fresh = recovered.refresh();
  recovered.pending[0].resolve(ownerData);
  await fresh; await Promise.all(recovered.saves);
  assert.equal(recovered.roles.at(-1), "owner", "A complete fresh owner load restores owner reports");
  assert.equal(recovered.data.at(-1).expenses.length, 1);
  assert.equal((await offlineCache.loadOfflineSnapshot("user")).role, "owner");

  const promotionLoad = session({ context: staff, initialData: staffData, useCache: true });
  const promote = promotionLoad.refresh();
  promotionLoad.pending[0].resolve({ ...ownerData, expenses: [] });
  await new Promise(setImmediate);
  assert.equal(promotionLoad.pending.length, 2);
  assert.equal(promotionLoad.roles.length, 0, "A fresh owner membership alone cannot publish incomplete owner reports");
  promotionLoad.pending[1].resolve(ownerData);
  await promote; await Promise.all(promotionLoad.saves);
  assert.equal(promotionLoad.roles.at(-1), "owner");
  assert.equal(promotionLoad.data.at(-1).expenses[0].amount, 5000);

  const liveDowngrade = session({ context: owner, initialData: ownerData });
  const downgradedLive = liveDowngrade.refresh();
  liveDowngrade.pending[0].resolve(staffData);
  await downgradedLive;
  assert.equal(liveDowngrade.flags.role, "salesperson");
  assert.match(liveDowngrade.message(), /Hanya pemilik/, "Explain why an existing edit closes after a downgrade");

  const lostAccess = session({ context: owner, initialData: ownerData, useCache: true });
  const lost = lostAccess.refresh();
  lostAccess.pending[0].resolve({ ...emptyData(), businessMembers: [] });
  await lost;
  assert.equal(lostAccess.flags.ready, false);
  assert.equal(lostAccess.flags.accessRequired, true);
  assert.equal(lostAccess.flags.role, "");
  assert.equal(lostAccess.flags.business, null);
  assert.equal(lostAccess.ui.action.key, 0, "A stale shortcut must not reopen a form after access recovery or business setup");
  assert.equal(lostAccess.ui.pharmacyId, "");
  assert.equal(lostAccess.ui.recentIds.length, 0);
  assert.equal(lostAccess.ui.filters.pharmacyId, "");
  assert.equal(lostAccess.ui.filters.productId, "");
  assert.equal(lostAccess.ui.reportFilters.pharmacyId, "");
  assert.equal(lostAccess.ui.reportFilters.startDate, "2026-10-01");
  assert.equal(lostAccess.ui.filters.month, "2026-10", "Keep the selected reporting month while clearing business-specific IDs");
  assert.equal(lostAccess.notice(), null);
  assert.ok(Object.values(lostAccess.data.at(-1)).every((rows) => rows.length === 0));
  assert.deepEqual(lostAccess.writeContexts.at(-1), ["", ""], "Losing membership stops the old business's automatic outbox sends");
  assert.equal(await offlineCache.loadOfflineSnapshot("user"), null);
  await offlineCache.saveOfflineSnapshot("user", owner, ownerData, savedAt);
  await lostAccess.refresh();
  assert.equal(lostAccess.flags.ready, false, "A subsequent network failure must not restore a known-revoked cache");
  assert.equal(lostAccess.data.length, 1);

  const restoredContext = session({ context: { ...owner, accessDenied: true }, loaded: false, deferContext: true, useCache: true });
  restoredContext.flags.accessRequired = true;
  const restoredButUnavailable = restoredContext.refresh();
  restoredContext.contexts[0].resolve(owner);
  await new Promise(setImmediate);
  restoredContext.pending[0].reject(new Error("Data unavailable after access restored"));
  await restoredButUnavailable;
  assert.equal(restoredContext.flags.accessRequired, false, "Confirmed membership recovery must not keep offering a separate business when only data loading failed");

  const staleDenial = session();
  const deniedOlder = staleDenial.refresh(), validNewer = staleDenial.refresh();
  staleDenial.pending[1].resolve(ownerData); await validNewer;
  staleDenial.pending[0].resolve(emptyData()); await deniedOlder;
  assert.equal(staleDenial.flags.ready, true);
  assert.equal(staleDenial.flags.role, "owner");
  assert.deepEqual(staleDenial.cleared, [], "A superseded denial cannot clear the current session or its cache");
} finally { globalThis.indexedDB = originalDatabase; }
console.log("Refresh races, saved-confirmation freshness and cache role reconciliation passed");
