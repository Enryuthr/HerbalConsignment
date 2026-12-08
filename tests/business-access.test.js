import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { offlineDataForRole } from "../src/offlineSnapshot.js";

const source = readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8");
function functionSource(name) {
  const start = source.indexOf(`async function ${name}(`);
  if (start < 0) return "";
  const ends = [source.indexOf("\nasync function ", start + 1), source.indexOf("\nfunction ", start + 1)].filter((index) => index > start);
  return source.slice(start, Math.min(...ends));
}
const user = { id: "u", email: "u@example.test" }, business = { id: "b", owner_id: "u", name: "Usaha lama" };
function client({ existing = null, failTable = "" } = {}) {
  const writes = [];
  return { writes, from(table) {
    let payload;
    return {
      select() { return this; }, eq() { return this; },
      upsert(value, options) { payload = value; writes.push({ table, value, options }); return this; },
      maybeSingle: async () => ({ data: existing, error: null }),
      single: async () => ({ data: table === "businesses" ? payload ? { ...business, name: payload.name } : business : payload, error: table === failTable ? new Error("Write rejected") : null }),
    };
  } };
}
function contextLoader(api, memberships = []) {
  return runInNewContext(`${functionSource("loadBusinessContext")}\nloadBusinessContext;`, {
    supabase: api, loadMemberships: async () => memberships,
    acceptBusinessInvites: async () => false, sleep: async () => {}, missingTeamSchema: () => false,
  });
}
const noMembership = client();
let missingAccess;
try { await contextLoader(noMembership)(user); } catch (error) { missingAccess = error; }
assert.equal(noMembership.writes.length, 0, "Missing membership must not silently create a new empty business");
assert.equal(missingAccess?.code, "business_access_required");
const staffContext = await contextLoader(client(), [{ business_id: "b", role: "salesperson" }])(user);
assert.equal(staffContext.business.id, "b");
assert.equal(staffContext.role, "salesperson");

const roster = [{ user_id: "u", business_id: "b", role: "owner", created_at: "2026-10-01" }, { user_id: "u", business_id: "new-b", role: "salesperson", created_at: "2026-11-03" }];
const membershipQueries = [];
const memberships = runInNewContext(`${functionSource("loadMemberships")}\nloadMemberships;`, { supabase: { from(table) {
  const filters = [];
  return { select() { return this; }, eq(key, value) { filters.push([key, value]); return this; }, order() { return this; }, limit() { return this; }, then(resolve, reject) {
    membershipQueries.push({ table, filters });
    const rows = roster.filter((row) => filters.every(([key, value]) => row[key] === value)).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 1);
    return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
  } };
} } });
assert.equal((await memberships("u"))[0].business_id, "new-b", "Keep initial membership selection when no workspace is active");
assert.equal((await memberships("u", "b"))[0].business_id, "b", "Refreshing an active workspace must not select a newer business membership");
assert.ok(membershipQueries.at(-1).filters.some(([key, value]) => key === "business_id" && value === "b"));
const pinnedApi = client(), requestedBusinesses = [];
const pinnedContext = runInNewContext(`${functionSource("loadBusinessContext")}\nloadBusinessContext;`, {
  supabase: pinnedApi, loadMemberships: async (userId, businessId) => { requestedBusinesses.push(businessId); return businessId === "b" ? [] : [roster[1]]; },
  acceptBusinessInvites: async () => false, sleep: async () => {}, missingTeamSchema: () => false,
});
await assert.rejects(() => pinnedContext(user, "b"), (error) => error.code === "business_access_required", "An active business losing access must not silently switch to another membership");
assert.deepEqual(requestedBusinesses, ["b"]);
assert.equal(pinnedApi.writes.length, 0);
const inviteLookups = [], inviteWaits = [];
const invitedContext = runInNewContext(`${functionSource("loadBusinessContext")}\nloadBusinessContext;`, {
  supabase: client(), loadMemberships: async (userId, businessId) => { inviteLookups.push(businessId); return inviteLookups.length < 3 ? [] : [roster[0]]; },
  acceptBusinessInvites: async () => true, sleep: async (duration) => { inviteWaits.push(duration); }, missingTeamSchema: () => false,
});
assert.equal((await invitedContext(user, "b")).business.id, "b");
assert.deepEqual(inviteLookups, ["b", "b", "b"], "Invitation settlement retries must keep the same active business");
assert.deepEqual(inviteWaits, [250, 750]);

assert.ok(functionSource("createBusinessContext"), "Business creation must be separate from checking access");
for (const existing of [null, business]) {
  const api = client({ existing });
  const create = runInNewContext(`${functionSource("createBusinessContext")}\ncreateBusinessContext;`, { supabase: api });
  const created = await create(user);
  assert.equal(created.business.id, "b");
  assert.equal(created.role, "owner");
  assert.equal(api.writes.filter((write) => write.table === "businesses").length, existing ? 0 : 1, "Reusing an owned business must preserve its name and records");
  if (existing) assert.equal(created.business.name, "Usaha lama");
  const member = api.writes.find((write) => write.table === "business_members").value;
  assert.equal(member.business_id, "b"); assert.equal(member.user_id, "u"); assert.equal(member.email, user.email); assert.equal(member.role, "owner");
}
const rejected = client({ failTable: "businesses" });
const rejectedCreate = runInNewContext(`${functionSource("createBusinessContext")}\ncreateBusinessContext;`, { supabase: rejected });
await assert.rejects(() => rejectedCreate(user), /Write rejected/);
assert.equal(rejected.writes.length, 1, "A failed business write must not create a membership");

function loadModel(datasets) {
  const calls = [];
  const loadCurrentData = runInNewContext(`${functionSource("loadCurrentData")}\nloadCurrentData;`, {
    normalizeData: (value) => value, offlineDataForRole,
    loadAll: async (id, role) => { calls.push({ id, role }); const value = datasets.shift(); if (value instanceof Error) throw value; return value; },
  });
  return { loadCurrentData, calls };
}
const dataset = (role, fields = {}) => ({ products: [], pharmacies: [], businessMembers: [{ business_id: "b", user_id: "u", role }], ...fields });
const owner = { business, role: "owner" }, staff = { business, role: "salesperson" };
for (const data of [dataset("owner", { businessMembers: [] }), dataset("admin"), dataset("owner", { businessMembers: [{ business_id: "other", user_id: "u", role: "owner" }] })]) {
  const model = loadModel([data]);
  await assert.rejects(() => model.loadCurrentData(owner, "u"), (error) => error.code === "business_access_required");
}
const downgrade = loadModel([dataset("salesperson", { expenses: [{ amount: 500 }], businessMembers: [{ business_id: "b", user_id: "u", role: "salesperson" }, { business_id: "b", user_id: "other", email: "private@example.test", role: "owner" }] })]);
const downgraded = await downgrade.loadCurrentData(owner, "u");
assert.equal(downgraded.context.role, "salesperson");
assert.deepEqual(downgraded.data.expenses, []);
assert.equal(downgraded.data.businessMembers.length, 1, "A downgrade must also remove other members' owner-only profile data");
assert.equal(downgrade.calls.length, 1);
const upgrade = loadModel([dataset("owner"), dataset("owner", { expenses: [{ amount: 500 }] })]);
const upgraded = await upgrade.loadCurrentData(staff, "u");
assert.deepEqual(upgrade.calls.map((call) => call.role), ["salesperson", "owner"]);
assert.equal(upgraded.context.role, "owner"); assert.equal(upgraded.data.expenses[0].amount, 500);
const interruptedUpgrade = loadModel([dataset("owner"), new Error("Owner data unavailable")]);
await assert.rejects(() => interruptedUpgrade.loadCurrentData(staff, "u"), /Owner data unavailable/);
const changing = loadModel([dataset("owner"), dataset("salesperson", { expenses: [{ amount: 500 }] })]);
assert.equal((await changing.loadCurrentData(staff, "u")).context.role, "salesperson");
const legacy = loadModel([{ products: [], pharmacies: [], businessMembers: [] }]);
assert.equal((await legacy.loadCurrentData({ business: null, role: "owner" }, "u")).context.role, "owner", "Keep the existing legacy-schema fallback interface");

const createStart = source.indexOf("  async function createOwnBusiness(");
const createCode = source.slice(createStart, source.indexOf("\n  useEffect(", createStart));
const creationRequests = [], creating = [], errors = [], contextRef = { current: { accessDenied: true } };
let refreshed = 0;
const createOwn = runInNewContext(`${createCode}\ncreateOwnBusiness;`, {
  user, contextRef, businessCreation: { current: false }, setCreatingBusiness: (value) => creating.push(value), setLoadError: (value) => errors.push(value), friendlySupabaseError: (error) => error.message,
  refresh: async () => { refreshed++; },
  createBusinessContext: () => new Promise((resolve, reject) => creationRequests.push({ resolve, reject })),
});
const firstCreation = createOwn();
await createOwn();
assert.equal(creationRequests.length, 1, "Repeated taps must not create overlapping businesses");
creationRequests[0].reject(new Error("Network unavailable")); await firstCreation;
assert.equal(creating.at(-1), false); assert.equal(errors.at(-1), "Network unavailable");
const retriedCreation = createOwn();
creationRequests[1].resolve(owner); await retriedCreation;
assert.equal(refreshed, 1); assert.equal(contextRef.current.business.id, "b"); assert.equal(contextRef.current.role, "owner");
console.log("Explicit business creation, current memberships, role changes and legacy access passed");
