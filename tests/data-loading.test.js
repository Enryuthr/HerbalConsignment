import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8");
const code = source.slice(source.indexOf("const TABLE_ORDER_COLUMNS"), source.indexOf("function mergeLines"));
function loader(records, { cap = 1000, countAvailable = true, respond } = {}) {
  const calls = [];
  const supabase = { from(table) {
    const query = { table, orders: [], filters: [], from: 0, to: 999,
      select(columns, options) { this.options = options; return this; },
      order(column) { this.orders.push(column); return this; },
      range(from, to) { this.from = from; this.to = to; return this; },
      eq(column, value) { this.filters.push([column, value]); return this; },
      then(resolve, reject) {
        const eligible = records.filter((row) => this.filters.every(([key, value]) => row[key] === value));
        const response = { data: eligible.slice(this.from, Math.min(this.to + 1, this.from + cap)), error: null, count: countAvailable && this.options?.count === "exact" ? eligible.length : null };
        calls.push({ table, from: this.from, to: this.to, filters: this.filters, orders: this.orders });
        return Promise.resolve(respond?.(this, response) || response).then(resolve, reject);
      },
    };
    return query;
  } };
  return { ...runInNewContext(`${code}\n({ select, selectOptional });`, { supabase }), calls };
}
const records = Array.from({ length: 2505 }, (_, index) => ({ id: `row-${index}`, business_id: "a", created_at: "2026-11-03" }));
const normal = loader([...records, { id: "other-business", business_id: "b" }]);
const complete = await normal.select("delivery_items", "a");
assert.equal(complete.length, 2505);
assert.deepEqual(normal.calls.map((call) => call.from), [0, 1000, 2000]);
assert.ok(normal.calls.every((call) => JSON.stringify(call.filters) === JSON.stringify([["business_id", "a"]])));
assert.ok(normal.calls.every((call) => call.orders.join(",") === "created_at,id"));

const capped = loader(records, { cap: 333 });
assert.equal((await capped.select("sales_items", "a")).length, records.length, "A server limit below 1,000 must not truncate financial history");
assert.deepEqual(capped.calls.map((call) => call.from), [0, 333, 666, 999, 1332, 1665, 1998, 2331]);
const noCount = loader(records.slice(0, 7), { cap: 2, countAvailable: false });
assert.equal((await noCount.select("payments", "a")).length, 7, "Without count metadata, read until the server returns an empty page");
assert.deepEqual(noCount.calls.map((call) => call.from), [0, 2, 4, 6, 7]);
assert.equal((await loader([]).select("expenses", "a")).length, 0);

const failed = loader(records, { respond: (query, response) => query.from ? { data: null, error: { message: "Network failed on later page" } } : response });
await assert.rejects(() => failed.select("delivery_items", "a"), (error) => error.message === "Network failed on later page");
await assert.rejects(() => loader([], { respond: () => ({ data: null, error: null }) }).select("payments", "a"), /Data .*belum|Data .*tidak/i, "A malformed success must not become a zero-valued report");
const shortRead = loader(records.slice(0, 7), { cap: 2, respond: (query, response) => query.from ? { ...response, data: [] } : response });
await assert.rejects(() => shortRead.select("sales_items", "a"), /belum lengkap/i, "A read that stops before the server's declared total must fail");
const repeatedPage = loader(records.slice(0, 4), { cap: 2, respond: (query, response) => query.from ? { ...response, data: records.slice(0, 2) } : response });
await assert.rejects(() => repeatedPage.select("delivery_items", "a"), /berulang|duplikat/i, "Repeated pages must not inflate quantities or loop forever");
await assert.rejects(() => loader([]).select("unknown_table", "a"), /Urutan halaman/);

const optionalMissing = loader([], { respond: () => ({ data: null, error: { code: "42P01", message: "Missing audit table" } }) });
assert.equal((await optionalMissing.selectOptional("audit_logs", "a", (error) => error.code === "42P01")).length, 0);
await assert.rejects(() => failed.selectOptional("delivery_items", "a", () => false), (error) => error.message === "Network failed on later page");
const memberships = loader([{ user_id: "same-user", business_id: "a" }, { user_id: "same-user", business_id: "b" }], { cap: 1 });
assert.equal((await memberships.select("business_members")).length, 2, "Membership identity includes the business as well as the user");
assert.ok(memberships.calls.every((call) => call.orders.join(",") === "created_at,user_id"));
await assert.rejects(() => loader([], { respond: () => ({ data: [{}], error: null, count: null }) }).select("products", "a"), /tidak lengkap/);
console.log("Complete scoped loading, server row limits, malformed responses and pagination failures passed");
