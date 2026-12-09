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
import { resolveTabRoute } from "../src/navigation.js";
import * as motion from "../src/motion.js";

const { dashboardOverview, emptyData, groupAgedStock, totals } = reports;

// 1. Per-lot historical purchase valuation, selling valuation, total stock share, and delivery-month scoping
const valuationData = {
  ...emptyData(),
  products: [
    // Low price, high units
    { id: "tea", code: "P001", name: "Teh Jati Cina", purchase_price: 12000, selling_price: 20000 },
    // High price, fewer units
    { id: "kutuk", code: "P002", name: "Kutuk Premium", purchase_price: 85000, selling_price: 120000 },
  ],
  pharmacies: [
    { id: "a", code: "A001", name: "Apotek Alfa" },
    { id: "b", code: "A002", name: "Apotek Beta" },
  ],
  deliveryBatches: [
    // June aged batches (historical purchase_price differs from catalog!)
    { id: "b-june-a", date: "2026-06-10", pharmacy_id: "a" },
    { id: "b-june-b", date: "2026-06-15", pharmacy_id: "b" },
    // August aged batch (different historical purchase_price for tea!)
    { id: "b-aug-a", date: "2026-08-20", pharmacy_id: "a" },
    // October fresh batch (< 3 months old as of 2026-11-30)
    { id: "b-oct-a", date: "2026-10-15", pharmacy_id: "a" },
  ],
  deliveryItems: [
    // June Apotek A: 14 tea @ historical Rp 10.000 (4 sold -> 10 remain => modal 100.000, selling 200.000)
    { id: "di-1", batch_id: "b-june-a", product_id: "tea", quantity_sent: 14, purchase_price: 10000 },
    // June Apotek A: 3 kutuk @ historical Rp 80.000 (0 sold -> 3 remain => modal 240.000, selling 360.000)
    { id: "di-2", batch_id: "b-june-a", product_id: "kutuk", quantity_sent: 3, purchase_price: 80000 },
    // June Apotek B: 2 kutuk @ historical Rp 85.000 (0 sold -> 2 remain => modal 170.000, selling 240.000)
    { id: "di-3", batch_id: "b-june-b", product_id: "kutuk", quantity_sent: 2, purchase_price: 85000 },
    // August Apotek A: 5 tea @ historical Rp 11.000 (0 sold -> 5 remain => modal 55.000, selling 100.000)
    { id: "di-4", batch_id: "b-aug-a", product_id: "tea", quantity_sent: 5, purchase_price: 11000 },
    // October Apotek A (fresh): 10 tea @ Rp 12.000 (modal 120.000, selling 200.000)
    { id: "di-5", batch_id: "b-oct-a", product_id: "tea", quantity_sent: 10, purchase_price: 12000 },
  ],
  salesReports: [{ id: "sr-1", date: "2026-09-10", pharmacy_id: "a" }],
  salesItems: [{ id: "si-1", report_id: "sr-1", product_id: "tea", quantity_sold: 4, purchase_price: 10000, selling_price: 20000 }],
};

const overview = dashboardOverview(valuationData, { month: "2026-11" }, "2026-12-01");
const aged = overview.agedStock;
const monthTotals = totals(valuationData, { month: "2026-11" });

// Aged units = 10 (June tea A) + 3 (June kutuk A) + 2 (June kutuk B) + 5 (Aug tea A) = 20 units
assert.equal(aged.units, 20);
// Aged purchaseValue = 100.000 + 240.000 + 170.000 + 55.000 = 565.000 (uses historical lot prices!)
assert.equal(aged.purchaseValue, 565000, "Aged modal value must sum exact FIFO historical lot purchase prices");
// Aged sellingValue = 200.000 + 360.000 + 240.000 + 100.000 = 900.000
assert.equal(aged.sellingValue, 900000, "Aged selling value must sum remaining aged units * selling_price");
assert.equal(aged.unpricedUnits, 0);

// Total stock (aged + fresh 10 tea @ 12k/20k) must match month totals exactly
assert.equal(aged.totalStockUnits, 30);
assert.equal(aged.totalStockPurchaseValue, monthTotals.modal_remaining, "Total remaining purchase value reconciles with monthly report");
assert.equal(aged.totalStockSellingValue, monthTotals.inventory_value, "Total remaining selling value reconciles with monthly report");
assert.equal(aged.totalStockPurchaseValue, 685000);
assert.equal(aged.totalStockSellingValue, 1100000);

// Pharmacy-scoped valuation
const scopedOverview = dashboardOverview(valuationData, { month: "2026-11", pharmacyId: "b" }, "2026-12-01");
assert.equal(scopedOverview.agedStock.units, 2);
assert.equal(scopedOverview.agedStock.purchaseValue, 170000);
assert.equal(scopedOverview.agedStock.sellingValue, 240000);
assert.equal(scopedOverview.agedStock.totalStockUnits, 2);
assert.equal(scopedOverview.agedStock.totalStockPurchaseValue, 170000);

// 2. groupAgedStock valuation totals & value sorting
const byProductUnits = groupAgedStock(aged.rows, "product", "", "highest");
assert.deepEqual(
  byProductUnits.map((g) => [g.id, g.units, g.purchaseValue, g.sellingValue]),
  [
    ["tea", 15, 155000, 300000],
    ["kutuk", 5, 410000, 600000],
  ],
  "Default highest-unit sort keeps tea (15u) above kutuk (5u) while carrying exact modal & selling values"
);

const byProductValueDesc = groupAgedStock(aged.rows, "product", "", "value_highest");
assert.deepEqual(
  byProductValueDesc.map((g) => [g.id, g.purchaseValue, g.sellingValue]),
  [
    ["kutuk", 410000, 600000],
    ["tea", 155000, 300000],
  ],
  "value_highest puts Kutuk (Rp 410.000 modal) above Teh (Rp 155.000 modal) despite fewer units"
);
assert.deepEqual(
  byProductValueDesc[0].rows.map((r) => [r.pharmacy_id, r.purchaseValue]),
  [["a", 240000], ["b", 170000]],
  "Detail rows inside each group sort by value descending under value_highest"
);

const byProductValueAsc = groupAgedStock(aged.rows, "product", "", "value_lowest");
assert.deepEqual(
  byProductValueAsc.map((g) => g.id),
  ["tea", "kutuk"],
  "value_lowest puts lowest modal value first"
);
assert.deepEqual(
  byProductValueAsc[1].rows.map((r) => [r.pharmacy_id, r.purchaseValue]),
  [["b", 170000], ["a", 240000]],
  "Detail rows sort ascending by value under value_lowest"
);

// Delivery-month scoping uses historical price of THAT month only
const juneGroups = groupAgedStock(aged.rows, "product", "2026-06", "value_highest");
assert.deepEqual(
  juneGroups.map((g) => [g.id, g.units, g.purchaseValue, g.sellingValue]),
  [
    ["kutuk", 5, 410000, 600000],
    ["tea", 10, 100000, 200000],
  ],
  "June delivery filter computes June historical cost (10 tea * 10k = 100k, excluding August 11k lot)"
);
const augGroups = groupAgedStock(aged.rows, "product", "2026-08", "value_highest");
assert.deepEqual(
  augGroups.map((g) => [g.id, g.units, g.purchaseValue, g.sellingValue]),
  [["tea", 5, 55000, 100000]],
  "August delivery filter computes August historical cost (5 tea * 11k = 55k)"
);

// 3. Unpriced purchase_price handling (purchase_price = 0)
const unpricedData = {
  ...emptyData(),
  products: [{ id: "u", code: "P003", name: "Produk Tanpa Modal", purchase_price: 0, selling_price: 50000 }],
  pharmacies: [{ id: "a", code: "A001", name: "Apotek Alfa" }],
  deliveryBatches: [{ id: "b-old", date: "2026-06-10", pharmacy_id: "a" }],
  deliveryItems: [{ id: "di-u", batch_id: "b-old", product_id: "u", quantity_sent: 4, purchase_price: 0 }],
};
const unpricedAged = dashboardOverview(unpricedData, { month: "2026-11" }, "2026-12-01").agedStock;
assert.equal(unpricedAged.units, 4);
assert.equal(unpricedAged.purchaseValue, 0);
assert.equal(unpricedAged.sellingValue, 200000);
assert.equal(unpricedAged.unpricedUnits, 4, "Track units missing a purchase price so margin is not overstated");

// 4. SSR Rendering of AgedStockBreakdown inside Dashboard
const mainSource = readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8");
const detailSource = readFileSync(new URL("../src/PharmacyDetail.jsx", import.meta.url), "utf8").replace(/^import .*;\r?\n/gm, "").replace("export default function", "function");
const bindings = { displayName, formatDisplayDate, shiftMonth, React, useEffect, useId, useMemo, useRef, useState, Combobox, Autocomplete, createPortal: (children) => children, document: { body: {} }, serializeCsv, ...icons, Map, Set, ...reports, ...labels, ...dailyWorkflow, ...whatsapp, resolveTabRoute, ...motion };
const PharmacyDetail = runInNewContext(transformSync(`${detailSource}\nPharmacyDetail;`, { loader: "jsx" }).code, bindings);
const chartSource = readFileSync(new URL("../src/DashboardCharts.jsx", import.meta.url), "utf8").replace(/^import .*;\r?\n/gm, "").replace(/^export /gm, "");
const chartComponents = runInNewContext(transformSync(`${chartSource}\n({ DashboardTrend, DashboardRanking, dashboardMonthLabel });`, { loader: "jsx" }).code, bindings);
const businessSource = readFileSync(new URL("../src/BusinessTools.jsx", import.meta.url), "utf8").replace(/^import .*;\r?\n/gm, "").replace(/^export /gm, "");
const businessComponents = runInNewContext(transformSync(`${businessSource}\n({ DailyHome, OwnerControls, StockCheckPanel, BatchExpiryPanel, MonthlyReviewPanel, CollectionsPage, SaveConfirmation, StockSpendingLimit });`, { loader: "jsx" }).code, { ...bindings, ...operations, ...chartComponents, today: () => "2026-12-01" });
const code = mainSource.slice(mainSource.indexOf("const THEME_KEY"), mainSource.lastIndexOf("createRoot(document"));
const ui = runInNewContext(transformSync(`${code}\n({ Dashboard });`, { loader: "jsx" }).code, { ...bindings, ...chartComponents, ...businessComponents, PharmacyDetail });

const baseProps = {
  filters: { month: "2026-11", pharmacyId: "" },
  setFilters: () => {},
  openPharmacy: () => {},
  loading: false,
  loadError: "",
  currentDate: "2026-12-01",
};

function extractDetailsBlock(markup, startPattern) {
  const startMatch = markup.match(startPattern);
  if (!startMatch) return "";
  const start = startMatch.index;
  const tagPattern = /<\/?details\b[^>]*>/g;
  tagPattern.lastIndex = start;
  let depth = 0;
  let match;
  while ((match = tagPattern.exec(markup))) {
    depth += match[0].startsWith("</") ? -1 : 1;
    if (depth === 0) return markup.slice(start, tagPattern.lastIndex);
  }
  return "";
}

// Default month on 2026-11 is June 2026 (15 units: 10 tea @ 10k/20k + 5 kutuk @ 80k+85k / 120k => modal Rp 510.000, selling Rp 800.000, margin Rp 290.000)
const html = renderToStaticMarkup(React.createElement(ui.Dashboard, { ...baseProps, data: valuationData }));
const panel = extractDetailsBlock(html, /<details class="panel dashboard-aged-stock"[^>]*>/);
assert.ok(panel, "Aged stock panel must render");

// Header summary shows units AND Rp modal
assert.match(panel, /15 unit/, "Panel summary shows June aged units");
assert.match(panel, /Rp\s*510\.000/, "Panel summary shows June aged modal value");

// Valuation evaluation strip renders Modal, Nilai jual, Potensi laba, and Porsi modal stok
assert.match(panel, /class="aged-stock-valuation"/, "Valuation evaluation strip renders inside panel");
assert.match(panel, /Modal tertahan \(harga beli\)/, "Shows modal evaluation label");
assert.match(panel, /Nilai jual \(potensi omzet\)/, "Shows selling value evaluation label");
assert.match(panel, /Rp\s*800\.000/, "Shows exact selling valuation");
assert.match(panel, /Potensi laba Rp\s*290\.000/, "Shows honest gross profit potential when all units are priced");
assert.match(panel, /Porsi modal stok/, "Shows share of total stock capital");
assert.match(panel, /74,5%/, "510.000 / 685.000 = 74,5% of total remaining stock value");
assert.match(panel, /15 dari 30 unit tersisa/, "Shows aged units out of total remaining stock units");

// Sort select offers value sorting alongside unit & name sorting
assert.match(panel, /<option value="value_highest">Nilai tertinggi<\/option>/);
assert.match(panel, /<option value="value_lowest">Nilai terendah<\/option>/);

// Accordion group rows show units, modal Rp, and selling Rp
assert.match(panel, /<strong>Teh Jati Cina<\/strong>[\s\S]*?10 unit[\s\S]*?Rp\s*100\.000[\s\S]*?Jual Rp\s*200\.000/);
assert.match(panel, /<strong>Kutuk Premium<\/strong>[\s\S]*?5 unit[\s\S]*?Rp\s*410\.000[\s\S]*?Jual Rp\s*600\.000/);

// Detail table inside accordion has numeric Nilai modal (Rp) and Nilai jual (Rp) columns
assert.match(panel, /<th[^>]*class="numeric"[^>]*>Nilai modal \(Rp\)<\/th>/);
assert.match(panel, /<th[^>]*class="numeric"[^>]*>Nilai jual \(Rp\)<\/th>/);
assert.match(panel, /data-label="Nilai modal \(Rp\)">Rp\s*240\.000<\/td>/);
assert.match(panel, /data-label="Nilai jual \(Rp\)">Rp\s*360\.000<\/td>/);

// Unpriced product panel shows honest notice and never displays fake Potensi laba
const unpricedHtml = renderToStaticMarkup(React.createElement(ui.Dashboard, { ...baseProps, data: unpricedData }));
const unpricedPanel = extractDetailsBlock(unpricedHtml, /<details class="panel dashboard-aged-stock"[^>]*>/);
assert.match(unpricedPanel, /4 unit belum memiliki harga beli/, "Unpriced units are disclosed transparently");
assert.doesNotMatch(unpricedPanel, /Potensi laba/, "Do not fabricate gross profit when purchase prices are missing");
assert.match(unpricedPanel, /Porsi dari total stok/, "Falls back to unit share when purchase value is unavailable");

// Zero aged stock keeps header clean (0 unit, no valuation strip)
const emptyHtml = renderToStaticMarkup(React.createElement(ui.Dashboard, { ...baseProps, data: emptyData() }));
const emptyPanel = extractDetailsBlock(emptyHtml, /<details class="panel dashboard-aged-stock"[^>]*>/);
assert.match(emptyPanel, />0 unit<\/span>/);
assert.doesNotMatch(emptyPanel, /aged-stock-valuation/, "No valuation strip when aged stock is 0");

console.log("Aged stock valuation tests passed");
