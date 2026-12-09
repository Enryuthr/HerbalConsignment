import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { createOutbox, isConnectionFailure } from "../src/outbox.js";
import { editFormattedNumber } from "../src/numberInput.js";
import { shelfCountSold } from "../src/dailyWorkflow.js";
import { reviewSourceHash, pharmacyStatement } from "../src/operations.js";
import { offlineDataForRole } from "../src/offlineSnapshot.js";
import { normalizeWhatsAppPhone, formatOwnerSummaryMessage } from "../src/whatsapp.js";
import { dashboardComparisonAndInsights } from "../src/analytics.js";
import { createAppNavigation } from "../src/navigation.js";
import {
  emptyData,
  dashboardOverview,
  deliveries,
  sales,
  remainingStockLots,
  monthlyStockReportRows,
  inventoryMovementRows,
  financeCashbookRows,
  validateInventoryReturn,
  dashboardInsight,
} from "../src/reports.js";

const mainSource = readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8");
const dataSource = readFileSync(new URL("../src/data.js", import.meta.url), "utf8");
const businessToolsSource = readFileSync(new URL("../src/BusinessTools.jsx", import.meta.url), "utf8");
const quickSearchSource = readFileSync(new URL("../src/QuickSearch.jsx", import.meta.url), "utf8");
const swSource = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
const viteSource = readFileSync(new URL("../vite.config.js", import.meta.url), "utf8");
const cssSource = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
const backupSource = readFileSync(new URL("../scripts/backup-db.mjs", import.meta.url), "utf8");
const migrationSource = readFileSync(new URL("../supabase/migrations/20261209120000_fix_security_and_integrity_bugs.sql", import.meta.url), "utf8");

// --- C1: No undefined setRestockApplied calls in InventoryReturnForm or PaymentForm ---
{
  const returnForm = mainSource.slice(mainSource.indexOf("function InventoryReturnForm("), mainSource.indexOf("function Payments("));
  const paymentForm = mainSource.slice(mainSource.indexOf("function PaymentForm("), mainSource.indexOf("function SupplierPayments("));
  assert.doesNotMatch(returnForm, /setRestockApplied/, "InventoryReturnForm must not reference DeliveryForm's setRestockApplied");
  assert.doesNotMatch(paymentForm, /setRestockApplied/, "PaymentForm must not reference DeliveryForm's setRestockApplied");
}

// --- C2: Write confirmation banner is not wiped when data.pharmacies refreshes ---
{
  assert.match(mainSource, /useEffect\(\(\) => \{\s*setWriteNotice\(null\);\s*\}, \[writeScope\]\);/, "setWriteNotice(null) must only reset when writeScope changes");
  const prefIdx = mainSource.indexOf("herbal_last_pharmacy:${writeScope}");
  const prefStart = mainSource.lastIndexOf("useEffect(", prefIdx);
  const prefEnd = mainSource.indexOf("}, [writeScope, dataReady, data.pharmacies]);", prefIdx);
  const prefEffect = mainSource.slice(prefStart, prefEnd);
  assert.ok(prefStart > 0 && prefEnd > prefStart, "Pharmacy preference sync effect must exist");
  assert.doesNotMatch(prefEffect, /setWriteNotice\(null\)/, "Pharmacy preference effect must not wipe save confirmations after refresh");
}

// --- C3 & M12: Transient HTTP/Safari/Abort failures classify as connection failures; status preserved + requestId fallback ---
{
  assert.equal(isConnectionFailure({ status: 0, message: "Gateway failure" }), true);
  assert.equal(isConnectionFailure({ status: 408, message: "Request Timeout" }), true);
  assert.equal(isConnectionFailure({ status: 502, message: "Bad Gateway" }), true);
  assert.equal(isConnectionFailure({ status: 503, message: "Service Unavailable" }), true);
  assert.equal(isConnectionFailure({ status: 504, message: "Gateway Timeout" }), true);
  assert.equal(isConnectionFailure(new Error("Load failed")), true);
  assert.equal(isConnectionFailure(Object.assign(new Error("The operation was aborted"), { name: "AbortError" })), true);
  assert.equal(isConnectionFailure({ status: 400, code: "23514", message: "Stock negative" }), false);
  assert.equal(isConnectionFailure({ status: 503, code: "42501", message: "RLS denied" }), false);
  assert.match(dataSource, /const \{ data, error, status \} = await supabase\.rpc/, "src/data.js must preserve HTTP status from supabase.rpc");
  assert.match(dataSource, /const newRequestId = \(\) =>/, "src/data.js must provide a fallback UUID generator when crypto.randomUUID is unavailable");
}

// --- H7: Per-pharmacy FIFO ordering in outbox.submit() ---
{
  const vals = new Map();
  const storage = { getItem: (k) => vals.get(k) ?? null, setItem: (k, v) => vals.set(k, v) };
  let online = false;
  const sent = [];
  const box = createOutbox({
    storage: () => storage,
    isOnline: () => online,
    isActive: () => true,
    send: async (_name, args) => {
      sent.push(args.p_request_id);
      return { id: args.p_request_id };
    },
  });
  const doc = (id, pharmacyId) => ({ p_request_id: id, p_document: { business_id: "b1", date: "2026-12-09", pharmacy_id: pharmacyId, items: [{ product_id: "p1", quantity: 2 }] } });
  // Queue delivery for ph-a while offline
  const first = await box.submit("u1:b1", "save_delivery", doc("del-a", "ph-a"));
  assert.equal(first.queued, true);
  // Reconnect; before flush runs, submit a sale for ph-a and a sale for unrelated ph-b
  online = true;
  const second = await box.submit("u1:b1", "save_sale", doc("sale-a", "ph-a"));
  assert.equal(second.queued, true, "Online submit for a pharmacy with earlier queued work must enqueue behind it to preserve FIFO");
  assert.deepEqual(sent, [], "Queued delivery for ph-a must not be jumped by a later sale");
  const third = await box.submit("u1:b1", "save_sale", doc("sale-b", "ph-b"));
  assert.equal(third.id, "sale-b", "Unrelated pharmacy without earlier queued entries may still submit directly online");
  assert.equal(await box.flush("u1:b1"), 2);
  assert.deepEqual(sent, ["sale-b", "del-a", "sale-a"], "FIFO flush sends del-a before sale-a");
}

// --- H8: Pasting unformatted digits into formatted numeric field must not divide by 10 ---
{
  const pasted = editFormattedNumber("1000000", 7, "1000000", "insertFromPaste");
  assert.deepEqual(pasted, { digits: "1000000", formatted: "1.000.000", caret: 9 }, "Pasting '1000000' over '1.000.000' must preserve all 7 digits");
  const backspaced = editFormattedNumber("50000", 2, "50000", "deleteContentBackward");
  assert.deepEqual(backspaced, { digits: "5000", formatted: "5.000", caret: 1 }, "Backspacing separator '.' must still delete preceding digit");
}

// --- H9: Strict whole-number parsing in shelfCountSold ---
{
  for (const invalid of ["abc", "-", "-5", "2.5", "10..2", "1.2", "NaN", "1e2"]) {
    const res = shelfCountSold(10, invalid);
    assert.equal(res.valid, false, `shelfCountSold must reject invalid string "${invalid}"`);
    assert.equal(res.sold, "");
  }
  assert.deepEqual(shelfCountSold(10, "0"), { valid: true, sold: 10, overflow: false });
  assert.deepEqual(shelfCountSold(1500, "1.200"), { valid: true, sold: 300, overflow: false });
  assert.deepEqual(shelfCountSold(10, "12"), { valid: false, sold: 0, overflow: true });
}

// --- M9: reviewSourceHash ignores unrelated catalog products added after the period ---
{
  const baseData = {
    ...emptyData(),
    products: [{ id: "p1", name: "Jahe", purchase_price: 10000, selling_price: 20000 }],
    pharmacies: [{ id: "ph1", name: "Apotek A" }],
    deliveryBatches: [{ id: "d1", code: "DB001", date: "2026-10-05", pharmacy_id: "ph1" }],
    deliveryItems: [{ id: "di1", batch_id: "d1", product_id: "p1", quantity_sent: 10, purchase_price: 10000 }],
  };
  const hashBefore = await reviewSourceHash(baseData, "2026-10");
  const withNewProduct = {
    ...baseData,
    products: [...baseData.products, { id: "p2", name: "Kunyit Baru", purchase_price: 15000, selling_price: 25000 }],
  };
  const hashAfter = await reviewSourceHash(withNewProduct, "2026-10");
  assert.equal(hashBefore, hashAfter, "Adding an unused catalog product later must not invalidate historical monthly reviews");
}

// --- L7: Same-day pharmacyStatement sorts debits before credits ---
{
  const stmtData = {
    ...emptyData(),
    products: [{ id: "p1", name: "Jahe", purchase_price: 10000, selling_price: 50000 }],
    pharmacies: [{ id: "ph1", name: "Apotek A" }],
    salesReports: [{ id: "s1", code: "S001", date: "2026-12-05", pharmacy_id: "ph1" }],
    salesItems: [{ id: "si1", report_id: "s1", product_id: "p1", quantity_sold: 2, purchase_price: 10000, selling_price: 50000 }],
    payments: [{ id: "pay1", code: "PAY001", date: "2026-12-05", pharmacy_id: "ph1", amount_paid: 100000 }],
  };
  const stmt = pharmacyStatement(stmtData, "ph1", "2026-12-09");
  assert.equal(stmt.rows.length, 2);
  assert.equal(stmt.rows[0].debit, 100000, "Same-day sale debit must come before payment credit");
  assert.equal(stmt.rows[0].balance, 100000, "Running balance must never show a phantom negative dip on same-day full payment");
  assert.equal(stmt.rows[1].credit, 100000);
  assert.equal(stmt.rows[1].balance, 0);
}

// --- M11: offlineDataForRole redacts purchase_price & supplier_name for salesperson ---
{
  const raw = {
    ...emptyData(),
    products: [{ id: "p1", name: "Jahe", supplier_name: "PT Rahasia", purchase_price: 12000, selling_price: 25000 }],
    deliveryItems: [{ id: "di1", batch_id: "d1", product_id: "p1", quantity_sent: 5, purchase_price: 12000 }],
    salesItems: [{ id: "si1", report_id: "s1", product_id: "p1", quantity_sold: 2, purchase_price: 12000, selling_price: 25000 }],
    inventoryReturns: [{ id: "r1", pharmacy_id: "ph1", product_id: "p1", quantity_returned: 1, purchase_price: 12000 }],
  };
  const staffView = offlineDataForRole(raw, "salesperson", "u-staff");
  assert.equal("purchase_price" in staffView.products[0], false);
  assert.equal("supplier_name" in staffView.products[0], false);
  assert.equal(staffView.products[0].selling_price, 25000);
  assert.equal("purchase_price" in staffView.deliveryItems[0], false);
  assert.equal("purchase_price" in staffView.salesItems[0], false);
  assert.equal(staffView.salesItems[0].selling_price, 25000);
  assert.equal("purchase_price" in staffView.inventoryReturns[0], false);
}

// --- L8 & M10: WhatsApp phone 00-prefix / post-norm length & MTD summary alignment ---
{
  assert.equal(normalizeWhatsAppPhone("0062 812-3456-7890"), "6281234567890");
  assert.equal(normalizeWhatsAppPhone("62012345"), "", "62012345 normalizes to 7 digits ('6212345') and must be rejected as too short");
  const mtdData = {
    ...emptyData(),
    products: [{ id: "p1", name: "Jahe", purchase_price: 10000, selling_price: 20000 }],
    pharmacies: [{ id: "ph1", name: "Apotek A" }],
    deliveryBatches: [{ id: "d1", code: "DB001", date: "2026-11-01", pharmacy_id: "ph1" }],
    deliveryItems: [{ id: "di1", batch_id: "d1", product_id: "p1", quantity_sent: 50, purchase_price: 10000 }],
    salesReports: [
      { id: "s1", code: "S001", date: "2026-12-05", pharmacy_id: "ph1" },
      { id: "s2", code: "S002", date: "2026-12-20", pharmacy_id: "ph1" }, // post-dated beyond asOf=2026-12-09
    ],
    salesItems: [
      { id: "si1", report_id: "s1", product_id: "p1", quantity_sold: 5, purchase_price: 10000, selling_price: 20000 },
      { id: "si2", report_id: "s2", product_id: "p1", quantity_sold: 10, purchase_price: 10000, selling_price: 20000 },
    ],
  };
  const overview = dashboardOverview(mtdData, { month: "2026-12" }, "2026-12-09");
  const comp = dashboardComparisonAndInsights(mtdData, overview, { asOf: "2026-12-09" });
  assert.equal(comp.currPeriod.omzet, 100000, "MTD currPeriod must only count through 2026-12-09");
  const msg = formatOwnerSummaryMessage(overview, comp, "FIFA Herbal");
  const headlineBlock = msg.split("\n\nProduk terlaris:")[0];
  assert.match(headlineBlock, /Penjualan: \*Rp\s*100\.000\*/, "Ongoing month WA recap must display MTD sales matching s.d. cutoff");
  assert.match(headlineBlock, /Sisa tagihan: \*Rp\s*100\.000\*/, "Ongoing month WA recap must display as-of outstanding matching s.d. cutoff");
  assert.match(headlineBlock, /Sisa stok: 45 unit/, "Ongoing month WA recap must display cumulative as-of stock (not range delta)");
  assert.doesNotMatch(headlineBlock, /Rp\s*300\.000/, "Ongoing month WA recap headline must not leak post-dated full-month totals");
}

// --- M13, L4, L5, L6: reports.js void safety, pharmacy filter on trend, null refs, FEFO same-day tiebreak, future-balance return check ---
{
  const rawWithVoid = {
    ...emptyData(),
    products: [{ id: "p1", name: "Jahe", purchase_price: 10000, selling_price: 20000 }],
    pharmacies: [{ id: "ph1", name: "Apotek A" }, { id: "ph2", name: "Apotek B" }],
    deliveryBatches: [
      { id: "d1", code: "DB001", date: "2026-10-01", pharmacy_id: "ph1" },
      { id: "d2", code: "DB002", date: "2026-10-01", pharmacy_id: "ph1" },
      { id: "d3", code: "DB003", date: "2026-10-02", pharmacy_id: "ph1", voided_at: "2026-10-03T00:00:00Z" },
      { id: "d4", code: "DB004", date: "2026-10-01", pharmacy_id: "ph2" },
    ],
    deliveryItems: [
      { id: "di1", batch_id: "d1", product_id: "p1", quantity_sent: 5, purchase_price: 10000, expires_on: "2027-06-01", lot_number: "LATE" },
      { id: "di2", batch_id: "d2", product_id: "p1", quantity_sent: 5, purchase_price: 10000, expires_on: "2027-01-01", lot_number: "EARLY" },
      { id: "di3", batch_id: "d3", product_id: "p1", quantity_sent: 99, purchase_price: 10000 },
      { id: "di4", batch_id: "d4", product_id: "p1", quantity_sent: 10, purchase_price: 10000 },
    ],
    salesReports: [
      { id: "s1", code: null, date: "2026-10-05", pharmacy_id: "ph1" },
      { id: "s2", code: "S002", date: "2026-10-05", pharmacy_id: "ph1", voided_at: "2026-10-06T00:00:00Z" },
      { id: "s3", code: "S003", date: "2026-10-06", pharmacy_id: "ph2" },
    ],
    salesItems: [
      { id: "si1", report_id: "s1", product_id: "p1", quantity_sold: 5, purchase_price: 10000, selling_price: 20000 },
      { id: "si2", report_id: "s2", product_id: "p1", quantity_sold: 99, purchase_price: 10000, selling_price: 20000 },
      { id: "si3", report_id: "s3", product_id: "p1", quantity_sold: 3, purchase_price: 10000, selling_price: 20000 },
    ],
    payments: [{ id: "pay1", code: null, date: "2026-10-05", pharmacy_id: "ph1", amount_paid: 50000 }],
  };
  assert.equal(deliveries(rawWithVoid).length, 3, "deliveries() must exclude voided batches even on raw data");
  assert.equal(sales(rawWithVoid).length, 2, "sales() must exclude voided reports even on raw data");
  const lots = remainingStockLots(rawWithVoid, { endDate: "2026-10-31" }).filter((lot) => lot.pharmacy_id === "ph1");
  assert.equal(lots.length, 1);
  assert.equal(lots[0].lot_number, "LATE", "Same-day deliveries must consume earlier-expiring FEFO lot first");
  const monthlyRows = monthlyStockReportRows(rawWithVoid, "2026-10").filter((row) => row.pharmacy_id === "ph1");
  assert.equal(monthlyRows[0].remaining, 5, "monthlyStockReportRows must ignore voided deliveries/sales");
  const insight = dashboardInsight(rawWithVoid, { month: "2026-10" }, "bestPharmacy");
  assert.equal(insight.reduce((acc, row) => acc + row.value, 0), 160000, "dashboardInsight must ignore voided sales on raw data");
  const ph1Trend = dashboardInsight(rawWithVoid, { month: "2026-10", pharmacyId: "ph1" }, "monthlyOmzet");
  assert.equal(ph1Trend.at(-1).value, 100000, "monthlyOmzetTrend must honor filters.pharmacyId");
  assert.doesNotThrow(() => inventoryMovementRows(rawWithVoid, { month: "2026-10" }), "inventoryMovementRows must tolerate null ref/code");
  assert.doesNotThrow(() => financeCashbookRows(rawWithVoid, { month: "2026-10" }), "financeCashbookRows must tolerate null ref/code");
  // Backdated return validation: on 2026-10-02 stock is 10, but on 2026-10-05 5 units were sold leaving min future balance 5. Returning 6 on 2026-10-02 must fail!
  assert.throws(
    () => validateInventoryReturn(rawWithVoid, { pharmacy_id: "ph1", product_id: "p1", date: "2026-10-02", quantity_returned: 6, reason: "damaged" }),
    /Hanya 5 unit/,
    "validateInventoryReturn must reject backdated returns that cause negative future stock"
  );
  assert.doesNotThrow(() => validateInventoryReturn(rawWithVoid, { pharmacy_id: "ph1", product_id: "p1", date: "2026-10-02", quantity_returned: 5, reason: "damaged" }));
}

// --- M6: Navigation openDialog pushes "dialog" from non-Start tabs so Back stays on tab ---
{
  const entries = [{ state: null, hash: "#page=Dashboard" }];
  let idx = 0;
  const fakeBrowser = {
    location: { pathname: "/", search: "", get hash() { return entries[idx].hash; } },
    history: {
      get length() { return entries.length; },
      get state() { return entries[idx].state; },
      pushState(state, _t, url) { entries.splice(idx + 1); entries.push({ state, hash: url.slice(url.indexOf("#")) }); idx = entries.length - 1; },
      replaceState(state, _t, url) { entries[idx] = { state, hash: url.slice(url.indexOf("#")) }; },
      back() { if (idx > 0) idx -= 1; },
    },
  };
  const nav = createAppNavigation(fakeBrowser);
  assert.equal(fakeBrowser.history.length, 2);
  nav.openDialog();
  nav.openDialog();
  assert.equal(fakeBrowser.history.length, 3, "openDialog on Dashboard pushes one dialog entry idempotently");
  assert.equal(fakeBrowser.history.state.herbalNavigation, "dialog");
  fakeBrowser.history.back();
  assert.equal(nav.read().get("page"), "Dashboard", "Back from dialog on Dashboard must stay on Dashboard");
  assert.equal(fakeBrowser.history.state.herbalNavigation, "page");
  // Transitioning from dialog to pharmacy replaces dialog with pharmacy (no extra stack frame)
  nav.openDialog();
  nav.go(new URLSearchParams({ page: "Dashboard", pharmacy: "ph1" }));
  assert.equal(fakeBrowser.history.length, 3);
  assert.equal(fakeBrowser.history.state.herbalNavigation, "pharmacy");
  fakeBrowser.history.back();
  assert.equal(nav.read().get("page"), "Dashboard");
  assert.equal(nav.read().get("pharmacy"), null);
}

// --- H17: missing*Schema does not misclassify RLS/network errors as missing schema ---
{
  const schemaHelpers = mainSource.slice(mainSource.indexOf("function isMissingSchemaError("), mainSource.indexOf("createRoot("));
  const { missingTeamSchema, missingInviteSchema, missingAuditSchema } = runInNewContext(
    `${schemaHelpers}\n({ missingTeamSchema, missingInviteSchema, missingAuditSchema });`
  );
  assert.equal(missingTeamSchema({ code: "42501", message: 'new row violates row-level security policy for table "business_members"' }), false);
  assert.equal(missingTeamSchema({ code: "57014", message: "canceling statement due to timeout on businesses" }), false);
  assert.equal(missingTeamSchema({ code: "42P01", message: 'relation "public.businesses" does not exist' }), true);
  assert.equal(missingInviteSchema({ code: "PGRST205", message: "Could not find the table 'public.business_invites' in the schema cache" }), true);
  assert.equal(missingAuditSchema({ code: "42501", message: "permission denied for table audit_logs" }), false);
}

// --- Structural & UI guards for C5, H1-H6, H15, H16, M1-M8, M14, M16, L1-L3, L9 ---
const bgInviteIdx = mainSource.indexOf("backgroundInviteChecked.current === user.id");
const bgInviteEffect = mainSource.slice(mainSource.lastIndexOf("useEffect(", bgInviteIdx), mainSource.indexOf("}, [user.id, business?.id", bgInviteIdx));
assert.match(bgInviteEffect, /acceptBusinessInvites\(user,\s*business\.id\)/, "C5: Background invite check must scope strictly to active business.id");
assert.doesNotMatch(bgInviteEffect, /contextRef\.current\s*=\s*null/, "C5: Background invite check must never clear contextRef to switch workspaces");
assert.match(mainSource, /contextRef\.current\s*=\s*\{\s*accessDenied:\s*true\s*\};/, "M14: Revoked access must clear old business id from contextRef");
assert.match(mainSource, /dismissOnBack>\{formOpen \? form : null\}<\/Dialog>/, "H1/M1/M2: CrudPage must conditionally mount form inside Dialog and dismiss on Back");
assert.match(mainSource, /!edit && !repair && restockApplied/, "L1: DeliveryForm must hide restockApplied banner in edit/repair mode");
assert.match(mainSource, /choosePharmacy\(pharmacy_id,\s*\{\s*product_id:\s*""\s*\}\)/, "H3: InventoryReturnForm must pass product_id reset into choosePharmacy");
assert.match(mainSource, /hasLegacySoldDraft/, "H4: SaleForm must preserve pre-pharmacy/legacy direct sold drafts");
assert.match(mainSource, /quantity_sold:\s*Number\(line\.quantity_sold\) > 0 \? line\.quantity_sold : ""/, "H5: switchMode('sold') must not fabricate quantity 1 for zero-sold items");
assert.match(mainSource, /\{canDelete && <div><dt>Dicatat oleh<\/dt>/, "M4: Sales details must hide Dicatat oleh for staff");
assert.match(mainSource, /business\?\.owner_id && row\.user_id === business\.owner_id/, "H15: Team table must protect primary owner from delete button");
assert.match(mainSource, /if \(total !== null && rows\.length >= total && data\.length < pageSize\) return rows;/, "H16: select() must not stop early at exact pageSize boundary");
assert.match(mainSource, /preserveOrder = false/, "M8: Lookup must support preserveOrder");
assert.match(mainSource, /options=\{pharmacies\} placeholder="Cari nama atau kode apotek" wrapSelected preserveOrder required/, "M8: PaymentForm must preserve highest-balance pharmacy order");
assert.match(mainSource, /pending\.balancePendingCount > 0/, "L3: PaymentForm must key +antrean badge off balancePendingCount");
assert.match(mainSource, /\.select\("user_id"\)/, "M16: Direct PostgREST team mutations must verify affected rows");
assert.match(businessToolsSource, /<FollowupForm key=\{repair \? `repair:\$\{repair\.form\.request_id\}` : selected\}/, "H2: FollowupForm key must not include followup.updated_at");
assert.match(quickSearchSource, /query\.trim\(\) !== deferredQuery\.trim\(\)/, "M5: QuickSearch Enter must resolve synchronous matches when query is ahead of deferredQuery");
assert.match(quickSearchSource, /function closeDialogBeforeAction\(\)/, "M5: QuickSearch must close and restore trigger focus before launching target dialog");
assert.match(viteSource, /\\\.\(\?:js\|css\|woff2\)\$/, "H6: vite.config.js must include .woff2 fonts in sw-assets.json");
assert.match(swSource, /await cache\.put\("\/", response\.clone\(\)\)/, "H6: Service worker must refresh cached '/' on online navigation");
assert.match(swSource, /\.slice\(0,\s*-1\)/, "H6: Service worker activate must retain 1 prior shell cache for open tabs' lazy chunks");
assert.match(cssSource, /\.daily-actions > button:hover:not\(:disabled\)\s*\{\s*background:\s*transparent;/, "M3: Touch hover on daily-actions must not inherit dark primary-dark fill");
assert.match(cssSource, /html:has\(body\.printing-statement\)\s*\{\s*background:\s*white;\s*color-scheme:\s*light;\s*\}/, "M7: Dark-mode statement print must force light page background");
assert.match(cssSource, /body\.printing-statement \.list-pagination/, "M7: Statement print must hide pagination controls");
assert.match(cssSource, /@media \(max-width: 1100px\)[\s\S]*?\.report-totals\s*\{\s*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\);/, "L2: .report-totals must switch to 2 columns at <=1100px");
assert.match(backupSource, /reader\.on\("close"/, "L9: backup-db.mjs must reject waiting promises if psql stream closes early");

// --- DB Migration static checks (C4, H10-H15, M15, L10) ---
assert.match(migrationSource, /drop trigger if exists inventory_returns_validate_stock on public\.inventory_returns;/i, "C4: Migration must drop obsolete inventory_returns trigger");
assert.match(migrationSource, /drop constraint if exists products_owner_id_code_key/i, "H12: Migration must drop legacy per-owner code constraints");
assert.match(migrationSource, /create unique index if not exists business_invites_business_lower_email_key/i, "H11: Migration must enforce case-insensitive invite uniqueness");
assert.match(migrationSource, /create or replace function public\.accept_business_invite\(p_invite_id uuid\)/i, "C5/H11: Migration must define atomic accept_business_invite RPC");
assert.match(migrationSource, /create or replace function private\.guard_business_owner_membership\(\)/i, "H15: Migration must guard primary/sole owner membership");
assert.match(migrationSource, /Voided documents cannot be edited\./, "H13: Migration must block edits on voided documents");
assert.match(migrationSource, /coalesce\(\(prior ->> 'owner_id'\)::uuid,\s*actor\)/, "H13: Migration must preserve original item owner_id on edit");
assert.match(migrationSource, /prior \|\| jsonb_build_object\('items',\s*v_prior_items\)/, "M16: Migration must log pre-edit line items in audit_logs");
assert.match(migrationSource, /private\.find_existing_request\(/, "H14: void_document & delete_master_record must check idempotency before lookup");
assert.match(migrationSource, /from public\.monthly_reviews row[\s\S]*?for update;/i, "M15: save_business_check must lock monthly_reviews FOR UPDATE");
assert.match(migrationSource, /from public\.pharmacy_followups row[\s\S]*?for update;/i, "M15: save_business_check must lock pharmacy_followups FOR UPDATE");
assert.match(migrationSource, /references auth\.users\(id\) on delete restrict/i, "L10: Migration must switch ledger/audit user FKs to ON DELETE RESTRICT");
assert.match(migrationSource, /alter table private\.operation_requests enable row level security;/i, "Defense-in-depth: Migration must enable RLS on private.operation_requests");
assert.match(migrationSource, /alter table private\.code_counters enable row level security;/i, "Defense-in-depth: Migration must enable RLS on private.code_counters");

console.log("All v2026-12-09.3 bug-fix regression tests passed");
