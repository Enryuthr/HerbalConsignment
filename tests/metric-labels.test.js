import { displayName } from "../src/locale.js";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { fileURLToPath } from "node:url";
import { build, transformSync } from "esbuild";
import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { serializeCsv } from "../src/csv.js";
import { Combobox } from "@base-ui/react/combobox";
import * as icons from "lucide-react";
import * as reports from "../src/reports.js";
import * as labels from "../src/metricLabels.js";

const source = readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8");
const detailSource = readFileSync(new URL("../src/PharmacyDetail.jsx", import.meta.url), "utf8").replace(/^import .*;\r?\n/gm, "").replace("export default function", "function");
const bindings = { displayName, React, useEffect, useId, useMemo, useRef, useState, Combobox, createPortal: (children) => children, document: { body: {} }, serializeCsv, ...icons, Map, Set, ...reports, ...labels };
const PharmacyDetail = runInNewContext(transformSync(`${detailSource}\nPharmacyDetail;`, { loader: "jsx" }).code, bindings);
const chartSource = readFileSync(new URL("../src/DashboardCharts.jsx", import.meta.url), "utf8").replace(/^import .*;\r?\n/gm, "").replace(/^export /gm, "");
const chartComponents = runInNewContext(transformSync(`${chartSource}\n({ DashboardTrend, DashboardRanking, dashboardMonthLabel });`, { loader: "jsx" }).code, bindings);
const downloads = [];
const code = source.slice(source.indexOf("const THEME_KEY"), source.lastIndexOf('createRoot(document'));
const ui = runInNewContext(transformSync(`${code}\ndownloadFile = (name, content) => downloads.push({ name, content });\n({ Dashboard, Finance, Reports, Inventory, InventoryMovements, Sales, Products, Pharmacies, Metric, Table, AppSidebar, Topbar, AuthScreen, Team, Audit, InventoryReturns, Payments, SupplierPayments, Expenses, ProductForm, PharmacyForm, DeliveryForm, SaleForm, InventoryReturnForm, PaymentForm, SupplierPaymentForm, ExpenseForm, TeamForm, friendlySupabaseError, movementTypeOptions, expenseCategoryOptions, teamRoleOptions, ownerTabs, exportCsv, exportMonthlyReport, pharmacyMoneyRows });`, { loader: "jsx" }).code, { ...bindings, ...chartComponents, PharmacyDetail, downloads });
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
for (const name of ["ProductForm", "PharmacyForm", "DeliveryForm", "SaleForm", "InventoryReturnForm", "PaymentForm", "SupplierPaymentForm", "ExpenseForm", "TeamForm", "AppSidebar", "AuthScreen"]) {
  pages[name] = renderToStaticMarkup(React.createElement(ui[name], props));
}
assert.deepEqual(Array.from(ui.movementTypeOptions, (row) => row.id), ["all", "Delivery", "Sale", "Return"]);
assert.deepEqual(Array.from(ui.expenseCategoryOptions, (row) => row.id), ["Gasoline", "Hospitality", "Food & Drink"]);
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
assert.match(pages.AppSidebar, /Riwayat aktivitas/);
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
assert.match(pages.Reports, /Pembayaran dikurangi HPP \(Rp\)/);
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
assert.match(pharmacyProfitHtml, /data-label="Keuntungan \(Rp\)">Rp\s*14\.000<\/td>/);
const chartDisclosures = [...pages.Dashboard.matchAll(/<details class="panel dashboard-chart"[^>]*>/g)].map((match) => match[0]);
assert.equal(chartDisclosures.length, 9, "All charts remain available as compact disclosures");
assert.ok(chartDisclosures.every((tag) => !/\bopen\b/.test(tag)), "Charts start collapsed");
assert.equal((pages.Dashboard.match(/<details class="metric-breakdown">/g) || []).length, 6, "Headline values stay visible with details collapsed");
assert.match(pages.Dashboard, /<details class="panel attention-panel dashboard-stock-queues"[^>]*><summary/);
assert.doesNotMatch(pages.Finance, /metric-breakdown/, "Other report cards keep their existing layout");
assert.equal((pages.Dashboard.match(/<article class="metric /g) || []).length, 6);
assert.equal((pages.Dashboard.match(/<svg[^>]*role="group"/g) || []).length, 4);
assert.equal((pages.Dashboard.match(/class="chart-point"/g) || []).length, 24, "Every trend has six calendar-month points");
assert.doesNotMatch(pages.Dashboard, /Analisis ringkasan|NaN|Infinity/);
assert.match(pages.Dashboard, /Kredit \/ kelebihan pembayaran/);
assert.match(pages.Dashboard, /data-label="Keuntungan \(Rp\)">Rp\s*0<\/td>/, "Months without activity remain visible in chart details");
for (const state of [{ loading: true }, { loadError: "Offline" }]) {
  const unavailable = renderToStaticMarkup(React.createElement(ui.Dashboard, { ...props, ...state }));
  assert.doesNotMatch(unavailable, /dashboard-summary|dashboard-chart-grid|Rp/);
  assert.match(unavailable, /role="status"/);
}
assert.equal(reports.paymentResultingBalance(34000, 20000, 20000), 34000);
assert.equal(reports.paymentResultingBalance(34000, 60000, 20000), -6000);
assert.match(source, /Pembayaran melebihi sisa tagihan\. Kelebihan tetap diperbolehkan\./);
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

