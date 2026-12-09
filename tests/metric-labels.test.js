import { displayName, formatDisplayDate, shiftMonth } from "../src/locale.js";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { fileURLToPath } from "node:url";
import { build, transformSync } from "esbuild";
import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { serializeCsv } from "../src/csv.js";
import { Combobox } from "@base-ui/react/combobox";
import { Autocomplete } from "@base-ui/react/autocomplete";
import * as icons from "lucide-react";
import * as reports from "../src/reports.js";
import * as labels from "../src/metricLabels.js";
import * as operations from "../src/operations.js";
import * as dailyWorkflow from "../src/dailyWorkflow.js";
import * as whatsapp from "../src/whatsapp.js";
import { resolveTabRoute } from "../src/navigation.js";

const source = readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8");
const detailSource = readFileSync(new URL("../src/PharmacyDetail.jsx", import.meta.url), "utf8").replace(/^import .*;\r?\n/gm, "").replace("export default function", "function");
const bindings = { displayName, formatDisplayDate, shiftMonth, React, useEffect, useId, useMemo, useRef, useState, Combobox, Autocomplete, createPortal: (children) => children, document: { body: {} }, serializeCsv, ...icons, Map, Set, ...reports, ...labels, ...dailyWorkflow, ...whatsapp, resolveTabRoute };
const PharmacyDetail = runInNewContext(transformSync(`${detailSource}\nPharmacyDetail;`, { loader: "jsx" }).code, bindings);
const chartSource = readFileSync(new URL("../src/DashboardCharts.jsx", import.meta.url), "utf8").replace(/^import .*;\r?\n/gm, "").replace(/^export /gm, "");
const chartComponents = runInNewContext(transformSync(`${chartSource}\n({ DashboardTrend, DashboardRanking, dashboardMonthLabel });`, { loader: "jsx" }).code, bindings);
const businessSource = readFileSync(new URL("../src/BusinessTools.jsx", import.meta.url), "utf8").replace(/^import .*;\r?\n/gm, "").replace(/^export /gm, "");
const businessComponents = runInNewContext(transformSync(`${businessSource}\n({ DailyHome, OwnerControls, StockCheckPanel, BatchExpiryPanel, MonthlyReviewPanel, CollectionsPage, SaveConfirmation, StockSpendingLimit });`, { loader: "jsx" }).code, { ...bindings, ...operations, ...chartComponents, today: () => "2026-09-15" });
const downloads = [];
const code = source.slice(source.indexOf("const THEME_KEY"), source.lastIndexOf('createRoot(document'));
const ui = runInNewContext(transformSync(`${code}\ndownloadFile = (name, content) => downloads.push({ name, content });\n({ Dashboard, Finance, Reports, Inventory, InventoryMovements, Sales, Products, Pharmacies, Metric, Table, AppSidebar, Topbar, AuthScreen, Team, Audit, InventoryReturns, Payments, SupplierPayments, Expenses, ProductForm, PharmacyForm, DeliveryForm, SaleForm, InventoryReturnForm, PaymentForm, SupplierPaymentForm, ExpenseForm, TeamForm, friendlySupabaseError, movementTypeOptions, expenseCategoryOptions, teamRoleOptions, ownerTabs, sharedUi, exportCsv, exportMonthlyReport, pharmacyMoneyRows });`, { loader: "jsx" }).code, { ...bindings, ...chartComponents, ...businessComponents, PharmacyDetail, downloads });
const data = reports.emptyData();
data.products = [{ id: "p", code: "P001", name: "Produk herbal contoh dengan nama yang panjang", purchase_price: 10000, selling_price: 18000 }];
data.pharmacies = [{ id: "a", code: "A001", name: "Apotek contoh dengan nama yang cukup panjang" }];
data.deliveryBatches = [{ id: "d", code: "D001", date: "2026-08-01", pharmacy_id: "a" }];
data.deliveryItems = [{ id: "di", batch_id: "d", product_id: "p", quantity_sent: 20, purchase_price: 10000 }];
data.salesReports = [{ id: "s", code: "S001", date: "2026-09-02", pharmacy_id: "a" }];
data.salesItems = [{ id: "si", report_id: "s", product_id: "p", quantity_sold: 3, purchase_price: 10000, selling_price: 18000 }];
data.payments = [{ id: "pay", code: "PAY001", pharmacy_id: "a", date: "2026-08-15", amount_paid: 60000 }];
data.inventoryReturns = [{ id: "r", code: "R001", pharmacy_id: "a", product_id: "p", date: "2026-09-03", quantity_returned: 1, purchase_price: 10000, reason: "damaged" }];
data.expenses = [{ id: "e", code: "E001", date: "2026-09-04", amount: 5000, category: "Gasoline" }];
const filters = { month: "2026-09" };
const t = reports.totals(data, filters);
assert.equal(t.gross_profit, 24000);
assert.equal(t.profit, 9000);
assert.equal(t.paid, 0);
assert.equal(t.cash_earned, -35000);
assert.equal(t.unpaid, -6000);
const stock = reports.stockReportRows(data, filters);
const balance = reports.balanceReportRows(data, filters);
const pharmacy = ui.pharmacyMoneyRows(balance, stock);
assert.equal(pharmacy[0].paid, 0);
assert.equal(pharmacy[0].cash_earned, -30000);
const noop = () => {};
const props = { user: { email: "contoh@example.test" }, tabs: ui.ownerTabs, activeTab: "Dashboard", setActiveTab: noop, setInsight: noop, clear: noop, onSave: noop, theme: "light", toggleTheme: noop, data, filters, setFilters: noop, insight: "topNetMargin", setInsight: noop, openQuick: noop, openPharmacy: noop, run: noop, userId: "owner", businessId: "b", canDelete: true };
const pages = Object.fromEntries(["Dashboard", "Finance", "Reports", "Inventory", "InventoryMovements", "Sales", "Products", "Pharmacies", "Team", "Audit", "InventoryReturns", "Payments", "SupplierPayments", "Expenses"].map((name) => [name, renderToStaticMarkup(React.createElement(ui[name], props))]));
pages.PharmacyDetail = renderToStaticMarkup(React.createElement(PharmacyDetail, { ...props, pharmacyId: "a", Table: ui.Table, Metric: ui.Metric }));
pages.DailyHome = renderToStaticMarkup(React.createElement(businessComponents.DailyHome, { ...props, pharmacyId: "a", setPharmacyId: noop, navigate: noop, ui: ui.sharedUi }));
pages.OwnerControls = renderToStaticMarkup(React.createElement(businessComponents.OwnerControls, { ...props, ui: ui.sharedUi }));
pages.CollectionsPage = renderToStaticMarkup(React.createElement(businessComponents.CollectionsPage, { ...props, ui: ui.sharedUi }));
assert.match(pages.DailyHome, /aria-label="Apotek"/);
assert.deepEqual([...pages.DailyHome.matchAll(/>Catat (pengiriman|penjualan|pembayaran)</g)].map((match) => match[1]), ["pengiriman", "penjualan", "pembayaran"], "Mulai must expose all three daily recording tasks in workflow order");
assert.doesNotMatch(pages.DailyHome, /Bantuan|Apotek terakhir diingat/);
const paymentHistory = renderToStaticMarkup(React.createElement(ui.Payments, { ...props, filters: { month: "2026-08" } }));
assert.match(paymentHistory, /60\.000/);
assert.match(paymentHistory, /<summary>15 Agu 2026 · Rincian<\/summary>/, "The date and an explicit details action remain visible");
const paymentDetails = paymentHistory.match(/<details class="record-details">[\s\S]*?<\/details>/)?.[0] || "";
assert.match(paymentDetails, /PAY001/);
assert.match(paymentDetails, /Ubah PAY001/);
assert.match(paymentDetails, /Batalkan PAY001/, "Correction actions stay inside details");
assert.doesNotMatch(paymentHistory.replace(paymentDetails, ""), /Ubah PAY001|Batalkan PAY001/, "Collapsed history keeps correction controls out of the main row");
assert.doesNotMatch(paymentHistory, /<h3>Catatan pembayaran<\/h3>/);
assert.match(paymentHistory, /Dicatat oleh/);
assert.doesNotMatch(renderToStaticMarkup(React.createElement(ui.Payments, { ...props, filters: { month: "2026-08" }, canDelete: false })), /Dicatat oleh|Ubah PAY001|Batalkan PAY001/, "The compact view preserves staff permissions");
const receiptNotice = { state: "saved", receipt: dailyWorkflow.receiptReference("sale", { id: "s" }, { savedAt: "2026-11-02T03:05:00Z" }) };
const receiptProps = { notice: receiptNotice, data, onEdit: noop, onClose: noop };
const receiptHtml = renderToStaticMarkup(React.createElement(businessComponents.SaveConfirmation, { ...receiptProps, canEdit: true }));
assert.match(receiptHtml, /Tersimpan di server/);
assert.match(receiptHtml, /54\.000/);
assert.match(receiptHtml, /WIB/);
assert.match(receiptHtml, /Lihat catatan/);
assert.match(receiptHtml, /Perbaiki catatan/);
assert.doesNotMatch(renderToStaticMarkup(React.createElement(businessComponents.SaveConfirmation, { ...receiptProps, canEdit: false })), /Perbaiki catatan/);
assert.doesNotMatch(renderToStaticMarkup(React.createElement(businessComponents.SaveConfirmation, { ...receiptProps, notice: { ...receiptNotice, state: "pending", text: "Menunggu koneksi" } })), /54\.000/);
assert.doesNotMatch(renderToStaticMarkup(React.createElement(businessComponents.SaveConfirmation, { ...receiptProps, notice: { ...receiptNotice, awaitingRefresh: true, text: "Tersimpan. Perbarui data." } })), /54\.000/, "A failed refresh must not turn a cached pre-edit amount into the new receipt");
const deliveryNotice = { state: "saved", receipt: dailyWorkflow.receiptReference("delivery", { id: "d" }, { savedAt: "2026-11-03T04:00:00Z" }) };
const deliveryReceiptHtml = renderToStaticMarkup(React.createElement(businessComponents.SaveConfirmation, { ...receiptProps, notice: deliveryNotice, canEdit: true }));
assert.match(deliveryReceiptHtml, /Pengiriman · Apotek contoh/);
assert.match(deliveryReceiptHtml, /20 unit dikirim/);
assert.match(deliveryReceiptHtml.slice(0, deliveryReceiptHtml.indexOf("<details")), /Produk herbal contoh dengan nama yang panjang/, "Delivered products are immediately visible in the confirmation");
assert.doesNotMatch(deliveryReceiptHtml, /Rp/, "Delivery quantities must not be rendered as money");
assert.match(deliveryReceiptHtml, /Perbaiki catatan/);
assert.doesNotMatch(renderToStaticMarkup(React.createElement(businessComponents.SaveConfirmation, { ...receiptProps, notice: deliveryNotice, canEdit: false })), /Perbaiki catatan/);
for (const incompleteNotice of [{ ...deliveryNotice, state: "pending" }, { ...deliveryNotice, awaitingRefresh: true }]) {
  assert.doesNotMatch(renderToStaticMarkup(React.createElement(businessComponents.SaveConfirmation, { ...receiptProps, notice: incompleteNotice })), /20 unit dikirim|Produk herbal contoh/, "Queued or stale delivery data must not appear confirmed");
}
assert.match(pages.OwnerControls, /Catat hasil hitung fisik/);
assert.match(pages.OwnerControls, /tanggal kedaluwarsa terdekat lebih dulu/);
assert.match(pages.OwnerControls, /belum memiliki tanggal kedaluwarsa/);
assert.match(pages.CollectionsPage, /Belum disepakati/);
for (const name of ["ProductForm", "PharmacyForm", "DeliveryForm", "SaleForm", "InventoryReturnForm", "PaymentForm", "SupplierPaymentForm", "ExpenseForm", "TeamForm", "AppSidebar", "AuthScreen"]) {
  pages[name] = renderToStaticMarkup(React.createElement(ui[name], props));
}
assert.deepEqual(Array.from(ui.movementTypeOptions, (row) => row.id), ["all", "Delivery", "Sale", "Return"]);
assert.deepEqual(Array.from(ui.expenseCategoryOptions, (row) => row.id), ["Gasoline", "Hospitality", "Food & Drink", "Shipping", "Packaging", "Operations"]);
assert.equal(ui.expenseCategoryOptions[0].name, "Bahan bakar");
assert.equal(ui.teamRoleOptions[0].id, "salesperson");
assert.equal(displayName("owner"), "Pemilik");
assert.equal(displayName("damaged"), "Rusak");
assert.equal(displayName("Nama produk pengguna"), "Nama produk pengguna");
assert.equal(labels.balanceLabel({}), "Sisa tagihan (Rp)");
assert.equal(labels.balanceLabel({ startDate: "2026-09-01" }), "Selisih penjualan & pembayaran (Rp)");
assert.equal(ui.friendlySupabaseError({ code: "invalid_credentials", message: "Invalid login credentials" }), "Email atau kata sandi tidak sesuai.");
assert.match(ui.friendlySupabaseError({ message: "Failed to fetch" }), /Koneksi gagal/);
assert.match(ui.friendlySupabaseError({ message: "Only 7 item(s) are available to return." }), /Hanya 7 unit/);
assert.match(ui.friendlySupabaseError({ message: "Stock would become negative on the transaction date." }), /stok negatif pada tanggal/);
assert.match(pages.AuthScreen, /Kata sandi/);
assert.match(pages.AppSidebar, /Tim &amp; Aktivitas/);
assert.match(pages.ProductForm, /Harga beli/);
assert.doesNotMatch(Object.values(pages).join("\n"), /Add product|Record sale|Sales revenue|Sign in|Quantity \(units\)|Choose pharmacy|All pages|No matching records/);
assert.match(pages.Sales, /class="numeric">Nilai penjualan \(Rp\)/);
assert.match(pages.Inventory, /data-label="Sisa stok \(unit\)"/);
assert.doesNotMatch(pages.Dashboard, /Stok negatif/);
const negativeData = {
  ...data,
  products: [...data.products, { id: "negative", code: "P002", name: "Produk negatif legacy", purchase_price: 10000, selling_price: 18000 }],
  deliveryItems: [...data.deliveryItems, { id: "di-negative", batch_id: "d", product_id: "negative", quantity_sent: 1, purchase_price: 10000 }],
  salesItems: [...data.salesItems, { id: "si-negative", report_id: "s", product_id: "negative", quantity_sold: 2, purchase_price: 10000, selling_price: 18000 }],
};
assert.doesNotMatch(renderToStaticMarkup(React.createElement(ui.Inventory, { data: negativeData })), /Produk negatif legacy/);
assert.match(pages.Finance, /bukan bukti uang dibayarkan/);
const stockLimitAmount = /class="stock-limit-result" role="status"><strong>Rp\s*60\.000<\/strong>/;
assert.match(pages.Finance, /Batas bayar stok sebelum cicilan/);
assert.match(pages.Finance, stockLimitAmount, "Show the estimate without requesting manual cash values");
assert.match(pages.Finance, /Rata-rata setoran bulanan dikurangi pengeluaran bulanan tertinggi/);
assert.doesNotMatch(pages.Finance, /Kalkulator kas usaha|Rencana pembayaran|Sisa kas setelah belanja/);
const filteredFinance = renderToStaticMarkup(React.createElement(ui.Finance, { ...props, scope: "owner:b", filters: { month: "2026-08", pharmacyId: "a" } }));
assert.match(filteredFinance, /September 2026 · Seluruh usaha/);
assert.match(filteredFinance, stockLimitAmount, "The current company limit is independent of the ledger filters");
assert.match(filteredFinance, /<details><summary[^>]+><span>Atur cicilan<\/span><\/summary><form class="stock-limit-settings"/, "Loan settings are collapsed by default");
const loadingFinance = renderToStaticMarkup(React.createElement(ui.Finance, { ...props, stockHistoryReady: false }));
assert.match(loadingFinance, /Riwayat kas belum tersedia/);
assert.doesNotMatch(loadingFinance, stockLimitAmount);
assert.match(pages.Reports, /Pembayaran dikurangi HPP \(Rp\)/);
assert.match(pages.Reports, /Pendapatan penjualan periode ini \(Rp\)/);
assert.match(pages.Reports, /data-label="Pendapatan penjualan hingga akhir bulan \(Rp\)"/);
const separatedCredits = {
  ...data,
  pharmacies: [...data.pharmacies, { id: "b", name: "Apotek B" }],
  salesReports: [...data.salesReports, { id: "s-b", date: "2026-09-02", pharmacy_id: "b" }],
  salesItems: [...data.salesItems, { id: "si-b", report_id: "s-b", product_id: "p", quantity_sold: 1, selling_price: 4000, purchase_price: 1000 }],
};
for (const name of ["Finance", "Reports"]) {
  const markup = renderToStaticMarkup(React.createElement(ui[name], { ...props, data: separatedCredits }));
  const cards = [...markup.matchAll(/<article class="metric [\s\S]*?<\/article>/g)].map((match) => match[0]);
  assert.match(cards.find((card) => card.includes("Tagihan belum dibayar")), /Rp\s*4\.000/);
  assert.match(cards.find((card) => card.includes("Kredit pelanggan")), /Rp\s*6\.000/);
}
const debtHtml = renderToStaticMarkup(React.createElement(ui.Dashboard, { ...props, data: separatedCredits }));
const debtCard = [...debtHtml.matchAll(/<article class="metric [\s\S]*?<\/article>/g)].find((match) => match[0].includes("outstanding-list"))[0];
assert.match(debtCard, /<details class="metric-breakdown">\s*<summary>/);
assert.match(debtCard, /1 apotek/);
assert.match(debtCard, /<button[^>]*><span>Apotek B<\/span><span>Rp\s*4\.000<\/span><\/button>/);
assert.doesNotMatch(debtCard, /Apotek contoh/, "A pharmacy with a credit does not appear among unpaid pharmacies");
assert.match(pages.Dashboard, /Tidak ada tagihan\./);
assert.match(pages.Dashboard, /Belum dikurangi pengeluaran usaha bersama/);
const monthlyProfitHtml = renderToStaticMarkup(React.createElement(ui.Dashboard, { ...props, insight: "monthlyProfit" }));
assert.match(monthlyProfitHtml, /Keuntungan penjualan bulanan \(Rp\)/);
assert.match(monthlyProfitHtml, /Rincian keuntungan per bulan/);
assert.match(monthlyProfitHtml, /data-label="HPP \(Rp\)"/);
assert.match(monthlyProfitHtml, /data-label="Keuntungan \(Rp\)">Rp\s*9\.000<\/td>/);
const lossHtml = renderToStaticMarkup(React.createElement(ui.Dashboard, { ...props, insight: "monthlyProfit", data: { ...data, expenses: [{ ...data.expenses[0], amount: 30000 }] } }));
assert.match(lossHtml, /data-label="Keuntungan \(Rp\)">-Rp\s*16\.000<\/td>/);
assert.match(lossHtml, /chart-dot chart-negative/);
const pharmacyProfitHtml = renderToStaticMarkup(React.createElement(ui.Dashboard, { ...props, insight: "monthlyProfit", filters: { ...filters, pharmacyId: "a" } }));
assert.match(pharmacyProfitHtml, /Pengeluaran usaha bersama belum dialokasikan ke apotek/);
assert.match(pharmacyProfitHtml, /data-label="Pengeluaran \(Rp\)">Belum dialokasikan<\/td>/);
assert.match(pharmacyProfitHtml, /<span class="metric-status">Belum dialokasikan<\/span>/, "An unallocated expense reads as a status in the summary card");
assert.match(pharmacyProfitHtml, /data-label="Keuntungan \(Rp\)">Rp\s*14\.000<\/td>/);
const analyticsTabs = [...pages.Dashboard.matchAll(/role="tab" id="dashboard-([a-z-]+)-tab"/g)].map((match) => match[1]);
assert.deepEqual(analyticsTabs, ["sales", "profit", "cash", "stock", "average", "products", "product-profit", "pharmacies", "outstanding", "expenses"], "All 9 charts and Rata-rata bulanan remain directly accessible in the unified analytics explorer");
assert.equal((pages.Dashboard.match(/<details class="panel dashboard-chart"/g) || []).length, 0, "Charts no longer clump into 9 separate collapsed disclosure cards");
const averageHtml = renderToStaticMarkup(React.createElement(ui.Dashboard, { ...props, insight: "average" }));
assert.match(averageHtml, /<h3[^>]*>Rata-rata bulanan<\/h3>/);
assert.match(averageHtml, /dashboard-average-values/);
assert.equal((pages.Dashboard.match(/<details class="metric-breakdown">/g) || []).length, 6, "Headline values stay visible in the six tappable cards");
assert.match(pages.Dashboard, /<section class="panel dashboard-stock-watch[^"]*" aria-label="Perhatian stok">/);
assert.match(pages.Dashboard, /<details class="panel attention-panel dashboard-stock-queues"[^>]*><summary/);
assert.match(pages.Dashboard, /Stok 3 bulan ke atas<\/h3><small class="muted">Kiriman Juni 2026<\/small><\/div><span class="chart-period" aria-live="polite">0 unit<\/span>/);
const agedDashboard = renderToStaticMarkup(React.createElement(ui.Dashboard, {
  ...props, filters: { month: "2025-06" }, data: { ...data, deliveryBatches: [{ ...data.deliveryBatches[0], date: "2025-03-31" }] },
}));
const agingPanel = agedDashboard.match(/<details class="panel dashboard-aged-stock"[^>]*>[\s\S]*?<\/details>/)?.[0] || "";
assert.match(agingPanel, /Stok 3 bulan ke atas<\/h3><\/div><span class="chart-period aged-stock-total" aria-live="polite"><span class="aged-stock-total-part">20 unit<\/span><span class="aged-stock-sep" aria-hidden="true">·<\/span><span class="aged-stock-total-part">Rp\s*200\.000<\/span><\/span>/);
assert.match(agingPanel, /aria-pressed="true">Per produk<\/button>/);
assert.match(agingPanel, /aria-pressed="false">Per apotek<\/button>/);
assert.match(agingPanel, /<label>Bulan pengiriman<select><option value="" selected="">Semua bulan<\/option><option value="2025-03">Maret 2025<\/option>/);
assert.match(agingPanel, /<label>Urutkan<select><option value="highest" selected="">Unit terbanyak<\/option><option value="lowest">Unit tersedikit<\/option><option value="value_highest">Nilai tertinggi<\/option><option value="value_lowest">Nilai terendah<\/option><option value="name">Nama A–Z<\/option>/);
assert.match(agingPanel, /<strong>Produk herbal contoh dengan nama yang panjang<\/strong><span class="aged-stock-row-meta"><span class="aged-stock-row-units">20 unit<\/span><span class="aged-stock-row-values"><strong class="aged-stock-row-modal">Rp\s*200\.000<\/strong><small class="aged-stock-row-selling">Jual Rp\s*360\.000<\/small><\/span><\/span>/);
assert.match(agingPanel, /<time class="aged-stock-date" datetime="2025-03-31"/i);
assert.match(agingPanel, /<button type="button" class="text-link">Apotek contoh dengan nama yang cukup panjang<\/button>/);
assert.doesNotMatch(agingPanel.split(">")[0], /\bopen\b/, "Keep the dashboard compact with aged-stock details collapsed");
const juneDashboard = renderToStaticMarkup(React.createElement(ui.Dashboard, {
  ...props, filters: { month: "2026-11" },
  data: { ...data,
    deliveryBatches: [{ ...data.deliveryBatches[0], date: "2026-06-15" }, { ...data.deliveryBatches[0], id: "later", date: "2026-07-15" }],
    deliveryItems: [...data.deliveryItems, { ...data.deliveryItems[0], id: "later-item", batch_id: "later", quantity_sent: 7 }],
  },
}));
const juneAgingPanel = juneDashboard.match(/<details class="panel dashboard-aged-stock"[^>]*>[\s\S]*?<\/details>/)?.[0] || "";
assert.match(juneAgingPanel, /Kiriman Juni 2026<\/small><\/div><span class="chart-period aged-stock-total" aria-live="polite"><span class="aged-stock-total-part">16 unit<\/span><span class="aged-stock-sep" aria-hidden="true">·<\/span><span class="aged-stock-total-part">Rp\s*160\.000<\/span><\/span>/, "The default total is June stock remaining after sales and returns, excluding July shipments");
assert.match(juneAgingPanel, /<option value="2026-06" selected="">Juni 2026<\/option><option value="2026-07">Juli 2026<\/option>/);
assert.match(juneAgingPanel, /data-label="Sisa stok lama \(unit\)">16<\/td>/, "The summary and details show the same remaining units");
assert.doesNotMatch(pages.Finance, /metric-breakdown/, "Other report cards keep their existing layout");
assert.equal((pages.Dashboard.match(/<article class="metric /g) || []).length, 6);
assert.match(pages.Dashboard, /<small class="metric-caption">0 pengiriman · 0 unit<br\/><b>Rp\s*0<\/b> harga beli<\/small>/);
const deliveryMonthDashboard = renderToStaticMarkup(React.createElement(ui.Dashboard, { ...props, filters: { month: "2026-08", pharmacyId: "a" } }));
assert.match(deliveryMonthDashboard, /<small class="metric-caption">1 pengiriman · 20 unit<br\/><b>Rp\s*200\.000<\/b> harga beli<\/small><\/summary>/, "The shipment summary is visible before opening stock details");
let totalTrendPoints = 0;
for (const trendId of ["sales", "profit", "cash", "stock"]) {
  const trendPage = renderToStaticMarkup(React.createElement(ui.Dashboard, { ...props, insight: trendId }));
  assert.equal((trendPage.match(/<svg[^>]*role="group"/g) || []).length, 1, `${trendId} trend renders its SVG chart`);
  const points = (trendPage.match(/class="chart-point"/g) || []).length;
  assert.equal(points, 6, `${trendId} trend has six calendar-month points`);
  totalTrendPoints += points;
}
assert.equal(totalTrendPoints, 24, "All four trends cover six calendar-month points each");
assert.doesNotMatch(pages.Dashboard, /Analisis ringkasan|NaN|Infinity/);
assert.match(pages.Dashboard, /Kredit \/ kelebihan pembayaran/);
assert.match(monthlyProfitHtml, /data-label="Keuntungan \(Rp\)">Rp\s*0<\/td>/, "Months without activity remain visible in chart details");
for (const state of [{ loading: true }, { loadError: "Offline" }]) {
  const unavailable = renderToStaticMarkup(React.createElement(ui.Dashboard, { ...props, ...state }));
  assert.doesNotMatch(unavailable, /dashboard-summary|dashboard-analytics|dashboard-stock-watch|dashboard-chart-grid|Rp/);
  assert.match(unavailable, /role="status"/);
}
assert.equal(reports.paymentResultingBalance(34000, 20000, 20000), 34000);
assert.equal(reports.paymentResultingBalance(34000, 60000, 20000), -6000);
assert.match(source, /resultingBalance < 0 \? "Kredit pelanggan setelah disimpan"/, "Overpayment is explained as credit in the payment preview");
for (const f of [filters, {}, { startDate: "2026-09-01", endDate: "2026-09-09" }]) {
  ui.exportCsv("stock-report", stock, Object.keys(stock[0]).filter((key) => !key.endsWith("_id")), f);
  ui.exportCsv("balance-report", balance, ["pharmacy", "omzet", "paid", "balance"], f);
  ui.exportMonthlyReport(f, [["Pendapatan penjualan (Rp)", t.omzet]], stock, pharmacy);
}
assert.match(downloads[1].content, /Pendapatan penjualan \(Rp; seluruh catatan sampai 2026-09\)/);
assert.match(downloads[1].content, /Pembayaran diterima \(Rp; 2026-09\)/);
assert.match(downloads[1].content, /negatif = kelebihan pembayaran/);
assert.match(downloads[2].content, /Pembayaran dikurangi HPP \(Rp\)/);
assert.match(downloads[5].content, /Seluruh periode/);
assert.match(downloads[8].content, /2026-09-01 sampai 2026-09-09/);
assert.doesNotMatch(downloads.map((d) => d.content).join("\n"), /Cash earned|Monthly capital sent|Gross profit|Unpaid balance/);
if (process.argv.includes("--render")) {
  mkdirSync("outputs/indonesian-preview", { recursive: true });
  const css = readdirSync("dist/assets").filter((file) => file.endsWith(".css")).map((file) => readFileSync(`dist/assets/${file}`, "utf8")).join("\n");
  for (const [name, html] of Object.entries(pages)) writeFileSync(`outputs/indonesian-preview/${name}.html`, `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style></head><body><div class="app"><aside class="sidebar">Data contoh</aside><main class="content"><h1>${name} — pemeriksaan tampilan</h1>${html}</main></div></body></html>`);
  downloads.forEach((d, i) => writeFileSync(`outputs/indonesian-preview/${i}-${d.name}`, d.content));
  // Interactive preview uses real components and synthetic records, with no backend access.
  const preview = source
    .replace('import { hasSupabaseConfig, supabase } from "./supabase.js";', 'const hasSupabaseConfig = false; const supabase = { auth: { signOut: async () => {} } };')
    .replace('import { deleteMasterRecord, saveDelivery, saveInventoryReturn, saveMasterRecord, saveMoneyRecord, saveSale, voidDocument } from "./data.js";', 'const previewWrite = async () => ({ ok: false, error: new Error("Pratinjau saja") }); const deleteMasterRecord = previewWrite, saveDelivery = previewWrite, saveInventoryReturn = previewWrite, saveMasterRecord = previewWrite, saveMoneyRecord = previewWrite, saveSale = previewWrite, voidDocument = previewWrite;')
    .replace('createRoot(document.getElementById("root")).render(<App />);', `
const previewData = ${JSON.stringify(data)};
function Preview() {
  const [page, setPage] = useState("Dashboard");
  const [filters, setFilters] = useState({ month: "2026-09" });
  const [insight, setInsight] = useState("topNetMargin");
  const [theme, setTheme] = useState("light");
  const [pharmacyId, setPharmacyId] = useState("");
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  const noop = () => {};
  const pages = { Dashboard, Products, Pharmacies, Inventory, Movements: InventoryMovements, Deliveries, Sales, Returns: InventoryReturns, Payments, SupplierPayments, Expenses, Finance, Reports, Team, Audit };
  const Component = pages[page];
  const props = { data: previewData, filters, setFilters, insight, setInsight, userId: "owner", userEmail: "contoh@example.test", businessId: "b", canDelete: true, showCreator: true, openPharmacy: setPharmacyId, openQuick: setPage, run: async () => ({ ok: false, error: new Error("Pratinjau saja; data tidak disimpan.") }) };
  return <div className="app"><AppSidebar user={{ email: "contoh@example.test" }} tabs={ownerTabs} activeTab={page} setActiveTab={setPage} /><main className="content" id="workspace" tabIndex={-1}><Topbar activeTab={page} hasData theme={theme} toggleTheme={() => setTheme(theme === "light" ? "dark" : "light")} /><p className="muted">Pratinjau Bahasa Indonesia menggunakan data contoh.</p><Component {...props} />{pharmacyId && <Dialog title="Detail apotek" open onClose={() => setPharmacyId("")}><PharmacyDetail {...props} pharmacyId={pharmacyId} Table={Table} Metric={Metric} /></Dialog>}</main></div>;
}
createRoot(document.getElementById("root")).render(<Preview />);`);
  await build({ stdin: { contents: preview, resolveDir: fileURLToPath(new URL("../src", import.meta.url)), loader: "jsx" }, bundle: true, format: "esm", platform: "browser", outfile: "outputs/indonesian-preview/preview.js", loader: { ".css": "empty" }, define: { "process.env.NODE_ENV": '"production"' } });
  writeFileSync("outputs/indonesian-preview/preview.js", readFileSync("outputs/indonesian-preview/preview.js", "utf8").replace(/[ \t]+$/gm, ""));
  writeFileSync("outputs/indonesian-preview/preview.css", css);
  writeFileSync("outputs/indonesian-preview/index.html", '<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Pratinjau Bahasa Indonesia</title><link rel="stylesheet" href="preview.css"></head><body><div id="root"></div><script type="module" src="preview.js"></script></body></html>');
}
console.log("Metric definitions, exports, numeric alignment and server rendering passed");

