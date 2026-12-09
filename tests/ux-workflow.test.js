import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { transformSync } from "esbuild";
import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Combobox } from "@base-ui/react/combobox";
import { Autocomplete } from "@base-ui/react/autocomplete";
import * as icons from "lucide-react";
import { displayName, formatDisplayDate, shiftMonth } from "../src/locale.js";
import { serializeCsv } from "../src/csv.js";
import * as reports from "../src/reports.js";
import * as labels from "../src/metricLabels.js";
import * as operations from "../src/operations.js";
import * as dailyWorkflow from "../src/dailyWorkflow.js";
import * as whatsapp from "../src/whatsapp.js";
import { emptyData } from "../src/reports.js";
import {
  normalizeWhatsAppPhone,
  whatsAppUrl,
  googleMapsUrl,
  formatStatementMessage,
  formatReceiptMessage,
} from "../src/whatsapp.js";
import { createOutbox, queuedDraft } from "../src/outbox.js";
import { collectionRows, pharmacyStatement } from "../src/operations.js";
import { pendingPharmacyDelta, shelfCountSold } from "../src/dailyWorkflow.js";
import { resolveTabRoute } from "../src/navigation.js";

// 1. WhatsApp & Google Maps helpers
assert.equal(normalizeWhatsAppPhone("0812-3456-7890"), "6281234567890");
assert.equal(normalizeWhatsAppPhone("+62 812 3456 7890"), "6281234567890");
assert.equal(normalizeWhatsAppPhone("6281234567890"), "6281234567890");
assert.equal(normalizeWhatsAppPhone("81234567890"), "6281234567890");
assert.equal(normalizeWhatsAppPhone("(021) 555-1234"), "62215551234");
assert.equal(normalizeWhatsAppPhone("12345"), "");
assert.equal(normalizeWhatsAppPhone(""), "");

assert.equal(whatsAppUrl("0812-3456-7890", "Halo apotek"), "https://wa.me/6281234567890?text=Halo%20apotek");
assert.equal(whatsAppUrl("", "Halo apotek"), "https://wa.me/?text=Halo%20apotek");
assert.equal(googleMapsUrl("Jl. Sudirman No. 10, Bandung"), "https://www.google.com/maps/search/?api=1&query=Jl.%20Sudirman%20No.%2010%2C%20Bandung");
assert.equal(googleMapsUrl("   "), "");

const sampleData = {
  ...emptyData(),
  products: [
    { id: "p1", name: "Madu Hutan", purchase_price: 50000, selling_price: 80000 },
    { id: "p2", name: "Jahe Merah", purchase_price: 30000, selling_price: 50000 },
  ],
  pharmacies: [
    { id: "a1", name: "Apotek Sehat", phone_number: "0812-1111-2222", address: "Jl. Braga 12" },
    { id: "a2", name: "Apotek Jaya", phone_number: "", address: "" },
  ],
  deliveryBatches: [{ id: "d1", code: "DB001", date: "2026-10-01", pharmacy_id: "a1" }],
  deliveryItems: [
    { id: "di1", batch_id: "d1", product_id: "p1", quantity_sent: 10, purchase_price: 50000 },
    { id: "di2", batch_id: "d1", product_id: "p2", quantity_sent: 10, purchase_price: 30000 },
  ],
  salesReports: [
    { id: "s1", code: "S001", date: "2026-10-10", pharmacy_id: "a1", created_at: "2026-10-10T09:00:00Z" },
    { id: "s2", code: "S002", date: "2026-11-20", pharmacy_id: "a1", created_at: "2026-11-20T09:00:00Z" },
    { id: "s3", code: "S003", date: "2026-11-25", pharmacy_id: "a2", created_at: "2026-11-25T09:00:00Z" },
  ],
  salesItems: [
    { id: "si1", report_id: "s1", product_id: "p1", quantity_sold: 2, purchase_price: 50000, selling_price: 80000 }, // 160,000
    { id: "si2", report_id: "s2", product_id: "p2", quantity_sold: 3, purchase_price: 30000, selling_price: 50000 }, // 150,000
    { id: "si3", report_id: "s3", product_id: "p1", quantity_sold: 1, purchase_price: 50000, selling_price: 80000 }, // 80,000
  ],
  payments: [
    { id: "pay1", code: "PAY001", date: "2026-10-20", pharmacy_id: "a1", amount_paid: 160000, created_at: "2026-10-20T09:00:00Z" },
  ],
  pharmacyFollowups: [
    { pharmacy_id: "a2", due_date: "2026-12-01", next_followup: "2026-12-15", notes: "Janji transfer" },
  ],
};

const statement = pharmacyStatement(sampleData, "a1", "2026-12-08");
const stmtMsg = formatStatementMessage(statement, "FIFA Herbal", { due_date: "2026-12-10" });
assert.match(stmtMsg, /FIFA Herbal/);
assert.match(stmtMsg, /Apotek Sehat/);
assert.match(stmtMsg, /150\.000/);
assert.match(stmtMsg, /10 Des 2026/);
const settledStmtMsg = formatStatementMessage({ ...statement, outstanding: 0, credit: 0, balance: 0 }, "FIFA Herbal", { due_date: "2026-12-10" });
assert.doesNotMatch(settledStmtMsg, /Jatuh tempo disepakati/, "Settled statements must not append stale due dates");

const deliveryMsg = formatReceiptMessage({
  kind: "delivery",
  code: "DB001",
  date: "2026-12-08",
  pharmacy: "Apotek Sehat",
  units: 5,
  lines: [{ product: "Madu Hutan", quantity: 3 }, { product: "Jahe Merah", quantity: 2 }],
}, "FIFA Herbal");
assert.match(deliveryMsg, /Nota Pengiriman/);
assert.match(deliveryMsg, /Madu Hutan: 3 unit/);
assert.doesNotMatch(deliveryMsg, /Rp/, "Delivery WhatsApp message must never leak Rp amounts");

const saleMsg = formatReceiptMessage({
  kind: "sale",
  code: "S002",
  date: "2026-11-20",
  pharmacy: "Apotek Sehat",
  amount: 150000,
  lines: [{ product: "Jahe Merah", quantity: 3, amount: 150000 }],
}, "FIFA Herbal");
assert.match(saleMsg, /Nota Penjualan/);
assert.match(saleMsg, /Rp/);
assert.match(saleMsg, /150\.000/);

const payMsg = formatReceiptMessage({
  kind: "payment",
  code: "PAY001",
  date: "2026-10-20",
  pharmacy: "Apotek Sehat",
  amount: 160000,
  notes: "Transfer BCA",
}, "FIFA Herbal");
assert.match(payMsg, /Bukti Pembayaran/);
assert.match(payMsg, /160\.000/);
assert.match(payMsg, /Transfer BCA/);

// 2. Outbox discard() & followup queuedDraft()
const store = new Map();
const box = createOutbox({
  storage: () => ({ getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }),
  isOnline: () => false,
  isActive: () => true,
  send: async () => ({ id: "ok" }),
});
await box.submit("u:b", "save_sale", { p_request_id: "req-1", p_document: { business_id: "b", date: "2026-12-08", pharmacy_id: "a1", items: [{ product_id: "p1", quantity: 1 }] } });
await box.submit("u:b", "save_money_record", { p_request_id: "req-2", p_kind: "payment", p_document: { business_id: "b", date: "2026-12-08", pharmacy_id: "a1", amount: 50000 } });
await box.submit("other:b", "save_sale", { p_request_id: "req-1", p_document: { business_id: "b", date: "2026-12-08", pharmacy_id: "a1", items: [{ product_id: "p1", quantity: 1 }] } });
assert.equal(box.entries("u:b").length, 2);
assert.equal(box.discard("u:b", "req-1"), true, "discard must remove the matching entry");
assert.equal(box.discard("u:b", "req-missing"), false, "discard must return false for unknown id");
assert.equal(box.entries("u:b").length, 1);
assert.equal(box.entries("u:b")[0].id, "req-2");
assert.equal(box.entries("other:b").length, 1, "discard must remain strictly account-scoped");

// Outbox flush vs discard race guard
const raceStore = new Map();
const sentIds = [];
let releaseFirst;
const raceBox = createOutbox({
  storage: () => ({ getItem: (k) => raceStore.get(k) ?? null, setItem: (k, v) => raceStore.set(k, v) }),
  isOnline: () => true,
  isActive: () => true,
  send: async (_name, args) => {
    sentIds.push(args.p_request_id);
    if (args.p_request_id === "race-1") await new Promise((resolve) => { releaseFirst = resolve; });
    return { id: args.p_request_id };
  },
});
raceStore.set("herbal_pending:v1:u:b", JSON.stringify([
  { id: "race-1", name: "save_sale", status: "pending", args: { p_request_id: "race-1", p_document: { business_id: "b", date: "2026-12-08", pharmacy_id: "a1", items: [{ product_id: "p1", quantity: 1 }] } } },
  { id: "race-2", name: "save_sale", status: "pending", args: { p_request_id: "race-2", p_document: { business_id: "b", date: "2026-12-08", pharmacy_id: "a1", items: [{ product_id: "p1", quantity: 1 }] } } },
]));
const flushing = raceBox.flush("u:b");
await Promise.resolve();
assert.equal(raceBox.discard("u:b", "race-2"), false, "discard must refuse while flush is actively running on this scope");
// Also verify flush re-reads storage if entry #2 disappeared externally
const currentRows = JSON.parse(raceStore.get("herbal_pending:v1:u:b"));
raceStore.set("herbal_pending:v1:u:b", JSON.stringify(currentRows.filter((row) => row.id !== "race-2")));
releaseFirst();
await flushing;
assert.deepEqual(sentIds, ["race-1"], "flush must re-read live queue and never send an entry removed mid-flush");

const followupDraft = queuedDraft({
  id: "fu-1",
  name: "save_business_check",
  args: { p_kind: "followup", p_document: { pharmacy_id: "a1", next_followup: "2026-12-12", due_date: "2026-12-20", notes: "Telepon pagi" } },
});
assert.equal(followupDraft.tab, "Collections");
assert.equal(followupDraft.form.pharmacy_id, "a1");
assert.equal(followupDraft.form.due_date, "2026-12-20");

// 3. Collection rows FIFO agingDays & agreedDue priority sorting
const collections = collectionRows(sampleData, "2026-12-08");
// a2 has agreedDue = true (due_date 2026-12-01 <= 2026-12-08), so a2 sorts ahead of a1 even though a1 has larger debt!
assert.equal(collections[0].pharmacy_id, "a2", "Overdue agreedDue pharmacy must bubble to the top");
assert.equal(collections[0].agreedDue, true);
assert.equal(collections[0].oldestUnpaidDate, "2026-11-25");
assert.equal(collections[0].agingDays, 13);
// a1 paid 160,000 which fully covered S001 (2026-10-10 = 160,000), leaving S002 (2026-11-20 = 150,000) unpaid -> 18 days!
assert.equal(collections[1].pharmacy_id, "a1");
assert.equal(collections[1].oldestUnpaidDate, "2026-11-20");
assert.equal(collections[1].agingDays, 18);

// 4. Offline pendingPharmacyDelta & shelfCountSold
const pendingEntries = [
  { id: "q1", status: "pending", name: "save_delivery", args: { p_document: { date: "2026-12-08", pharmacy_id: "a1", items: [{ product_id: "p1", quantity: 4 }] } } },
  { id: "q2", status: "pending", name: "save_sale", args: { p_document: { date: "2026-12-08", pharmacy_id: "a1", items: [{ product_id: "p1", quantity: 2 }] } } },
  { id: "q3", status: "pending", name: "save_inventory_return", args: { p_document: { date: "2026-12-08", pharmacy_id: "a1", product_id: "p2", quantity: 1 } } },
  { id: "q4", status: "pending", name: "save_money_record", args: { p_kind: "payment", p_document: { date: "2026-12-08", pharmacy_id: "a1", amount: 100000 } } },
  { id: "q-fail", status: "failed", name: "save_money_record", args: { p_kind: "payment", p_document: { date: "2026-12-08", pharmacy_id: "a1", amount: 999999 } } },
  { id: "q-future", status: "pending", name: "save_sale", args: { p_document: { date: "2026-12-09", pharmacy_id: "a1", items: [{ product_id: "p1", quantity: 1 }] } } },
];
const delta = pendingPharmacyDelta(sampleData, pendingEntries, "a1", "2026-12-08");
assert.equal(delta.pendingCount, 4, "Should count only non-failed entries up to asOf");
assert.equal(delta.stockDelta.get("p1"), 2, "4 delivered - 2 sold = +2");
assert.equal(delta.stockDelta.get("p2"), -1, "1 returned = -1");
assert.equal(delta.outgoingStockDelta.get("p1"), 2, "Pending sale must stay tracked separately from pending delivery");
assert.equal(delta.outgoingStockDelta.get("p2"), 1, "Pending return must stay tracked in outgoingStockDelta");
assert.equal(delta.balancePendingCount, 2, "Only sale + payment affect balance");
assert.equal(delta.stockPendingCount, 3, "Delivery + sale + return affect stock");
assert.equal(delta.balanceDelta, 60000, "+160,000 sale - 100,000 payment = +60,000");

const deltaExcluded = pendingPharmacyDelta(sampleData, pendingEntries, "a1", "2026-12-08", "q4");
assert.equal(deltaExcluded.balanceDelta, 160000, "Excluding the request being repaired avoids double counting");

assert.deepEqual(shelfCountSold(7, "4"), { valid: true, sold: 3, overflow: false });
assert.deepEqual(shelfCountSold(7, "7"), { valid: true, sold: 0, overflow: false });
assert.deepEqual(shelfCountSold(7, "0"), { valid: true, sold: 7, overflow: false });
assert.deepEqual(shelfCountSold(7, "9"), { valid: false, sold: 0, overflow: true });
assert.deepEqual(shelfCountSold(7, ""), { valid: false, sold: "", overflow: false });

// 5. Navigation legacy route resolution
assert.deepEqual(resolveTabRoute("Reports"), { tab: "Dashboard", subtab: "reports" });
assert.deepEqual(resolveTabRoute("Returns"), { tab: "Inventory", subtab: "returns" });
assert.deepEqual(resolveTabRoute("Movements"), { tab: "Inventory", subtab: "movements" });
assert.deepEqual(resolveTabRoute("Pharmacies"), { tab: "Collections", subtab: "pharmacies" });
assert.deepEqual(resolveTabRoute("Expenses"), { tab: "Finance", subtab: "expenses" });
assert.deepEqual(resolveTabRoute("SupplierPayments"), { tab: "Finance", subtab: "supplier_payments" });
assert.deepEqual(resolveTabRoute("Controls"), { tab: "Finance", subtab: "review" });
assert.deepEqual(resolveTabRoute("Audit"), { tab: "Team", subtab: "audit" });
assert.deepEqual(resolveTabRoute("Sales"), { tab: "Sales", subtab: "" });
assert.deepEqual(resolveTabRoute(""), { tab: "Start", subtab: "" });

// 6. Dead code & package cleanup assertions
const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
assert.equal(pkg.dependencies?.tailwindcss, undefined, "Unused tailwindcss dependency must be removed");
assert.equal(pkg.dependencies?.["@tailwindcss/vite"], undefined, "Unused @tailwindcss/vite dependency must be removed");
const mainSource = readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8");
const cssSource = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
assert.doesNotMatch(mainSource, /function SalespersonWorkflow\b/, "Dead SalespersonWorkflow component must be removed");
assert.doesNotMatch(mainSource, /className="workspace-actions dashboard-actions"/, "Duplicate Dashboard quick-action bar must be removed");
assert.doesNotMatch(cssSource, /^\.cards\b/m, "Dead .cards CSS must be removed");
assert.doesNotMatch(cssSource, /^\.selected-pharmacy\b/m, "Dead .selected-pharmacy CSS must be removed");
assert.doesNotMatch(cssSource, /\.insight-panel\b/, "Dead .insight-panel CSS must be removed");
assert.match(cssSource, /\.form-grid fieldset\s*\{[^}]*align-items:\s*start/, "FormGrid fieldset must align-items: start so FollowupForm date inputs stay aligned");
assert.match(cssSource, /@media print[\s\S]*?body\.printing-statement #pharmacy-statement :is\(h3, h4, p, a, dt, dd\)/, "Print CSS must reset statement links to black in dark mode");
assert.match(cssSource, /@media print[\s\S]*?body\.printing-statement \.no-print\s*\{\s*display:\s*none !important;/, "Print CSS must hide .no-print map/WhatsApp affordances");
const dataSource = readFileSync(new URL("../src/data.js", import.meta.url), "utf8");
assert.match(dataSource, /export function saveBusinessCheck\(kind, item, businessId, repair = false\)/, "saveBusinessCheck must accept and forward repair flag");

// 7. Rendered component workflow checks
const bindings = { displayName, formatDisplayDate, shiftMonth, React, useEffect, useId, useMemo, useRef, useState, Combobox, Autocomplete, createPortal: (children) => children, document: { body: {} }, serializeCsv, ...icons, Map, Set, ...reports, ...labels, ...dailyWorkflow, ...whatsapp, resolveTabRoute };
const detailSource = readFileSync(new URL("../src/PharmacyDetail.jsx", import.meta.url), "utf8").replace(/^import .*;\r?\n/gm, "").replace("export default function", "function");
const PharmacyDetail = runInNewContext(transformSync(`${detailSource}\nPharmacyDetail;`, { loader: "jsx" }).code, bindings);
const chartSource = readFileSync(new URL("../src/DashboardCharts.jsx", import.meta.url), "utf8").replace(/^import .*;\r?\n/gm, "").replace(/^export /gm, "");
const chartComponents = runInNewContext(transformSync(`${chartSource}\n({ DashboardTrend, DashboardRanking, dashboardMonthLabel });`, { loader: "jsx" }).code, bindings);
const businessSource = readFileSync(new URL("../src/BusinessTools.jsx", import.meta.url), "utf8").replace(/^import .*;\r?\n/gm, "").replace(/^export /gm, "");
const businessComponents = runInNewContext(transformSync(`${businessSource}\n({ DailyHome, OwnerControls, StockCheckPanel, BatchExpiryPanel, MonthlyReviewPanel, CollectionsPage, SaveConfirmation, StockSpendingLimit });`, { loader: "jsx" }).code, { ...bindings, ...operations, collectionRows: (d, asOf = "2026-12-08") => operations.collectionRows(d, asOf), ...chartComponents, today: () => "2026-12-08" });
const code = mainSource.slice(mainSource.indexOf("const THEME_KEY"), mainSource.lastIndexOf("createRoot(document"));
const ui = runInNewContext(transformSync(`${code}\n({ SaleForm, InventoryReturnForm, PaymentForm, SupplierPaymentForm, Pharmacies, Inventory, InventoryMovements, Team, Audit, Table, Metric, sharedUi, auditDetails, friendlySupabaseError });`, { loader: "jsx" }).code, { ...bindings, ...chartComponents, ...businessComponents, PharmacyDetail, today: () => "2026-12-08" });

// DailyHome: per-SKU stock strip, Catat retur chip, Detail apotek chip, offline +antrean adjustment
const dailyHtml = renderToStaticMarkup(React.createElement(businessComponents.DailyHome, {
  data: sampleData, pharmacyId: "a1", setPharmacyId: () => {}, openQuick: () => {}, openPharmacy: () => {}, navigate: () => {}, ui: ui.sharedUi, pendingEntries, isOwner: true,
}));
assert.match(dailyHtml, /Stok di apotek ini/, "Mulai must show per-SKU stock strip for active pharmacy");
assert.match(dailyHtml, /Madu Hutan/, "Mulai per-SKU strip must list pharmacy products");
assert.match(dailyHtml, /Detail apotek/, "Mulai must use unified Detail apotek label");
assert.match(dailyHtml, /Catat retur/, "Mulai must expose 1-tap Catat retur shortcut");
assert.match(dailyHtml, /\+antrean/, "Mulai must indicate when offline pending entries adjust displayed balance");

// DailyHome: delivery-only pending entry attaches +antrean to stock, not balance
const deliveryOnlyDaily = renderToStaticMarkup(React.createElement(businessComponents.DailyHome, {
  data: sampleData, pharmacyId: "a1", setPharmacyId: () => {}, openQuick: () => {}, openPharmacy: () => {}, navigate: () => {}, ui: ui.sharedUi,
  pendingEntries: [pendingEntries[0]], isOwner: true,
}));
assert.doesNotMatch(deliveryOnlyDaily, /Sisa tagihan[\s\S]{0,60}\+antrean/, "Delivery-only pending entry must not tag Sisa tagihan with +antrean");
assert.match(deliveryOnlyDaily, /Stok tercatat[\s\S]{0,60}\+antrean/, "Delivery-only pending entry must tag Stok tercatat with +antrean");

// DailyHome onboarding step 3 reachable when products & pharmacies exist without deliveries
const step3Daily = renderToStaticMarkup(React.createElement(businessComponents.DailyHome, {
  data: { ...emptyData(), products: sampleData.products, pharmacies: sampleData.pharmacies }, pharmacyId: "", setPharmacyId: () => {}, openQuick: () => {}, openPharmacy: () => {}, navigate: () => {}, ui: ui.sharedUi, isOwner: true,
}));
assert.match(step3Daily, /Siapkan usaha Anda/, "Onboarding checklist must stay visible until first delivery exists");
assert.match(step3Daily, /Catat pengiriman pertama/, "Step 3 must remain reachable");
assert.match(step3Daily, /<ol class="onboarding-steps">[\s\S]*?<button[^>]*>[\s\S]*?Catat pengiriman<\/button>[\s\S]*?<\/ol>/, "Step 3 CTA button must render when products & pharmacies exist with zero deliveries");

// SupplierPaymentForm uses Autocomplete (visible required input, not hidden Combobox required trap)
const supPayHtml = renderToStaticMarkup(React.createElement(ui.SupplierPaymentForm, {
  data: { ...sampleData, products: [{ ...sampleData.products[0], supplier_name: "CV Herbal" }] }, clear: () => {}, onSave: async () => ({ ok: true }),
}));
assert.match(supPayHtml, /<input[^>]*required=""[^>]*aria-label="Pemasok"|<input[^>]*aria-label="Pemasok"[^>]*required=""/, "Freeform supplier autocomplete must put required directly on the visible input");
assert.doesNotMatch(supPayHtml, /hidden-input"[^>]*required/, "Freeform autocomplete must not render a required hidden input that blocks typing new suppliers");

// DailyHome onboarding checklist on empty workspace
const emptyDailyHtml = renderToStaticMarkup(React.createElement(businessComponents.DailyHome, {
  data: emptyData(), pharmacyId: "", setPharmacyId: () => {}, openQuick: () => {}, openPharmacy: () => {}, navigate: () => {}, ui: ui.sharedUi, isOwner: true,
}));
assert.match(emptyDailyHtml, /Siapkan usaha Anda/, "Empty business must display guided 3-step onboarding card");

// SaveConfirmation: WhatsApp button + Visit Chaining + Delivery stays Rp-free
const saleNotice = { state: "saved", receipt: dailyWorkflow.receiptReference("sale", { id: "s2" }, { savedAt: "2026-11-20T09:00:00Z" }) };
const saleConfirmHtml = renderToStaticMarkup(React.createElement(businessComponents.SaveConfirmation, {
  notice: saleNotice, data: sampleData, canEdit: true, onEdit: () => {}, onQuick: () => {}, onClose: () => {}, businessName: "FIFA Herbal",
}));
assert.match(saleConfirmHtml, /https:\/\/wa\.me\/6281211112222\?text=/, "Sale confirmation must link directly to pharmacy WhatsApp");
assert.match(saleConfirmHtml, /Salin nota/, "Sale confirmation must include clipboard copy button");
assert.match(saleConfirmHtml, /Lanjut pembayaran/, "Sale confirmation must chain directly to payment");

const delivNotice = { state: "saved", receipt: dailyWorkflow.receiptReference("delivery", { id: "d1" }, { savedAt: "2026-10-01T09:00:00Z" }) };
const delivConfirmHtml = renderToStaticMarkup(React.createElement(businessComponents.SaveConfirmation, {
  notice: delivNotice, data: sampleData, canEdit: true, onEdit: () => {}, onQuick: () => {}, onClose: () => {}, businessName: "FIFA Herbal",
}));
assert.doesNotMatch(delivConfirmHtml, /Rp/, "Delivery confirmation including WhatsApp URL must remain 100% Rp-free");
assert.match(delivConfirmHtml, /Lanjut penjualan/, "Delivery confirmation must chain to sale");

// SaleForm: Shelf-Count Mode defaults to active for new sales with stock, while edit/repair stay in direct sold mode
const saleFormHtml = renderToStaticMarkup(React.createElement(ui.SaleForm, { data: sampleData, defaultPharmacyId: "a1", clear: () => {}, onSave: async () => ({ ok: true }) }));
assert.match(saleFormHtml, /aria-pressed="true"[^>]*>Hitung dari sisa di rak<\/button>/, "SaleForm must default to Hitung dari sisa di rak for new sales");
assert.match(saleFormHtml, /Sisa di rak \(unit\)/, "SaleForm must render shelf count input by default when pharmacy has stock");
const saleEditHtml = renderToStaticMarkup(React.createElement(ui.SaleForm, { data: sampleData, edit: { ...sampleData.salesReports[0], report_id: sampleData.salesReports[0].id }, clear: () => {}, onSave: async () => ({ ok: true }) }));
assert.doesNotMatch(saleEditHtml, /Sisa di rak \(unit\)/, "Editing an existing sale must stay in direct quantity sold mode");

// PharmacyDetail: Pengiriman tab + clickable tel:, WhatsApp & Google Maps links
const detailHtml = renderToStaticMarkup(React.createElement(PharmacyDetail, { data: sampleData, pharmacyId: "a1", openQuick: () => {}, Table: ui.Table, Metric: ui.Metric }));
assert.match(detailHtml, />Pengiriman<\/button>/, "PharmacyDetail must include Pengiriman history tab");
assert.match(detailHtml, /href="tel:/, "PharmacyDetail must render clickable tel: link");
assert.match(detailHtml, /https:\/\/wa\.me\/6281211112222/, "PharmacyDetail must render clickable WhatsApp link");
assert.match(detailHtml, /https:\/\/www\.google\.com\/maps\/search/, "PharmacyDetail must render Google Maps link");

// CollectionsPage: aging column + overdue Jatuh tempo lewat badge
const collectionsHtml = renderToStaticMarkup(React.createElement(businessComponents.CollectionsPage, { data: sampleData, businessId: "b", run: async () => ({ ok: true }), ui: ui.sharedUi, openQuick: () => {}, businessName: "FIFA Herbal" }));
assert.match(collectionsHtml, /Umur/, "Collections table must display Umur aging column");
assert.match(collectionsHtml, /Jatuh tempo lewat/, "Collections must badge overdue agreedDue pharmacies");
assert.match(collectionsHtml, /18 hr/, "Collections must display FIFO aging days");

// Pharmacies read-only directory mode for staff
const staffPharmHtml = renderToStaticMarkup(React.createElement(ui.Pharmacies, { data: sampleData, run: () => {}, userId: "s", businessId: "b", openPharmacy: () => {}, canManage: false }));
assert.doesNotMatch(staffPharmHtml, /Tambah apotek/, "Staff pharmacy directory must not show owner Add button");
assert.match(staffPharmHtml, /0812-1111-2222/, "Staff pharmacy directory must expose pharmacy phone number");

// Inventory clickable pharmacy rows & InventoryMovements formatted dates + mobile cards
const invHtml = renderToStaticMarkup(React.createElement(ui.Inventory, { data: sampleData, openPharmacy: () => {} }));
assert.match(invHtml, /class="text-link">Apotek Sehat<\/button>/, "Inventory rows must open Detail apotek on click");
const movHtml = renderToStaticMarkup(React.createElement(ui.InventoryMovements, { data: sampleData, filters: { month: "2026-10", pharmacyId: "", productId: "" }, setFilters: () => {}, showCreator: true }));
assert.match(movHtml, /mobile-cards movements-table/, "InventoryMovements must enable mobile cards");
assert.match(movHtml, /1 Okt 2026/, "InventoryMovements must format Indonesian dates");

// Team: Profil usaha editable only for primary owner (business.owner_id === userId)
const primaryOwnerTeam = renderToStaticMarkup(React.createElement(ui.Team, { data: sampleData, run: () => {}, userId: "owner-1", userEmail: "o@test.id", businessId: "b1", business: { id: "b1", owner_id: "owner-1", name: "Usaha saya" }, onSaveBusinessName: async () => ({ ok: true }) }));
assert.match(primaryOwnerTeam, /Simpan nama usaha/, "Primary owner must be able to rename business");
const coOwnerTeam = renderToStaticMarkup(React.createElement(ui.Team, { data: sampleData, run: () => {}, userId: "owner-2", userEmail: "co@test.id", businessId: "b1", business: { id: "b1", owner_id: "owner-1", name: "FIFA Herbal" }, onSaveBusinessName: async () => ({ ok: true }) }));
assert.doesNotMatch(coOwnerTeam, /Simpan nama usaha/, "Co-owner without businesses.owner_id must see read-only business name matching RLS");

// Audit: human-readable auditDetails without [object Object] or raw snake_case keys
const formattedAudit = ui.auditDetails({ before: null, after: { pharmacy_id: "a1", amount: 160000, date: "2026-10-20", notes: "Lunas", next_followup: "2026-11-01", quantity: 3 }, document_id: "doc-1" }, sampleData);
assert.doesNotMatch(formattedAudit, /\[object Object\]/, "auditDetails must never print [object Object]");
assert.match(formattedAudit, /Apotek Sehat/, "auditDetails must resolve pharmacy_id to pharmacy name");
assert.match(formattedAudit, /160\.000/, "auditDetails must format Rp amounts");
assert.match(formattedAudit, /20 Okt 2026/, "auditDetails must format dates");
assert.match(formattedAudit, /Catatan: Lunas/, "auditDetails must translate notes key");
assert.match(formattedAudit, /Hubungi lagi: 1 Nov 2026/, "auditDetails must translate next_followup key");
assert.doesNotMatch(ui.auditDetails({ amount: "   ", after: [1, 2, 3] }, sampleData), /Rp\s*0/, "Whitespace amount must not format as Rp 0");

// Expanded friendlySupabaseError mappings
assert.match(ui.friendlySupabaseError({ message: "Product is already used and cannot be deleted." }), /sudah dipakai/);
assert.match(ui.friendlySupabaseError({ message: "Pharmacy is already used and cannot be deleted." }), /riwayat transaksi/);
assert.match(ui.friendlySupabaseError({ message: "Amount must be greater than zero." }), /lebih dari nol/);
assert.match(ui.friendlySupabaseError({ message: "Every product line needs a positive whole-number quantity." }), /bilangan bulat/);

console.log("UX workflow pure helpers & component integration tests passed");
