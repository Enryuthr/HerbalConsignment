import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const mainSource = readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8");
const swSource = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
const viteConfig = readFileSync(new URL("../vite.config.js", import.meta.url), "utf8");
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

function functionSource(name) {
  const start = mainSource.indexOf(`async function ${name}(`);
  if (start < 0) return "";
  const ends = [
    mainSource.indexOf("\nasync function ", start + 1),
    mainSource.indexOf("\nfunction ", start + 1),
    mainSource.indexOf("\nconst TABLE_ORDER_COLUMNS", start + 1),
  ].filter((index) => index > start);
  return mainSource.slice(start, Math.min(...ends));
}

// 1. Paired version bump 2026-12-09.2
assert.equal(mainSource.match(/const APP_VERSION = "([^"]+)";/)?.[1], "2026-12-09.2");
assert.equal(swSource.match(/const SHELL_CACHE = "herbal-shell-([^"]+)";/)?.[1], "2026-12-09.2");

// 2. loadBusinessContext: 1 round-trip when existing member row includes joined businesses(*)
let inviteCalls = 0;
let businessTableCalls = 0;
const joinedBusiness = { id: "b1", owner_id: "u1", name: "FIFA Herbal" };
const fastContext = runInNewContext(`${functionSource("loadBusinessContext")}\nloadBusinessContext;`, {
  supabase: { from(table) { if (table === "businesses") businessTableCalls++; return { select() { return this; }, eq() { return this; }, single: async () => ({ data: joinedBusiness, error: null }) }; } },
  loadMemberships: async () => [{ business_id: "b1", user_id: "u1", role: "owner", businesses: joinedBusiness }],
  acceptBusinessInvites: async () => { inviteCalls++; return 0; },
  sleep: async () => {},
  missingTeamSchema: () => false,
});
const fastResult = await fastContext({ id: "u1", email: "owner@test.id" });
assert.equal(fastResult.business.id, "b1");
assert.equal(fastResult.role, "owner");
assert.equal(inviteCalls, 0, "Existing members must not query business_invites on every cold start");
assert.equal(businessTableCalls, 0, "Joined businesses(*) payload must skip the extra businesses round-trip");

// Fallback when businesses join is not present in membership row
let fallbackBusinessCalls = 0;
const fallbackContext = runInNewContext(`${functionSource("loadBusinessContext")}\nloadBusinessContext;`, {
  supabase: { from(table) { if (table === "businesses") fallbackBusinessCalls++; return { select() { return this; }, eq() { return this; }, single: async () => ({ data: joinedBusiness, error: null }) }; } },
  loadMemberships: async () => [{ business_id: "b1", user_id: "u1", role: "salesperson" }],
  acceptBusinessInvites: async () => { inviteCalls++; return 0; },
  sleep: async () => {},
  missingTeamSchema: () => false,
});
const fallbackResult = await fallbackContext({ id: "u1", email: "staff@test.id" });
assert.equal(fallbackResult.business.id, "b1");
assert.equal(fallbackBusinessCalls, 1, "Missing joined business falls back cleanly to querying businesses");
assert.equal(inviteCalls, 0, "Fallback path for existing member still skips invite check");

// New invited user: empty membership triggers invite claim + settlement retry
let membershipAttempts = 0;
let claimedInvitesCalls = 0;
const waits = [];
const invitedContext = runInNewContext(`${functionSource("loadBusinessContext")}\nloadBusinessContext;`, {
  supabase: { from() { return { select() { return this; }, eq() { return this; }, single: async () => ({ data: joinedBusiness, error: null }) }; } },
  loadMemberships: async () => {
    membershipAttempts += 1;
    return membershipAttempts < 3 ? [] : [{ business_id: "b1", user_id: "u2", role: "salesperson", businesses: joinedBusiness }];
  },
  acceptBusinessInvites: async () => { claimedInvitesCalls += 1; return 1; },
  sleep: async (ms) => { waits.push(ms); },
  missingTeamSchema: () => false,
});
const invitedResult = await invitedContext({ id: "u2", email: "new@test.id" });
assert.equal(invitedResult.business.id, "b1");
assert.equal(claimedInvitesCalls, 1, "Unlinked user checks and accepts pending invites");
assert.deepEqual(waits, [250, 750], "Invite settlement retries preserve 250ms and 750ms backoff");

// 3. loadMemberships requests joined businesses(*) in one query (with fallback if relation unavailable)
const membershipSelects = [];
const loadMemberships = runInNewContext(`${functionSource("loadMemberships")}\nloadMemberships;`, {
  supabase: {
    from() {
      return {
        select(cols) { membershipSelects.push(cols); return this; },
        eq() { return this; },
        order() { return this; },
        limit() { return this; },
        then(resolve) { return Promise.resolve({ data: [{ business_id: "b1", role: "owner", businesses: joinedBusiness }], error: null }).then(resolve); },
      };
    },
  },
});
await loadMemberships("u1");
assert.match(membershipSelects[0], /businesses\(\*\)/, "loadMemberships must join businesses(*) in a single round-trip");

// 4. loadAll defers heavy audit_logs & business_invites off the critical startup path
const queriedTables = [];
const loadAll = runInNewContext(`${functionSource("loadAll")}\nloadAll;`, {
  select: async (table) => { queriedTables.push(table); return []; },
  selectOptional: async (table) => { queriedTables.push(table); return []; },
  missingInviteSchema: () => false,
  missingAuditSchema: () => false,
});
const startupData = await loadAll("b1", "owner");
assert.equal(queriedTables.includes("audit_logs"), false, "Startup loadAll must defer audit_logs");
assert.equal(queriedTables.includes("business_invites"), false, "Startup loadAll must defer business_invites");
assert.deepEqual(Array.from(startupData.auditLogs), []);
assert.deepEqual(Array.from(startupData.businessInvites), []);

// 5. On-demand loadTeamActivity fetches latest 100 audit_logs (descending) + business_invites
const activityQueries = [];
const loadTeamActivity = runInNewContext(`${functionSource("loadTeamActivity")}\nloadTeamActivity;`, {
  supabase: {
    from(table) {
      const q = { table, orders: [], limitValue: null };
      activityQueries.push(q);
      return {
        select() { return this; },
        eq() { return this; },
        order(col, opts) { q.orders.push([col, opts]); return this; },
        limit(n) { q.limitValue = n; return this; },
        then(resolve) { return Promise.resolve({ data: [{ id: "log-1", created_at: "2026-12-08T01:00:00Z" }], error: null }).then(resolve); },
      };
    },
  },
  selectOptional: async (table) => { activityQueries.push({ table, optional: true }); return [{ id: "inv-1" }]; },
  missingInviteSchema: () => false,
  missingAuditSchema: () => false,
});
const activity = await loadTeamActivity("b1");
assert.equal(activity.auditLogs.length, 1);
assert.equal(activity.businessInvites.length, 1);
const auditQuery = activityQueries.find((q) => q.table === "audit_logs");
assert.ok(auditQuery, "loadTeamActivity must query audit_logs on demand");
assert.equal(auditQuery.limitValue, 100, "audit_logs on-demand query must cap at 100 latest rows");
assert.equal(auditQuery.orders[0]?.[1]?.ascending, false, "audit_logs must order newest first");

// 6. Cache-first startup hydration & non-alarming online refresh banner
assert.match(mainSource, /loadOfflineSnapshot\(user\.id\)\.then/, "Tracker mount must hydrate valid IndexedDB cache immediately in parallel with refresh()");
assert.match(mainSource, /if \(!active \|\| loadedData\.current \|\| contextRef\.current \|\| !cached\) return;/, "Mount cache hydration must abort if contextRef already resolved to prevent stale overwrite");
assert.match(mainSource, /const flushReady = Boolean\(writeScope\) && \(!loading \|\| cachedAt === 0\);/, "Outbox auto-flush must wait until refresh settles membership");
assert.match(mainSource, /backgroundInviteChecked\.current === user\.id/, "Multi-business invites must still be claimed non-blockingly after initial login settles");
assert.match(mainSource, /teamActivity\.error && !cachedAt/, "Failed loadTeamActivity must surface visible retry error instead of silent empty table");
assert.match(mainSource, /\(!connectionOnline \|\| \(cachedAt > 0 && !loading\)\)/, "Do not flash offline amber warning banner while online cache-first refresh is completing");

// 7. Vite manualChunks vendor splitting + Supabase preconnect + instant boot HTML shell
assert.match(viteConfig, /manualChunks/, "vite.config.js must split vendor chunks for parallel HTTP/2 loading and long-term caching");
assert.match(viteConfig, /vendor-react/, "vite.config.js must split React into vendor-react chunk");
assert.match(viteConfig, /vendor-supabase/, "vite.config.js must split Supabase SDK into vendor-supabase chunk");
assert.match(viteConfig, /rel="preconnect"/, "vite.config.js must inject Supabase preconnect link when VITE_SUPABASE_URL is present");
assert.match(viteConfig, /parsed\.protocol === "https:" \|\| parsed\.protocol === "http:"/, "supabasePreconnect must validate http/https protocol");
assert.match(html, /boot-shell/, "index.html must include instant Botanical Ledger boot shell to eliminate blank white flash");
assert.match(html, /\.boot-shell \{ box-sizing: border-box;/, "boot-shell must use border-box to avoid 48px overflow scrollbar");

console.log("Startup performance optimizations tests passed");
