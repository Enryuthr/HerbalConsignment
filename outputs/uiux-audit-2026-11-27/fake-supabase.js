// Browser test fixture only. This module is substituted at build time and is never deployed.
import { today, normalizeData, availableStock, emptyData } from "../../src/reports.js";

const USER = "00000000-0000-0000-0000-000000000001";
const BUSINESS = "10000000-0000-0000-0000-000000000001";
const PHARMACY = "30000000-0000-0000-0000-000000000001";
const PRODUCT = "20000000-0000-0000-0000-000000000001";
const SECOND_PRODUCT = "20000000-0000-0000-0000-000000000002";
const now = today();
const [year, month] = now.slice(0, 7).split("-").map(Number);
const previous = new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 7);
const expiry = new Date(Date.parse(`${now}T00:00:00Z`) + 20 * 86400000).toISOString().slice(0, 10);
const stamp = `${previous}-01T00:00:00Z`;
const seed = {
  ...emptyData(),
  products: [{ id: PRODUCT, business_id: BUSINESS, code: "P001", name: "Herbal madu botol", purchase_price: 60000, selling_price: 90000, created_at: stamp }, { id: SECOND_PRODUCT, business_id: BUSINESS, code: "P002", name: "Produk herbal dengan nama panjang untuk pemeriksaan tampilan", purchase_price: 10000, selling_price: 15000, created_at: stamp }],
  pharmacies: [{ id: PHARMACY, business_id: BUSINESS, code: "PH001", name: "Apotek Sehat Sentosa", address: "Alamat contoh", created_at: stamp }, { id: "30000000-0000-0000-0000-000000000002", business_id: BUSINESS, code: "PH002", name: "Apotek dengan nama cabang yang sangat panjang", created_at: stamp }],
  deliveryBatches: [{ id: "d1", business_id: BUSINESS, pharmacy_id: PHARMACY, date: `${previous}-01`, code: "DB001", owner_id: USER, created_at: stamp }],
  deliveryItems: [{ id: "di1", business_id: BUSINESS, batch_id: "d1", product_id: PRODUCT, quantity_sent: 10, purchase_price: 60000, lot_number: "LOT-MADU", expires_on: expiry, created_at: stamp }, { id: "di2", business_id: BUSINESS, batch_id: "d1", product_id: SECOND_PRODUCT, quantity_sent: 15, purchase_price: 10000, created_at: stamp }],
  salesReports: [{ id: "s1", business_id: BUSINESS, pharmacy_id: PHARMACY, date: `${previous}-05`, code: "S001", owner_id: USER, created_at: stamp }],
  salesItems: [{ id: "si1", business_id: BUSINESS, report_id: "s1", product_id: PRODUCT, quantity_sold: 2, purchase_price: 60000, selling_price: 90000, created_at: stamp }],
  payments: [{ id: "pay1", business_id: BUSINESS, pharmacy_id: PHARMACY, date: `${previous}-06`, amount_paid: 50000, code: "PAY001", owner_id: USER, created_at: stamp }],
  stockCounts: [{ id: "count1", business_id: BUSINESS, pharmacy_id: PHARMACY, product_id: PRODUCT, date: `${previous}-28`, quantity_counted: 7, created_at: stamp }],
  businessMembers: [{ user_id: USER, business_id: BUSINESS, role: "owner", display_name: "Pemilik contoh", email: "contoh@example.test", created_at: stamp }],
};
const map = { delivery_batches: "deliveryBatches", delivery_items: "deliveryItems", sales_reports: "salesReports", sales_items: "salesItems", inventory_returns: "inventoryReturns", supplier_payments: "supplierPayments", business_members: "businessMembers", business_invites: "businessInvites", audit_logs: "auditLogs", stock_counts: "stockCounts", monthly_reviews: "monthlyReviews", pharmacy_followups: "pharmacyFollowups" };
seed.pharmacies.push({ id: "30000000-0000-0000-0000-000000000003", business_id: BUSINESS, code: "PH003", name: "Apotek Melati", created_at: stamp });
seed.businessMembers[0].role = new URL(location.href).searchParams.get("role") === "staff" ? "salesperson" : "owner";
seed.payments[0].date = now;
const memberTemplate = { ...seed.businessMembers[0] };
let data = JSON.parse(localStorage.getItem("herbal_fixture_data") || "null") || seed;
const accessParams = new URL(location.href).searchParams;
if (accessParams.get("credit") === "1") {
  seed.payments.push({ id: "pay-other", business_id: BUSINESS, pharmacy_id: seed.pharmacies[1].id, date: now, amount_paid: 200000, code: "PAY009", owner_id: USER, created_at: stamp });
}
let memberMode = localStorage.getItem("herbal_fixture_member_mode") || (accessParams.get("membership") === "none" ? "none" : seed.businessMembers[0].role);
let businesses = JSON.parse(localStorage.getItem("herbal_fixture_businesses") || "null") || [{ id: BUSINESS, owner_id: memberMode === "owner" || accessParams.get("owns_business") === "1" ? USER : "10000000-0000-0000-0000-000000000099", name: "FIFA Herbal — data contoh" }];
let businessWrites = 0, creationFailed = false;
function applyMembership() {
  data.businessMembers = data.businessMembers.filter((member) => member.business_id !== BUSINESS || member.user_id !== USER);
  if (memberMode !== "none") data.businessMembers.push({ ...memberTemplate, role: memberMode });
  localStorage.setItem("herbal_fixture_member_mode", memberMode);
}
applyMembership();
let requests = JSON.parse(localStorage.getItem("herbal_fixture_requests") || "{}");
let offline = localStorage.getItem("herbal_fixture_offline") === "true";
let refreshBlocked = false;
let rejectedAuditSale = false;
const simulateRefreshFailure = new URL(location.href).searchParams.get("refresh_failure") === "1";
const simulatePageFailure = new URL(location.href).searchParams.get("page_failure") === "1";
let pageBlocked = simulatePageFailure;
Object.defineProperty(navigator, "onLine", { configurable: true, get: () => !offline });
const persist = () => { localStorage.setItem("herbal_fixture_data", JSON.stringify(data)); localStorage.setItem("herbal_fixture_requests", JSON.stringify(requests)); const bar = document.querySelector(".fixture-controls"); if (bar) { bar.dataset.saleCount = String(data.salesReports.length); bar.dataset.paymentCount = String(data.payments.length); } };
const persistBusinesses = () => { localStorage.setItem("herbal_fixture_businesses", JSON.stringify(businesses)); persist(); const bar = document.querySelector(".fixture-controls"); if (bar) bar.dataset.businessWrites = String(businessWrites); };
const realNow = Date.now.bind(Date);
let clockAdvance = 0;
Date.now = () => realNow() + clockAdvance;
function addOtherBusiness() {
  const id = "10000000-0000-0000-0000-000000000002";
  if (!businesses.some((row) => row.id === id)) {
    businesses.push({ id, owner_id: "10000000-0000-0000-0000-000000000099", name: "Usaha lain — data contoh" });
    data.businessMembers.push({ ...memberTemplate, business_id: id, role: "salesperson", created_at: new Date(realNow() + 600000).toISOString() });
  }
  clockAdvance += 360000;
  persistBusinesses(); window.dispatchEvent(new Event("focus"));
}

class Query {
  constructor(table) { this.table = table; this.filters = []; this.orders = []; this.from = 0; this.to = Infinity; this.one = false; }
  select() { return this; }
  upsert(value) { this.write = value; return this; }
  eq(key, value) { this.filters.push([key, value]); return this; }
  order(key, options = {}) { this.orders.push([key, options.ascending !== false]); return this; }
  limit(value) { this.to = value - 1; return this; }
  range(from, to) { this.from = from; this.to = Math.min(to, from); return this; }
  single() { this.one = true; return this; }
  maybeSingle() { this.one = true; return this; }
  then(resolve, reject) {
    return Promise.resolve().then(async () => {
      if (offline) throw new TypeError("Failed to fetch");
      if (refreshBlocked) throw new TypeError("Failed to fetch");
      if (pageBlocked && this.table === "delivery_items" && this.from > 0) throw new TypeError("Failed to fetch a later page");
      if (this.table === "business_members" && this.filters.some(([key]) => key === "user_id")) document.documentElement.dataset.contextBusiness = this.filters.find(([key]) => key === "business_id")?.[1] || "latest";
      if (this.write) {
        businessWrites++; persistBusinesses();
        await new Promise((resolve) => setTimeout(resolve, 400));
        if (accessParams.get("create_failure") === "1" && !creationFailed) { creationFailed = true; throw new TypeError("Failed to fetch"); }
        if (this.table === "businesses") {
          if (this.write.owner_id !== USER) throw new Error("Invalid business owner");
          let business = businesses.find((row) => row.owner_id === USER);
          if (!business) { business = { id: "20000000-0000-0000-0000-000000000002", ...this.write }; businesses.push(business); }
          persistBusinesses(); return { data: business, error: null };
        }
        if (this.table === "business_members") {
          if (!businesses.some((row) => row.id === this.write.business_id && row.owner_id === USER) || this.write.user_id !== USER) throw new Error("Invalid membership owner");
          data.businessMembers = data.businessMembers.filter((row) => row.business_id !== this.write.business_id || row.user_id !== USER);
          const member = { ...this.write, created_at: new Date().toISOString() }; data.businessMembers.push(member);
          if (member.business_id === BUSINESS) { memberMode = member.role; localStorage.setItem("herbal_fixture_member_mode", memberMode); }
          persistBusinesses(); return { data: member, error: null };
        }
        throw new Error("Unsupported fixture write");
      }
      const ownMembership = (id) => data.businessMembers.find((row) => row.business_id === id && row.user_id === USER);
      const ownerTables = ["supplier_payments", "expenses", "stock_counts", "monthly_reviews", "business_invites", "audit_logs"];
      let rows = this.table === "businesses" ? businesses.filter((row) => row.owner_id === USER || ownMembership(row.id)) : (data[map[this.table] || this.table] || []).filter((row) => this.table === "business_members" ? row.user_id === USER || ownMembership(row.business_id)?.role === "owner" : ownMembership(row.business_id) && (!ownerTables.includes(this.table) || ownMembership(row.business_id)?.role === "owner"));
      rows = rows.filter((row) => this.filters.every(([key, value]) => row[key] === value));
      rows = [...rows].sort((a, b) => { for (const [key, asc] of this.orders) { const n = String(a[key] || "").localeCompare(String(b[key] || "")); if (n) return asc ? n : -n; } return 0; }).slice(this.from, this.to + 1);
      return { data: this.one ? rows[0] || null : structuredClone(rows), error: null };
    }).then(resolve, reject);
  }
}

async function rpc(name, args) {
  if (offline) throw new TypeError("Failed to fetch");
  const existing = requests[args.p_request_id];
  if (existing) return { data: existing, error: null };
  const item = args.p_document;
  if (name === "save_sale" && accessParams.get("reject_sale") === "1" && !rejectedAuditSale) {
    rejectedAuditSale = true;
    return { data: null, error: { code: "23514", message: "Stock would become negative on the transaction date." } };
  }
  if (item.id && data.businessMembers[0].role !== "owner") return { data: null, error: { code: "42501", message: "Only business owners can perform this action." } };
  const id = item.id || crypto.randomUUID();
  const base = { id, business_id: BUSINESS, owner_id: USER, created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
  let result = { id };
  if (name === "save_sale" || name === "save_delivery") {
    const sale = name === "save_sale";
    const headers = sale ? "salesReports" : "deliveryBatches";
    const lines = sale ? "salesItems" : "deliveryItems";
    const previous = data[headers].find((row) => row.id === item.id);
    const previousLines = data[lines].filter((row) => row[sale ? "report_id" : "batch_id"] === item.id);
    if (sale && item.items.some((line) => Number(line.quantity) > availableStock(normalizeData(data), item.pharmacy_id, line.product_id) + (previous?.pharmacy_id === item.pharmacy_id ? previousLines.filter((old) => old.product_id === line.product_id).reduce((sum, old) => sum + old.quantity_sold, 0) : 0))) return { data: null, error: { code: "23514", message: "Stock would become negative on the transaction date." } };
    const code = previous?.code || `${sale ? "S" : "DB"}${String(data[headers].length + 1).padStart(3, "0")}`;
    data[headers] = data[headers].filter((row) => row.id !== item.id);
    data[lines] = data[lines].filter((row) => row[sale ? "report_id" : "batch_id"] !== item.id);
    data[headers].push({ ...base, date: item.date, pharmacy_id: item.pharmacy_id, code, notes: item.notes });
    for (const line of item.items) {
      const product = previousLines.find((row) => row.product_id === line.product_id) || data.products.find((row) => row.id === line.product_id);
      data[lines].push({ ...base, id: crypto.randomUUID(), product_id: line.product_id, [sale ? "report_id" : "batch_id"]: id, [sale ? "quantity_sold" : "quantity_sent"]: Number(line.quantity), purchase_price: product.purchase_price, ...(sale ? { selling_price: product.selling_price } : { lot_number: line.lot_number || null, expires_on: line.expires_on || null }) });
    }
    result.code = code;
  } else if (name === "save_money_record" && args.p_kind === "payment") {
    result.code = data.payments.find((row) => row.id === item.id)?.code || `PAY${String(data.payments.length + 1).padStart(3, "0")}`;
    data.payments = data.payments.filter((row) => row.id !== item.id);
    data.payments.push({ ...base, date: item.date, pharmacy_id: item.pharmacy_id, amount_paid: Number(item.amount), code: result.code, notes: item.notes });
  } else if (name === "save_business_check") {
    const kind = args.p_kind;
    const key = kind === "stock_count" ? "stockCounts" : kind === "monthly_review" ? "monthlyReviews" : "pharmacyFollowups";
    const record = { ...base, ...item, ...(kind === "monthly_review" ? { month: `${item.month}-01` } : {}) };
    if (kind !== "stock_count") data[key] = data[key].filter((row) => kind === "monthly_review" ? row.month !== record.month : row.pharmacy_id !== item.pharmacy_id);
    data[key].push(record);
  } else return { data: null, error: { message: "Operasi ini tidak termasuk skenario pratinjau." } };
  requests[args.p_request_id] = result; persist();
  if (simulateRefreshFailure && item.id) refreshBlocked = true;
  return { data: result, error: null };
}

export const hasSupabaseConfig = true;
// Exercise real browser history in headless scenarios without a physical Back key.
window.addEventListener("keydown", (event) => { if (event.altKey && event.key === "ArrowLeft") { event.preventDefault(); history.back(); } }, true);
window.addEventListener("keydown", (event) => {
  if (event.ctrlKey && event.altKey && event.code === "KeyR") {
    event.preventDefault();
    location.reload();
  }
}, true);
const authParams = new URL(location.href).searchParams;
const authListeners = new Set(), authCalls = { signin: 0, signup: 0, resend: 0, signout: 0 };
const savedAuth = localStorage.getItem("herbal_fixture_auth");
let authSession = savedAuth !== null ? JSON.parse(savedAuth) : authParams.get("auth") === "login" ? null : { user: { id: USER, email: "contoh@example.test" } };
function authEvent(name) {
  localStorage.setItem("herbal_fixture_auth", JSON.stringify(authSession));
  for (const callback of authListeners) callback(name, authSession);
}
function updateAuthCounts() { const bar = document.querySelector(".fixture-controls"); if (bar) for (const [name, count] of Object.entries(authCalls)) bar.dataset[name + "Calls"] = String(count); }
async function authRequest(name) {
  authCalls[name]++; updateAuthCounts();
  await new Promise((resolve) => setTimeout(resolve, 650));
  if (authParams.get("auth_failure") === "network" && name === "signin" && authCalls[name] === 1) throw new TypeError("Failed to fetch");
  if (authParams.get("auth_failure") === "credentials" && name === "signin" && authCalls[name] === 1) return { error: { code: "invalid_credentials", message: "Invalid login credentials" } };
  if (authParams.get("logout_failure") === "1" && name === "signout" && authCalls[name] === 1) return { error: { message: "Failed to fetch" } };
  return { error: null };
}
export const supabase = { from: (table) => new Query(table), rpc, auth: {
  getSession: async () => { throw new Error("Competing initial session lookup must not run"); },
  onAuthStateChange(callback) { authListeners.add(callback); queueMicrotask(() => { if (authListeners.has(callback)) callback("INITIAL_SESSION", authSession); }); return { data: { subscription: { unsubscribe() { authListeners.delete(callback); } } } }; },
  async signInWithPassword({ email }) { const result = await authRequest("signin"); if (!result.error) { authSession = { user: { id: USER, email } }; authEvent("SIGNED_IN"); } return result; },
  signUp: () => authRequest("signup"), resend: () => authRequest("resend"),
  async signOut(args) { if (args.scope !== "local") throw new Error("Logout scope must be local"); const result = await authRequest("signout"); if (!result.error) { authSession = null; authEvent("SIGNED_OUT"); } return result; },
} };
window.addEventListener("keydown", (event) => { if (event.key === "F9" && authSession) authEvent("TOKEN_REFRESHED"); });
window.addEventListener("keydown", (event) => { if (event.key === "F10") { event.preventDefault(); memberMode = "none"; applyMembership(); persist(); window.dispatchEvent(new Event("focus")); } });
window.addEventListener("keydown", (event) => {
  if (event.key === "F4") { event.preventDefault(); memberMode = "salesperson"; applyMembership(); persist(); window.dispatchEvent(new Event("focus")); }
  if (event.key === "F8") { event.preventDefault(); addOtherBusiness(); }
});
window.addEventListener("DOMContentLoaded", () => {
  const bar = document.createElement("div");
  bar.className = "fixture-controls"; bar.dataset.saleCount = String(data.salesReports.length); bar.dataset.paymentCount = String(data.payments.length);
  bar.dataset.businessWrites = "0";
  const style = document.createElement("style"); style.textContent = "body:has(dialog[open]) .fixture-controls{display:none}"; document.head.append(style);
  bar.style.cssText = accessParams.get("controls") === "1"
    ? "position:fixed;right:12px;bottom:80px;z-index:200;padding:4px;background:#fff;color:#173d30;border:1px solid #bbb;font:12px sans-serif;max-width:230px;max-height:48px;overflow:auto"
    : "display:none";
  const label = document.createElement("strong"); label.textContent = "DATA CONTOH · "; bar.append(label);
  const button = document.createElement("button");
  function update() { button.textContent = offline ? "Kembali online" : "Simulasikan offline"; }
  button.onclick = () => { offline = !offline; localStorage.setItem("herbal_fixture_offline", String(offline)); update(); window.dispatchEvent(new Event(offline ? "offline" : "online")); };
  update(); bar.append(button); document.body.append(bar); updateAuthCounts();
  const addBusiness = document.createElement("button"); addBusiness.textContent = "Tambah usaha lain"; addBusiness.onclick = addOtherBusiness; bar.append(addBusiness);
  for (const [label, mode] of [["Cabut akses", "none"], ["Akses staf", "salesperson"], ["Akses pemilik", "owner"]]) {
    const control = document.createElement("button"); control.textContent = label;
    control.onclick = () => { memberMode = mode; applyMembership(); persist(); window.dispatchEvent(new Event("focus")); }; bar.append(control);
  }
  if (simulateRefreshFailure || simulatePageFailure) {
    const recover = document.createElement("button"); recover.textContent = "Pulihkan pembaruan";
    recover.onclick = () => { refreshBlocked = false; pageBlocked = false; window.dispatchEvent(new Event("focus")); }; bar.append(recover);
  }
});
