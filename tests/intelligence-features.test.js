import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { transformSync } from "esbuild";
import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Combobox } from "@base-ui/react/combobox";
import { Autocomplete } from "@base-ui/react/autocomplete";
import * as icons from "lucide-react";
import { displayName, formatDisplayDate, shiftMonth, dashboardMonthLabel } from "../src/locale.js";
import * as reports from "../src/reports.js";
import * as labels from "../src/metricLabels.js";
import * as dailyWorkflow from "../src/dailyWorkflow.js";
import * as whatsapp from "../src/whatsapp.js";
import * as analytics from "../src/analytics.js";
import { resolveTabRoute } from "../src/navigation.js";
import { serializeCsv } from "../src/csv.js";
const { dashboardOverview, emptyData } = reports;
const {
  RESTOCK_TARGET_OPTIONS,
  dashboardComparisonAndInsights,
  formatDaysLeft,
  formatMonthlyRate,
  globalSearch,
  inventoryVelocityRows,
  pharmacyHealthScores,
  pharmacyVelocityAndRestock,
  supplierReorderSummary,
} = analytics;
const { formatOwnerSummaryMessage } = whatsapp;

function sampleBusinessData() {
  return {
    ...emptyData(),
    products: [
      { id: "p1", code: "P001", name: "Minyak Herbal Jahe", supplier_name: "CV Alam Nusantara", purchase_price: 20000, selling_price: 35000, notes: "Botol 60ml" },
      { id: "p2", code: "P002", name: "Kapsul Temulawak", supplier_name: "CV Alam Nusantara", purchase_price: 30000, selling_price: 50000, notes: "" },
      { id: "p3", code: "P003", name: "Madu Hutan Murni", supplier_name: "", purchase_price: 50000, selling_price: 80000, notes: "" },
    ],
    pharmacies: [
      { id: "ph1", code: "A001", name: "Apotek Sehat Sentosa", contact_person: "Ibu Rina", phone_number: "081234567890", address: "Jl. Merdeka 10" },
      { id: "ph2", code: "A002", name: "Apotek Maju Jaya", contact_person: "Pak Budi", phone_number: "081398765432", address: "Jl. Sudirman 22" },
      { id: "ph3", code: "A003", name: "Apotek Lama Macet", contact_person: "Ibu Sari", phone_number: "085611223344", address: "Jl. Diponegoro 5" },
      { id: "ph4", code: "A004", name: "Apotek Baru Daftar", contact_person: "Pak Eko", phone_number: "", address: "" },
    ],
    deliveryBatches: [
      { id: "db1", code: "DB001", date: "2026-08-01", pharmacy_id: "ph1", notes: "Stok awal" },
      { id: "db2", code: "DB002", date: "2026-10-01", pharmacy_id: "ph2", notes: "Kirim rutin" },
      { id: "db3", code: "DB003", date: "2026-08-05", pharmacy_id: "ph3", notes: "Stok lama" },
      { id: "db4", code: "DB004", date: "2026-11-28", pharmacy_id: "ph1", notes: "Produk baru di apotek" },
    ],
    deliveryItems: [
      { id: "di1", batch_id: "db1", product_id: "p1", quantity_sent: 32, purchase_price: 20000, lot_number: "LOT-A1", expires_on: "2027-01-20" },
      { id: "di2", batch_id: "db1", product_id: "p2", quantity_sent: 20, purchase_price: 30000, lot_number: "LOT-B1", expires_on: "2027-08-01" },
      { id: "di3", batch_id: "db2", product_id: "p1", quantity_sent: 20, purchase_price: 20000, lot_number: "LOT-A2", expires_on: "2027-06-01" },
      { id: "di4", batch_id: "db3", product_id: "p3", quantity_sent: 12, purchase_price: 50000, lot_number: "LOT-C1", expires_on: "2026-12-25" },
      { id: "di5", batch_id: "db4", product_id: "p3", quantity_sent: 10, purchase_price: 50000, lot_number: "LOT-C2", expires_on: "2027-09-01" },
      // Historical delivery for a deleted product
      { id: "di_del", batch_id: "db1", product_id: "p_deleted", quantity_sent: 10, purchase_price: 10000 },
    ],
    salesReports: [
      { id: "sr1", code: "S001", date: "2026-10-10", pharmacy_id: "ph1", notes: "" },
      { id: "sr2", code: "S002", date: "2026-11-05", pharmacy_id: "ph1", notes: "" },
      { id: "sr3", code: "S003", date: "2026-11-25", pharmacy_id: "ph1", notes: "Penjualan akhir bulan" },
      { id: "sr4", code: "S004", date: "2026-12-04", pharmacy_id: "ph1", notes: "Awal Desember" },
      { id: "sr5", code: "S005", date: "2026-11-06", pharmacy_id: "ph2", notes: "" },
      { id: "sr6", code: "S006", date: "2026-10-15", pharmacy_id: "ph3", notes: "" },
      { id: "sr7", code: "S007", date: "2026-12-03", pharmacy_id: "ph1", notes: "Madu baru mulai laku" },
    ],
    salesItems: [
      // ph1 p1: 10 (Oct 10) + 10 (Nov 5) + 4 (Nov 25) + 6 (Dec 4) = 30 sold in last 90 days! Remaining = 32 - 30 = 2.
      { id: "si1", report_id: "sr1", product_id: "p1", quantity_sold: 10, purchase_price: 20000, selling_price: 35000 },
      { id: "si2", report_id: "sr2", product_id: "p1", quantity_sold: 10, purchase_price: 20000, selling_price: 35000 },
      { id: "si3", report_id: "sr3", product_id: "p1", quantity_sold: 4, purchase_price: 20000, selling_price: 35000 },
      { id: "si4", report_id: "sr4", product_id: "p1", quantity_sold: 6, purchase_price: 20000, selling_price: 35000 },
      // ph1 p2: 3 sold -> remaining 17 (healthy stock)
      { id: "si5", report_id: "sr2", product_id: "p2", quantity_sold: 3, purchase_price: 30000, selling_price: 50000 },
      // ph1 p3: first delivered Nov 28 (12 days active -> clamped to 30 days effective window!), 4 sold Dec 3 -> 4/bln, remaining 6 -> 0 suggested for 30d, 0 for 45d (ceil 6), 2 for 60d (ceil 8 - 6 = 2)
      { id: "si6", report_id: "sr7", product_id: "p3", quantity_sold: 4, purchase_price: 50000, selling_price: 80000 },
      // Deleted product sold out (must NOT be suggested in restock!)
      { id: "si_del", report_id: "sr2", product_id: "p_deleted", quantity_sold: 10, purchase_price: 10000, selling_price: 20000 },
      // ph2 p1: sold 12 on Nov 6, 0 in Dec -> drop-off pharmacy in fair MTD Dec 1–9 vs Nov 1–9! Remaining 8.
      { id: "si7", report_id: "sr5", product_id: "p1", quantity_sold: 12, purchase_price: 20000, selling_price: 35000 },
      // ph3 p3: sold 2 on Oct 15 (55 days unpaid!), remaining 10 (all from Aug 5 -> 3m+ aged stock AND expires Dec 25!)
      { id: "si8", report_id: "sr6", product_id: "p3", quantity_sold: 2, purchase_price: 50000, selling_price: 80000 },
    ],
    payments: [
      { id: "pay1", code: "PAY001", date: "2026-11-08", pharmacy_id: "ph1", amount_paid: 800000, notes: "Transfer BCA" },
      { id: "pay2", code: "PAY002", date: "2026-12-06", pharmacy_id: "ph1", amount_paid: 500000, notes: "Setoran awal Des" },
      { id: "pay3", code: "PAY003", date: "2026-11-09", pharmacy_id: "ph2", amount_paid: 420000, notes: "Lunas Nov" },
    ],
    inventoryReturns: [
      { id: "ret1", code: "R001", date: "2026-11-12", pharmacy_id: "ph2", product_id: "p1", quantity_returned: 1, reason: "damaged", purchase_price: 20000, notes: "Botol retak" },
    ],
    expenses: [
      { id: "exp1", code: "E001", date: "2026-11-05", category: "Gasoline", amount: 100000, notes: "Bensin rute barat" },
      { id: "exp2", code: "E002", date: "2026-12-05", category: "Gasoline", amount: 80000, notes: "Bensin rute kota" },
    ],
    supplierPayments: [
      { id: "sup1", code: "SPAY001", date: "2026-12-02", supplier: "CV Alam Nusantara", reference: "INV-99", amount: 400000, notes: "Cicil stok" },
    ],
  };
}

const data = sampleBusinessData();
const asOf = "2026-12-09";

// --- #2 Smart Restock & Velocity ---
assert.deepEqual(RESTOCK_TARGET_OPTIONS, [30, 45, 60]);

const ph1Restock30 = pharmacyVelocityAndRestock(data, "ph1", { asOf, targetDays: 30 });
assert.equal(ph1Restock30.hasSalesHistory, true);
const p1Row = ph1Restock30.rows.find((r) => r.product_id === "p1");
assert.equal(p1Row.remaining, 2);
assert.equal(p1Row.soldInWindow, 30);
assert.equal(p1Row.effectiveDays, 90);
assert.equal(Math.round(p1Row.monthlyRate), 10);
assert.equal(p1Row.daysLeft, 6);
assert.equal(p1Row.targetQty, 10);
assert.equal(p1Row.suggestedQty, 8, "10 target - 2 remaining = 8 suggested for 30 days");

// New SKU clamped to 30-day denominator (no wild spike)
const p3Row = ph1Restock30.rows.find((r) => r.product_id === "p3");
assert.equal(p3Row.effectiveDays, 30, "Product delivered 12 days ago clamps effective window to 30 days");
assert.equal(Math.round(p3Row.monthlyRate), 4);
assert.equal(p3Row.suggestedQty, 0, "Remaining 6 >= target 4 for 30 days");

// Deleted product must NEVER appear in suggestedItems
assert.equal(ph1Restock30.suggestedItems.some((item) => item.product_id === "p_deleted"), false, "Deleted products excluded from restock fill");

// Scaling up to 60 days increases target cleanly
const ph1Restock60 = pharmacyVelocityAndRestock(data, "ph1", { asOf, targetDays: 60 });
assert.equal(ph1Restock60.suggestedItems.find((i) => i.product_id === "p1")?.quantity_sent, 18, "20 target - 2 remaining = 18 for 60 days");
assert.equal(ph1Restock60.suggestedItems.find((i) => i.product_id === "p3")?.quantity_sent, 2, "8 target - 6 remaining = 2 for 60 days");

// Floating-point overshoot regression: sold=31 over 30 effective days must target 31 (30d) and 62 (60d), never 32/63!
const fpData = {
  ...emptyData(),
  products: [{ id: "fp1", code: "P001", name: "Produk FP", purchase_price: 10000, selling_price: 20000 }],
  pharmacies: [{ id: "fph1", code: "A001", name: "Apotek FP" }],
  deliveryBatches: [{ id: "fdb1", code: "DB001", date: "2026-11-15", pharmacy_id: "fph1" }],
  deliveryItems: [{ id: "fdi1", batch_id: "fdb1", product_id: "fp1", quantity_sent: 40, purchase_price: 10000 }],
  salesReports: [{ id: "fsr1", code: "S001", date: "2026-12-01", pharmacy_id: "fph1" }],
  salesItems: [{ id: "fsi1", report_id: "fsr1", product_id: "fp1", quantity_sold: 31, purchase_price: 10000, selling_price: 20000 }],
};
assert.equal(pharmacyVelocityAndRestock(fpData, "fph1", { asOf, targetDays: 30 }).rows[0].targetQty, 31, "Must not add phantom +1 unit from IEEE 754 rounding");
assert.equal(pharmacyVelocityAndRestock(fpData, "fph1", { asOf, targetDays: 60 }).rows[0].targetQty, 62, "Must not add phantom +1 unit for 60-day target");

// Formatting helpers
assert.equal(formatDaysLeft(0, 0), "Habis");
assert.equal(formatDaysLeft(0, 1), "<1 hr", "Remaining > 0 rounding to 0 days must display '<1 hr', never 'Habis'");
assert.equal(formatDaysLeft(12, 5), "~12 hr");
assert.equal(formatDaysLeft(120, 40), ">90 hr");
assert.equal(formatDaysLeft(null, 5), "Belum terjual 90 hr");
assert.equal(formatMonthlyRate(0), "0/bln");
assert.equal(formatMonthlyRate(10), "10/bln");

// Inventory velocity rows + Supplier Reorder summary
const invRows = inventoryVelocityRows(data, { asOf, targetDays: 30 });
assert.ok(invRows.length > 0);
const reorder30 = supplierReorderSummary(data, { asOf, targetDays: 30 });
assert.ok(reorder30.suppliers.some((g) => g.supplier === "CV Alam Nusantara"), "Groups fast movers by supplier name");
const alam = reorder30.suppliers.find((g) => g.supplier === "CV Alam Nusantara");
assert.equal(alam.products[0].product_id, "p1");
// ph1 needs 8 of p1; ph2 delivered Oct 1 (70 days active), sold 12 -> daily 12/70, 30d target = ceil(5.14)=6, remaining = 20-12-1=7 -> ph2 needs 0 for 30d!
assert.equal(alam.totalUnits, 8);
assert.equal(alam.estimatedCost, 8 * 20000);

// --- #3 Fair MTD/MoM Comparison, Insights & WA Owner Recap ---
const decOverview = dashboardOverview(data, { month: "2026-12" }, asOf);
const decComp = dashboardComparisonAndInsights(data, decOverview, { asOf });
assert.equal(decComp.isOngoing, true);
assert.equal(decComp.currStart, "2026-12-01");
assert.equal(decComp.currEnd, "2026-12-09");
assert.equal(decComp.prevStart, "2026-11-01");
assert.equal(decComp.prevEnd, "2026-11-09", "Fair MTD compares Dec 1-9 vs Nov 1-9 (excluding Nov 25 sale!)");

// Dec 1-9 sales: ph1 p1 6*35k (210k) + ph1 p3 4*80k (320k) = 530k
// Nov 1-9 sales: ph1 p1 10*35k (350k) + ph1 p2 3*50k (150k) + ph1 p_deleted 10*20k (200k) + ph2 p1 12*35k (420k) = 1,120k (Nov 25 140k EXCLUDED!)
// Expected pct = round((530 - 1120) / 1120 * 100) = -53%
assert.equal(decComp.deltas.omzet.pct, -53, "Late Nov 25 sale must NOT distort Dec 1-9 vs Nov 1-9 delta");
assert.equal(decComp.deltas.omzet.tone, "negative");

// Mutating Nov 25 sale to a massive 10M must NOT change Dec 1-9 vs Nov 1-9 comparison!
const bigLateNov = {
  ...data,
  salesItems: data.salesItems.map((item) => item.id === "si3" ? { ...item, quantity_sold: 300 } : item),
};
const decCompBigLateNov = dashboardComparisonAndInsights(bigLateNov, dashboardOverview(bigLateNov, { month: "2026-12" }, asOf), { asOf });
assert.equal(decCompBigLateNov.deltas.omzet.pct, -53, "Even a 10M+ sale on Nov 25 leaves fair MTD Dec 1-9 vs Nov 1-9 completely unchanged");

// Drop-off insight detects ph2 dropping from 420k (Nov 1-9) to 0 (Dec 1-9)
assert.equal(decComp.topDropoff?.pharmacy_id, "ph2");
assert.equal(decComp.topDropoff?.dropPct, 100);
assert.ok(decComp.highlights.some((h) => h.id === "dropoff" && h.pharmacyId === "ph2"));

// Expiry risk detects ph3's LOT-C1 expiring Dec 25 (<= 60 days) and ph1's LOT-A1 expiring Jan 20 (<= 60 days!)
assert.equal(decComp.expiringLotsCount, 2);
assert.equal(decComp.expiringUnits, 12, "10 units at ph3 + 2 units at ph1");
assert.equal(decComp.expiringCapital, 10 * 50000 + 2 * 20000);
assert.ok(decComp.highlights.some((h) => h.id === "expiry-risk"));

// Collection rate = Dec paid (500k) / Dec omzet (530k)
assert.equal(Math.round(decComp.collectionRate * 100), 94);

// Short-month clamping check: 2026-03-31 must clamp prevEnd to 2026-02-28
const marOverview = dashboardOverview(data, { month: "2026-03" }, "2026-03-31");
const marComp = dashboardComparisonAndInsights(data, marOverview, { asOf: "2026-03-31" });
assert.equal(marComp.prevEnd, "2026-02-28", "Clamps March 31 cleanly to Feb 28");

// Day-1 ongoing comparison avoids '1-1' and uses point-in-time date label for outstanding
const day1Overview = dashboardOverview(data, { month: "2026-12" }, "2026-12-01");
const day1Comp = dashboardComparisonAndInsights(data, day1Overview, { asOf: "2026-12-01" });
assert.doesNotMatch(day1Comp.comparisonNote, /1–1/, "Day 1 must not say '1–1'");
assert.match(decComp.deltas.outstanding.text, /vs 9 Nov/, "Point-in-time outstanding delta uses single date 'vs 9 Nov'");

// Completed past month compares full month vs full previous month
const novOverview = dashboardOverview(data, { month: "2026-11" }, asOf);
const novComp = dashboardComparisonAndInsights(data, novOverview, { asOf });
assert.equal(novComp.isOngoing, false);
assert.equal(novComp.prevMonth, "2026-10");
assert.equal(novComp.currEnd, "2026-11-30");

// WhatsApp Owner Summary formatting + sanitization
const waSummary = formatOwnerSummaryMessage(decOverview, decComp, "*FIFA* _Herbal_");
assert.match(waSummary, /\*Ringkasan Usaha — FIFA Herbal\*/);
assert.match(waSummary, /Penjualan:/);
assert.match(waSummary, /Rasio|tertagih/);
assert.match(waSummary, /Apotek Sehat Sentosa/);

// --- #4 Pharmacy Health Scorecard & Global Search ---
const health = pharmacyHealthScores(data, { asOf });
assert.equal(health.get("ph4").tier, "new", "Pharmacy with zero transactions is labeled Baru");
assert.equal(health.get("ph3").tier, "slow", "Pharmacy with 55-day unpaid bill + 100% 3m+ aged stock is Lambat");
assert.ok(health.get("ph3").agingDays >= 45);
assert.equal(health.get("ph2").tier, "healthy", "Paid-up active pharmacy with fresh stock is Sehat");
// ph1 has 2 units remaining from Aug 1 (aged >= 3m) + 17 p2 from Aug 1 (aged >= 3m) = 19/25 aged -> >= 50% aged -> Lambat!
assert.equal(health.get("ph1").tier, "slow", "Pharmacy with >= 50% aged 3m+ stock flags Lambat with clear reason");
assert.ok(health.get("ph1").reasons.some((r) => r.includes("≥3 bln")));

// Honest health reason for 35-day-old unsold stock (must NOT claim 90 days)
const unsold35Data = {
  ...emptyData(),
  products: [{ id: "u1", code: "P001", name: "Herbal Baru", purchase_price: 10000, selling_price: 20000 }],
  pharmacies: [{ id: "uph1", code: "A001", name: "Apotek 35 Hari" }],
  deliveryBatches: [{ id: "udb1", code: "DB001", date: "2026-11-04", pharmacy_id: "uph1" }],
  deliveryItems: [{ id: "udi1", batch_id: "udb1", product_id: "u1", quantity_sent: 10, purchase_price: 10000 }],
};
const score35 = pharmacyHealthScores(unsold35Data, { asOf }).get("uph1");
assert.equal(score35.tier, "watch", "35-day unsold stock is Perlu perhatian, not false 90-day Lambat");
assert.match(score35.reasons[0], /Belum terjual 35 hr/);

// Global search: multi-token + real code prefixes (DB, S, PAY, R, E, SPAY) + role scoping
const ownerSearchCode = globalSearch(data, "DB004", { isOwner: true, asOf });
assert.equal(ownerSearchCode.transactions.length, 1);
assert.equal(ownerSearchCode.transactions[0].code, "DB004");
assert.equal(ownerSearchCode.transactions[0].tab, "Deliveries");

const ownerSearchExp = globalSearch(data, "E001", { isOwner: true, asOf });
assert.equal(ownerSearchExp.transactions.length, 1);
assert.equal(ownerSearchExp.transactions[0].tab, "Finance");
assert.equal(ownerSearchExp.transactions[0].subtab, "expenses");

const staffSearchExp = globalSearch(data, "E001", { isOwner: false, asOf });
assert.equal(staffSearchExp.transactions.length, 0, "Salesperson search must NEVER expose expenses");

const staffSearchSup = globalSearch(data, "SPAY001", { isOwner: false, asOf });
assert.equal(staffSearchSup.transactions.length, 0, "Salesperson search must NEVER expose supplier payments");

const staffSearchSupplierName = globalSearch(data, "Alam Nusantara", { isOwner: false, asOf });
assert.equal(staffSearchSupplierName.products.length, 0, "Salesperson search must NOT match or expose supplier_name");

const staffSearchProd = globalSearch(data, "Jahe", { isOwner: false, asOf });
assert.equal(staffSearchProd.products.length, 1);
assert.equal(staffSearchProd.products[0].purchase_price, null, "Salesperson search must NOT expose purchase_price");
assert.equal(staffSearchProd.products[0].supplier_name, "", "Salesperson search must NOT expose supplier_name");
assert.equal(staffSearchProd.products[0].totalRemaining, 9, "2 at ph1 + 7 at ph2 = 9 remaining");

const ownerSearchProd = globalSearch(data, "Jahe", { isOwner: true, asOf });
assert.equal(ownerSearchProd.products[0].purchase_price, 20000);
assert.equal(ownerSearchProd.products[0].supplier_name, "CV Alam Nusantara");

const pharmacyMultiToken = globalSearch(data, "sehat 0812", { isOwner: true, asOf });
assert.equal(pharmacyMultiToken.pharmacies.length, 1);
assert.equal(pharmacyMultiToken.pharmacies[0].id, "ph1");

// UI wiring & hygiene checks
const mainSource = readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8");
const quickSearchSource = readFileSync(new URL("../src/QuickSearch.jsx", import.meta.url), "utf8");
const detailSource = readFileSync(new URL("../src/PharmacyDetail.jsx", import.meta.url), "utf8");
assert.match(mainSource, /Saran restok/);
assert.match(mainSource, /Saran belanja ke pemasok/);
assert.match(mainSource, /Sorotan bulan ini/);
assert.match(mainSource, /Salin ringkasan WA/);
assert.match(detailSource, /Kesehatan apotek/);
assert.match(detailSource, /Perkiraan habis/);
assert.doesNotMatch(quickSearchSource, /`DB`/, "No raw markdown backticks in QuickSearch JSX");

// Full React SSR component integration checks with live analytics & whatsapp bindings
const fixedToday = () => asOf;
const ssrBindings = {
  displayName, formatDisplayDate, shiftMonth, dashboardMonthLabel,
  React, useEffect, useId, useMemo, useRef, useState, Combobox, Autocomplete,
  createPortal: (children) => children, document: { body: {} }, serializeCsv,
  ...icons, Map, Set, ...reports, ...labels, ...dailyWorkflow, ...whatsapp, ...analytics,
  today: fixedToday, resolveTabRoute,
};
const cleanDetailSrc = detailSource.replace(/^import .*;\r?\n/gm, "").replace("export default function", "function");
const PharmacyDetailSSR = runInNewContext(transformSync(`${cleanDetailSrc}\nPharmacyDetail;`, { loader: "jsx" }).code, { ...ssrBindings });
const cleanQuickSrc = quickSearchSource.replace(/^import .*;\r?\n/gm, "").replace("export default function", "function").replace(/^export /gm, "");
const QuickSearchMod = runInNewContext(transformSync(`${cleanQuickSrc}\n({ QuickSearch, QuickSearchTrigger });`, { loader: "jsx" }).code, { ...ssrBindings });
const chartSrc = readFileSync(new URL("../src/DashboardCharts.jsx", import.meta.url), "utf8").replace(/^import .*;\r?\n/gm, "").replace(/^export /gm, "");
const chartMod = runInNewContext(transformSync(`${chartSrc}\n({ DashboardTrend, DashboardRanking, dashboardMonthLabel });`, { loader: "jsx" }).code, { ...ssrBindings });
const mainSlice = mainSource.slice(mainSource.indexOf("const THEME_KEY"), mainSource.lastIndexOf("createRoot(document"));
const uiSSR = runInNewContext(transformSync(`${mainSlice}\n({ Dashboard, Inventory, DeliveryForm, Pharmacies, Topbar, Table, Metric });`, { loader: "jsx" }).code, { ...ssrBindings, ...chartMod, PharmacyDetail: PharmacyDetailSSR, ...QuickSearchMod });

// 1. Dashboard SSR: MTD comparison note, delta pills, collection ratio, Sorotan bulan ini, WA actions
const dashHtml = renderToStaticMarkup(React.createElement(uiSSR.Dashboard, {
  data, filters: { month: "2026-12", pharmacyId: "" }, setFilters: () => {}, openQuick: () => {}, openPharmacy: () => {}, businessName: "FIFA Herbal",
}));
assert.match(dashHtml, /Perbandingan adil: 1–9 Des dibanding 1–9 Nov/);
assert.match(dashHtml, /metric-delta/);
assert.match(dashHtml, /Rasio tertagih 94%/);
assert.match(dashHtml, /Sorotan bulan ini/);
assert.match(dashHtml, /Salin ringkasan WA/);
assert.match(dashHtml, /https:\/\/wa\.me\/\?text=/);
assert.match(dashHtml, /Penurunan terbesar/);

// 2. Inventory SSR: Owner sees Saran belanja ke pemasok + Perkiraan habis; Staff does NOT see Saran belanja ke pemasok
const invOwnerHtml = renderToStaticMarkup(React.createElement(uiSSR.Inventory, { data, openPharmacy: () => {}, isOwner: true }));
assert.match(invOwnerHtml, /Saran belanja ke pemasok/);
assert.match(invOwnerHtml, /CV Alam Nusantara/);
assert.match(invOwnerHtml, /Perkiraan habis/);
assert.match(invOwnerHtml, /~6 hr/);
const invStaffHtml = renderToStaticMarkup(React.createElement(uiSSR.Inventory, { data, openPharmacy: () => {}, isOwner: false }));
assert.doesNotMatch(invStaffHtml, /Saran belanja ke pemasok/, "Salesperson must never see owner supplier reorder panel");
assert.match(invStaffHtml, /Perkiraan habis/, "Salesperson still sees days-left velocity in Posisi stok");

// 3. DeliveryForm SSR: Saran restok button + 30/45/60 hr target pills
const delivFormHtml = renderToStaticMarkup(React.createElement(uiSSR.DeliveryForm, {
  data, defaultPharmacyId: "ph1", clear: () => {}, onSave: async () => ({ ok: true }),
}));
assert.match(delivFormHtml, /Saran restok \(1 produk\)/);
assert.match(delivFormHtml, />30 hr</);
assert.match(delivFormHtml, />45 hr</);
assert.match(delivFormHtml, />60 hr</);

// 4. Pharmacies SSR: Status column with health pills (Sehat, Lambat, Baru)
const pharmHtml = renderToStaticMarkup(React.createElement(uiSSR.Pharmacies, {
  data, run: () => {}, openPharmacy: () => {}, canManage: true,
}));
assert.match(pharmHtml, />Status</);
assert.match(pharmHtml, /health-pill tier-healthy/);
assert.match(pharmHtml, /health-pill tier-slow/);
assert.match(pharmHtml, /health-pill tier-new/);

// 5. PharmacyDetail SSR: Kesehatan apotek strip + 4-col Stok table with velocity
const detailSSRHtml = renderToStaticMarkup(React.createElement(PharmacyDetailSSR, {
  data, pharmacyId: "ph1", openQuick: () => {}, Table: uiSSR.Table, Metric: uiSSR.Metric,
}));
assert.match(detailSSRHtml, /Kesehatan apotek/);
assert.match(detailSSRHtml, /Umur tagihan/);
assert.match(detailSSRHtml, /Terjual 90 hr/);
assert.match(detailSSRHtml, /Rata-rata jual/);
assert.match(detailSSRHtml, /Perkiraan habis/);

// 6. Topbar & QuickSearch SSR: Trigger + dialog render cleanly for owner & staff
const topbarHtml = renderToStaticMarkup(React.createElement(uiSSR.Topbar, {
  activeTab: "Start", loading: false, message: "", theme: "light", toggleTheme: () => {}, onOpenSearch: () => {},
}));
assert.match(topbarHtml, /quick-search-trigger/);
assert.match(topbarHtml, /Ctrl K/);
const qsOwnerHtml = renderToStaticMarkup(React.createElement(QuickSearchMod.QuickSearch, {
  open: true, onOpen: () => {}, onClose: () => {}, data, isOwner: true, recentPharmacyIds: ["ph1"],
}));
assert.match(qsOwnerHtml, /Apotek Sehat Sentosa/);
assert.match(qsOwnerHtml, /E, SPAY/);
assert.match(qsOwnerHtml, /pemasok/);
const qsStaffHtml = renderToStaticMarkup(React.createElement(QuickSearchMod.QuickSearch, {
  open: true, onOpen: () => {}, onClose: () => {}, data, isOwner: false, recentPharmacyIds: ["ph1"],
}));
assert.doesNotMatch(qsStaffHtml, /E, SPAY/, "Staff quick search hint must not advertise owner-only codes");
assert.doesNotMatch(qsStaffHtml, /pemasok/, "Staff quick search hint must not advertise supplier search");

console.log("Intelligence features (#2 restock/velocity, #3 MoM/insights/WA, #4 search/health) + SSR checks passed");
