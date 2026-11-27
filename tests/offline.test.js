import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { usableSnapshot, loadOfflineSnapshot, saveOfflineSnapshot } from "../src/offlineSnapshot.js";
import { fakeIndexedDB } from "./helpers/fake-indexeddb.js";

const now = Date.now();
const snapshot = { version: 1, userId: "u", business: { id: "b" }, role: "owner", savedAt: now, data: { products: [], pharmacies: [], payments: [] } };
assert.equal(usableSnapshot(snapshot, "u", now), true);
assert.equal(usableSnapshot(snapshot, "other", now), false);
assert.equal(usableSnapshot({ ...snapshot, savedAt: now - 8 * 86400000 }, "u", now), false);
assert.equal(usableSnapshot({ ...snapshot, role: "admin" }, "u", now), false);
assert.equal(usableSnapshot({ ...snapshot, data: { ...snapshot.data, payments: [{ business_id: "other" }] } }, "u", now), false);
for (const row of [null, 1, "bad", [], true]) {
  assert.equal(usableSnapshot({ ...snapshot, data: { ...snapshot.data, payments: [row] } }, "u", now), false, "Malformed cached rows cannot become stock or financial data");
}
for (const savedAt of [String(now), NaN, Infinity, null, now + 600000]) {
  assert.equal(usableSnapshot({ ...snapshot, savedAt }, "u", now), false);
}
const originalDatabase = globalThis.indexedDB;
globalThis.indexedDB = fakeIndexedDB();
try {
  const owner = { business: snapshot.business, role: "owner" }, staff = { ...owner, role: "salesperson" };
  const savedAt = now - 86400000;
  const data = { ...snapshot.data, businessMembers: [{ business_id: "b", user_id: "u", role: "owner" }, { business_id: "b", user_id: "other", email: "private@example.test", role: "owner" }], expenses: [{ business_id: "b", amount: 2500 }], supplierPayments: [{ business_id: "b", amount: 1000 }], stockCounts: [{ business_id: "b" }], monthlyReviews: [{ business_id: "b" }], auditLogs: [{ business_id: "b" }], businessInvites: [{ business_id: "b" }] };
  assert.equal(await saveOfflineSnapshot("u", owner, data, savedAt), true);
  const cachedOwner = await loadOfflineSnapshot("u", owner);
  assert.equal(cachedOwner.savedAt, savedAt, "Snapshot age must not change when saving an existing snapshot");
  assert.equal(cachedOwner.data.expenses.length, 1);
  assert.deepEqual(cachedOwner.data.auditLogs, []);
  assert.deepEqual(cachedOwner.data.businessInvites, []);
  assert.equal(await loadOfflineSnapshot("u", { ...owner, accessDenied: true }), null, "A known access loss must not restore cached owner data");
  const downgraded = await loadOfflineSnapshot("u", staff);
  assert.equal(downgraded.role, "salesperson");
  assert.equal(downgraded.savedAt, savedAt);
  for (const key of ["expenses", "supplierPayments", "stockCounts", "monthlyReviews"]) assert.deepEqual(downgraded.data[key], []);
  assert.equal(downgraded.data.businessMembers.length, 1);
  assert.equal(downgraded.data.businessMembers[0].user_id, "u");
  assert.equal((await loadOfflineSnapshot("u")).role, "salesperson", "A fully offline reload retains a server-confirmed downgrade");
  const promoted = await loadOfflineSnapshot("u", owner);
  assert.equal(promoted.role, "salesperson", "An incomplete staff snapshot cannot be promoted into owner financial reports");
  assert.equal(await loadOfflineSnapshot("u", { ...owner, business: { id: "other" } }), null);
  assert.equal(await loadOfflineSnapshot("u", { ...owner, role: "admin" }), null);
  await saveOfflineSnapshot("u", owner, data, savedAt);
  globalThis.indexedDB.failPuts = true;
  assert.equal((await loadOfflineSnapshot("u", staff)).role, "salesperson");
  assert.equal(await loadOfflineSnapshot("u"), null, "Remove obsolete owner cache if persisting its downgrade fails");
} finally { globalThis.indexedDB = originalDatabase; }
const handlers = new Map(), cacheData = new Map();
let online = true;
const root = '<script src="/assets/app.js"></script><link href="/assets/app.css"><img src="https://other.example/private.png">';
const cache = { put: async (key, value) => cacheData.set(typeof key === "string" ? key : key.url, value), addAll: async (urls) => { urls.forEach((url) => cacheData.set(url, { ok: true })); } };
runInNewContext(readFileSync(new URL("../public/sw.js", import.meta.url), "utf8"), {
  self: { addEventListener: (name, handler) => handlers.set(name, handler), location: { origin: "https://herbal.example" }, skipWaiting: async () => {}, clients: { claim: async () => {} } },
  caches: { open: async () => cache, keys: async () => [], match: async (key) => cacheData.get(typeof key === "string" ? key : key.url), delete: async () => {} },
  fetch: async () => { if (!online) throw new Error("offline"); return { ok: true, clone() { return this; }, text: async () => root }; },
  URL, Response,
});
let pending;
handlers.get("install")({ waitUntil: (value) => { pending = value; } });
await pending;
assert.equal(cacheData.has("https://herbal.example/assets/app.js"), true);
assert.equal(cacheData.has("https://other.example/private.png"), false);
let intercepted = false;
handlers.get("fetch")({ request: { method: "GET", mode: "cors", url: "https://db.supabase.co/rest/v1/payments" }, respondWith: () => { intercepted = true; } });
assert.equal(intercepted, false, "The service worker must not intercept or cache Supabase requests");
handlers.get("fetch")({ request: { method: "POST", mode: "cors", url: "https://herbal.example/api" }, respondWith: () => { intercepted = true; } });
assert.equal(intercepted, false);
online = false;
handlers.get("fetch")({ request: { method: "GET", mode: "navigate", url: "https://herbal.example/" }, respondWith: (value) => { pending = value; } });
assert.equal(await pending, cacheData.get("/"));
console.log("Scoped offline snapshot validation and app-shell-only service worker caching tests passed");
