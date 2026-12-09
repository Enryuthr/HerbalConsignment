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

const chartSource = readFileSync(new URL("../src/DashboardCharts.jsx", import.meta.url), "utf8");
const mainSource = readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8");
const cssSource = readFileSync(new URL("../styles.css", import.meta.url), "utf8");

// --- 1. Interactive state, group memory, keyboard navigation, and edge cases in DashboardChartsGrid ---
{
  const findNodes = (node, predicate) => {
    if (Array.isArray(node)) return node.flatMap((child) => findNodes(child, predicate));
    if (!node || typeof node !== "object") return [];
    return [...(predicate(node) ? [node] : []), ...findNodes(node.children, predicate)];
  };
  const mockReact = {
    Fragment: "fragment",
    createElement: (tag, props, ...children) => ({ tag, props: props || {}, children: children.flat() }),
  };
  const chartCode = chartSource.replace(/^import\s+[\s\S]*?;\s*\r?\n/, "").replace(/export\s+function\s+/g, "function ");
  let states = [];
  let refs = [];
  let effectDeps = [];
  let pendingEffects = [];
  let stateIdx = 0;
  let refIdx = 0;
  let effectIdx = 0;
  const chartMod = runInNewContext(transformSync(`${chartCode}\n({ DashboardTrend, DashboardRanking, DashboardChartsGrid });`, { loader: "jsx" }).code, {
    React: mockReact,
    useState(initial) {
      const i = stateIdx++;
      if (!(i in states)) states[i] = typeof initial === "function" ? initial() : initial;
      return [states[i], (v) => { states[i] = typeof v === "function" ? v(states[i]) : v; }];
    },
    useRef(initial) { return refs[refIdx++] ||= { current: initial }; },
    useEffect(fn, deps) {
      const i = effectIdx++;
      const prev = effectDeps[i];
      const changed = !prev || !deps || deps.length !== prev.length || deps.some((d, idx) => d !== prev[idx]);
      if (changed) {
        effectDeps[i] = deps;
        pendingEffects.push(fn);
      }
    },
    window: { addEventListener() {}, removeEventListener() {} },
  });
  const resetHooks = () => { states = []; refs = []; effectDeps = []; pendingEffects = []; };
  const focused = [];
  const renderGrid = (props) => {
    stateIdx = 0; refIdx = 0; effectIdx = 0; pendingEffects = [];
    const tree = chartMod.DashboardChartsGrid(props);
    // Attach mock DOM tab nodes so ref callbacks & deferred focus work just like a browser
    for (const tab of findNodes(tree, (n) => n.tag === "button" && n.props.role === "tab")) {
      tab.props.ref?.({ id: tab.props.id, focus() { focused.push(tab.props.id); } });
    }
    for (const effect of pendingEffects) effect();
    return tree;
  };

  const sixMonths = ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"].map((m, i) => ({ month: m, omzet: (i + 1) * 1000, profit: (i + 1) * 400 }));
  const baseProps = {
    charts: [
      { id: "sales", shortTitle: "Penjualan", title: "Pendapatan penjualan bulanan (Rp)", description: "Desc sales", rows: sixMonths, series: [{ key: "omzet", label: "Penjualan" }], unit: "Rp", format: String, headers: ["Bulan", "Omzet"] },
      { id: "profit", shortTitle: "Keuntungan", title: "Keuntungan penjualan bulanan (Rp)", description: "Desc profit", rows: sixMonths, series: [{ key: "profit", label: "Laba" }], line: true, unit: "Rp", format: String, headers: ["Bulan", "Laba"] },
      { id: "products", shortTitle: "Produk terlaris", title: "Produk terlaris (unit)", rows: [{ id: "p1", label: "Teh", value: 12 }], format: String, headers: ["Produk", "Unit"] },
      { id: "outstanding", shortTitle: "Tagihan apotek", title: "Tagihan belum dibayar per apotek (Rp)", rows: [], format: String, headers: ["Apotek", "Tagihan"] },
      { id: "expenses", shortTitle: "Pengeluaran", title: "Pengeluaran menurut kategori (Rp)", description: "Belum dialokasikan", rows: null, format: String, headers: ["Kategori", "Rp"] },
    ],
    average: {
      id: "average",
      shortTitle: "Rata-rata bulanan",
      title: "Rata-rata bulanan",
      periodKey: "6",
      periodLabel: "6 bulan",
      badge: "6 bln",
      content: mockReact.createElement("div", { className: "avg-mock" }, "Average content"),
    },
    month: "2026-12",
    currentMonth: "2026-12",
    periodKey: "2026-12:",
    Table: "table",
  };

  // Default mounts on first trend (sales), exposes 6 tabs across 2 semantic groups
  resetHooks();
  let tree = renderGrid(baseProps);
  const tabs = findNodes(tree, (n) => n.tag === "button" && n.props.role === "tab");
  assert.deepEqual(tabs.map((t) => t.props.id), [
    "dashboard-sales-tab",
    "dashboard-profit-tab",
    "dashboard-average-tab",
    "dashboard-products-tab",
    "dashboard-outstanding-tab",
    "dashboard-expenses-tab",
  ]);
  assert.equal(tabs[0].props["aria-selected"], true);
  assert.equal(tabs[0].props["aria-controls"], "dashboard-sales-panel", "Active tab points aria-controls at the live tabpanel");
  assert.equal(tabs[1].props["aria-controls"], undefined, "Inactive tabs omit dangling aria-controls references");
  assert.equal(tabs[0].props.tabIndex, 0);
  assert.equal(tabs[1].props.tabIndex, -1);
  const navGroups = findNodes(tree, (n) => n.props.className === "analytics-nav-group");
  const navItemContainers = findNodes(tree, (n) => n.props.className === "analytics-nav-items");
  assert.ok(navGroups.length === 2 && navGroups.every((n) => n.props.role === "none"), "Tablist group wrappers use role='none' for WAI-ARIA 1.2 ownership");
  assert.ok(navItemContainers.length === 2 && navItemContainers.every((n) => n.props.role === "none"), "Tablist item wrappers use role='none' for WAI-ARIA 1.2 ownership");
  const stage0 = findNodes(tree, (n) => n.props.role === "tabpanel")[0];
  assert.equal(stage0.props["data-chart"], "sales");
  assert.equal(stage0.props["aria-labelledby"], "dashboard-sales-tab");
  assert.equal(findNodes(stage0, (n) => n.tag === "details" && n.props.className === "chart-records").length, 1, "Non-empty chart renders Rincian angka disclosure");

  // Switching to Rata-rata bulanan renders average content & badge
  tabs[2].props.onClick();
  tree = renderGrid(baseProps);
  assert.equal(findNodes(tree, (n) => n.props.role === "tabpanel")[0].props["data-chart"], "average");
  assert.equal(findNodes(tree, (n) => n.props.className === "avg-mock").length, 1);

  // Mobile category switcher remembers last selected item per group
  const groupBtns1 = findNodes(tree, (n) => n.props.className === "analytics-group-switch")[0].children;
  assert.equal(groupBtns1[0].props["aria-pressed"], true, "Tren group active while on Rata-rata");
  groupBtns1[1].props.onClick(); // Switch to Peringkat -> products
  tree = renderGrid(baseProps);
  assert.equal(findNodes(tree, (n) => n.props.role === "tabpanel")[0].props["data-chart"], "products");

  // Select empty ranking (outstanding, rows: []) -> hides redundant Rincian angka disclosure
  findNodes(tree, (n) => n.props.id === "dashboard-outstanding-tab")[0].props.onClick();
  tree = renderGrid(baseProps);
  const emptyRankingStage = findNodes(tree, (n) => n.props.role === "tabpanel")[0];
  assert.equal(emptyRankingStage.props["data-chart"], "outstanding");
  assert.equal(findNodes(emptyRankingStage, (n) => n.tag === "details" && n.props.className === "chart-records").length, 0, "Empty ranking rows omit redundant Rincian angka table");

  // Flip back to Tren group -> returns to remembered Rata-rata bulanan, then back to Peringkat -> returns to remembered outstanding!
  findNodes(tree, (n) => n.props.className === "analytics-group-switch")[0].children[0].props.onClick();
  tree = renderGrid(baseProps);
  assert.equal(findNodes(tree, (n) => n.props.role === "tabpanel")[0].props["data-chart"], "average", "Returning to Tren group restores last selected trend/average");
  findNodes(tree, (n) => n.props.className === "analytics-group-switch")[0].children[1].props.onClick();
  tree = renderGrid(baseProps);
  assert.equal(findNodes(tree, (n) => n.props.role === "tabpanel")[0].props["data-chart"], "outstanding", "Returning to Peringkat group restores last selected ranking");

  // Keyboard navigation: ArrowDown wraps across groups and focuses target after commit
  focused.length = 0;
  let prevented = 0;
  const keyEvent = (key) => ({ key, preventDefault() { prevented++; } });
  findNodes(tree, (n) => n.props.id === "dashboard-outstanding-tab")[0].props.onKeyDown(keyEvent("ArrowDown"));
  tree = renderGrid(baseProps);
  assert.equal(findNodes(tree, (n) => n.props.role === "tabpanel")[0].props["data-chart"], "expenses");
  assert.equal(focused.at(-1), "dashboard-expenses-tab");

  // Wrap around from last item (expenses) -> first item (sales)
  findNodes(tree, (n) => n.props.id === "dashboard-expenses-tab")[0].props.onKeyDown(keyEvent("ArrowRight"));
  tree = renderGrid(baseProps);
  assert.equal(findNodes(tree, (n) => n.props.role === "tabpanel")[0].props["data-chart"], "sales");
  assert.equal(focused.at(-1), "dashboard-sales-tab");

  // ArrowUp from first wraps to last (expenses); Home -> sales; End -> expenses
  findNodes(tree, (n) => n.props.id === "dashboard-sales-tab")[0].props.onKeyDown(keyEvent("ArrowUp"));
  tree = renderGrid(baseProps);
  assert.equal(findNodes(tree, (n) => n.props.role === "tabpanel")[0].props["data-chart"], "expenses");
  findNodes(tree, (n) => n.props.id === "dashboard-expenses-tab")[0].props.onKeyDown(keyEvent("Home"));
  tree = renderGrid(baseProps);
  assert.equal(findNodes(tree, (n) => n.props.role === "tabpanel")[0].props["data-chart"], "sales");
  findNodes(tree, (n) => n.props.id === "dashboard-sales-tab")[0].props.onKeyDown(keyEvent("End"));
  tree = renderGrid(baseProps);
  assert.equal(findNodes(tree, (n) => n.props.role === "tabpanel")[0].props["data-chart"], "expenses");
  assert.equal(prevented, 5);

  // Pressing Home on already-active first tab (or End on already-active last tab) must NOT leave stale pending focus that steals focus on a later click
  focused.length = 0;
  findNodes(tree, (n) => n.props.id === "dashboard-expenses-tab")[0].props.onKeyDown(keyEvent("End"));
  tree = renderGrid(baseProps);
  focused.length = 0;
  findNodes(tree, (n) => n.props.id === "dashboard-sales-tab")[0].props.onClick();
  tree = renderGrid(baseProps);
  assert.equal(findNodes(tree, (n) => n.props.role === "tabpanel")[0].props["data-chart"], "sales");
  assert.deepEqual(focused, [], "Pointer click after End-on-last-tab must not steal focus back to last tab");

  findNodes(tree, (n) => n.props.id === "dashboard-sales-tab")[0].props.onKeyDown(keyEvent("Home"));
  tree = renderGrid(baseProps);
  focused.length = 0;
  findNodes(tree, (n) => n.props.id === "dashboard-products-tab")[0].props.onClick();
  tree = renderGrid(baseProps);
  assert.equal(findNodes(tree, (n) => n.props.role === "tabpanel")[0].props["data-chart"], "products");
  assert.deepEqual(focused, [], "Pointer click after Home-on-first-tab must not steal focus back to first tab");

  // Edge cases: empty charts -> null; unknown initialId -> first chart; legacy aliases resolve & seed group memory; trend-only hides group switch
  resetHooks();
  assert.equal(renderGrid({ ...baseProps, charts: [], average: null }), null, "Empty charts without average returns null cleanly");
  resetHooks();
  let aliasProfit = renderGrid({ ...baseProps, initialId: "monthlyProfit" });
  assert.equal(findNodes(aliasProfit, (n) => n.props.role === "tabpanel")[0].props["data-chart"], "profit");
  findNodes(aliasProfit, (n) => n.props.className === "analytics-group-switch")[0].children[1].props.onClick();
  aliasProfit = renderGrid({ ...baseProps, initialId: "monthlyProfit" });
  assert.equal(findNodes(aliasProfit, (n) => n.props.role === "tabpanel")[0].props["data-chart"], "products");
  findNodes(aliasProfit, (n) => n.props.className === "analytics-group-switch")[0].children[0].props.onClick();
  aliasProfit = renderGrid({ ...baseProps, initialId: "monthlyProfit" });
  assert.equal(findNodes(aliasProfit, (n) => n.props.role === "tabpanel")[0].props["data-chart"], "profit", "Switching groups away from initialId and returning must restore initialId");
  resetHooks();
  const unknownId = renderGrid({ ...baseProps, initialId: "nonexistent" });
  assert.equal(findNodes(unknownId, (n) => n.props.role === "tabpanel")[0].props["data-chart"], "sales");
  resetHooks();
  const trendsOnly = renderGrid({ ...baseProps, charts: baseProps.charts.filter((c) => c.series), average: null });
  assert.equal(findNodes(trendsOnly, (n) => n.props.className === "analytics-group-switch").length, 0, "Single category omits redundant group switch");
}

// --- 2. Full Dashboard SSR integration: Perhatian stok + all 10 analytics views + pharmacy status styling ---
{
  const detailSource = readFileSync(new URL("../src/PharmacyDetail.jsx", import.meta.url), "utf8").replace(/^import .*;\r?\n/gm, "").replace("export default function", "function");
  const chartNoImport = chartSource.replace(/^import .*;\r?\n/gm, "").replace(/^export /gm, "");
  const businessSource = readFileSync(new URL("../src/BusinessTools.jsx", import.meta.url), "utf8").replace(/^import .*;\r?\n/gm, "").replace(/^export /gm, "");
  const bindings = { displayName, formatDisplayDate, shiftMonth, React, useEffect, useId, useMemo, useRef, useState, Combobox, Autocomplete, createPortal: (c) => c, document: { body: {} }, serializeCsv, ...icons, Map, Set, ...reports, ...labels, ...dailyWorkflow, ...whatsapp, resolveTabRoute, ...motion, today: () => "2026-12-09" };
  const PharmacyDetail = runInNewContext(transformSync(`${detailSource}\nPharmacyDetail;`, { loader: "jsx" }).code, bindings);
  const chartComponents = runInNewContext(transformSync(`${chartNoImport}\n({ DashboardTrend, DashboardRanking, DashboardChartsGrid, dashboardMonthLabel });`, { loader: "jsx" }).code, bindings);
  const businessComponents = runInNewContext(transformSync(`${businessSource}\n({ DailyHome, OwnerControls, StockCheckPanel, BatchExpiryPanel, MonthlyReviewPanel, CollectionsPage, SaveConfirmation, StockSpendingLimit });`, { loader: "jsx" }).code, { ...bindings, ...operations, ...chartComponents });
  const code = mainSource.slice(mainSource.indexOf("const THEME_KEY"), mainSource.lastIndexOf("createRoot(document"));
  const ui = runInNewContext(transformSync(`${code}\n({ Dashboard });`, { loader: "jsx" }).code, { ...bindings, ...chartComponents, ...businessComponents, PharmacyDetail });

  const sampleData = {
    ...reports.emptyData(),
    products: [{ id: "p1", code: "P001", name: "Kapsul Kutuk", purchase_price: 50000, selling_price: 80000 }],
    pharmacies: [{ id: "a1", code: "A001", name: "Apotek Sehat" }],
    deliveryBatches: [{ id: "d1", date: "2026-06-15", pharmacy_id: "a1" }],
    deliveryItems: [{ id: "di1", batch_id: "d1", product_id: "p1", quantity_sent: 10, purchase_price: 50000 }],
    salesReports: [{ id: "s1", date: "2026-11-10", pharmacy_id: "a1" }, { id: "s2", date: "2026-12-05", pharmacy_id: "a1" }],
    salesItems: [
      { id: "si1", report_id: "s1", product_id: "p1", quantity_sold: 3, purchase_price: 50000, selling_price: 80000 },
      { id: "si2", report_id: "s2", product_id: "p1", quantity_sold: 4, purchase_price: 50000, selling_price: 80000 },
    ],
    expenses: [{ id: "e1", date: "2026-11-12", category: "Gasoline", amount: 50000 }],
  };

  // Default Dashboard shows Pendapatan penjualan bulanan immediately + Perhatian stok with has-attention
  const defaultHtml = renderToStaticMarkup(React.createElement(ui.Dashboard, {
    data: sampleData, filters: { month: "2026-12", pharmacyId: "" }, setFilters: () => {}, openPharmacy: () => {},
  }));
  assert.match(defaultHtml, /<section class="panel dashboard-stock-watch has-attention" aria-label="Perhatian stok">/);
  assert.match(defaultHtml, /<section class="panel dashboard-analytics" aria-label="Grafik kinerja usaha">/);
  assert.match(defaultHtml, /<h3 id="dashboard-sales-title">Pendapatan penjualan bulanan \(Rp\)<\/h3>/);
  assert.match(defaultHtml, /stock-queue-total">1 posisi<\/span>/, "Tindak lanjut stok shows total low+unsold positions");
  assert.doesNotMatch(defaultHtml, /<details class="panel dashboard-chart"/, "No clumped chart disclosure wall");

  // Empty data keeps Perhatian stok calm (no has-attention border tint)
  const emptyHtml = renderToStaticMarkup(React.createElement(ui.Dashboard, {
    data: reports.emptyData(), filters: { month: "2026-12", pharmacyId: "" }, setFilters: () => {}, openPharmacy: () => {},
  }));
  assert.match(emptyHtml, /<section class="panel dashboard-stock-watch" aria-label="Perhatian stok">/);
  assert.doesNotMatch(emptyHtml, /dashboard-stock-watch has-attention/);

  // Pharmacy-scoped Rata-rata bulanan renders unallocated expenses with wrapping-safe is-status class
  const scopedAvgHtml = renderToStaticMarkup(React.createElement(ui.Dashboard, {
    data: sampleData, filters: { month: "2026-12", pharmacyId: "a1" }, setFilters: () => {}, openPharmacy: () => {}, insight: "average",
  }));
  assert.match(scopedAvgHtml, /<dd class="is-status">Belum dialokasikan<\/dd>/);

  // Stock trend sets data-chart="stock" on analytics-stage so indigo/evergreen palette mapping applies
  const stockTrendHtml = renderToStaticMarkup(React.createElement(ui.Dashboard, {
    data: sampleData, filters: { month: "2026-12", pharmacyId: "" }, setFilters: () => {}, openPharmacy: () => {}, insight: "stock",
  }));
  assert.match(stockTrendHtml, /class="analytics-stage"[^>]*data-chart="stock"/);
}

// --- 3. CSS architecture & dark/responsive/motion contracts ---
assert.match(cssSource, /\.dashboard-stock-watch\s*\{/, "Unified Perhatian stok panel must be styled");
assert.match(cssSource, /\.dashboard-analytics\s*\{[^}]*grid-template-columns:\s*236px minmax\(0, 1fr\)/, "Desktop analytics ledger must use 2-column master-detail layout");
assert.match(cssSource, /@media \(max-width: 820px\)[\s\S]*?\.dashboard-analytics\s*\{\s*grid-template-columns:\s*minmax\(0, 1fr\);/, "Tablet/mobile analytics must collapse cleanly to top switcher + stage");
assert.match(cssSource, /@media \(max-width: 820px\)[\s\S]*?\.analytics-nav-group\[data-active-group="false"\]\s*\{\s*display:\s*none;/, "Mobile switcher must show only active category pills");
assert.match(cssSource, /\[data-theme="dark"\] \.analytics-nav-item\.active/, "Dark mode active nav item must declare explicit high-contrast styling");
assert.match(cssSource, /\[data-theme="dark"\] \.analytics-group-switch button\[aria-pressed="true"\]/, "Dark mode mobile/tablet group switch must declare elevated active styling");
assert.match(cssSource, /@media \(max-width: 1220px\)[\s\S]*?\.analytics-stage \.dashboard-average-values\s*\{[^}]*repeat\(2, minmax\(0, 1fr\)\)/, "Narrow desktop Rata-rata bulanan must switch to 2 columns to prevent currency collisions");
assert.match(cssSource, /@media \(hover: hover\) and \(pointer: fine\)[\s\S]*?\.analytics-nav-item:not\(\.active\):hover:not\(:disabled\)/, "Analytics nav hover fills must be gated for fine pointers to avoid sticky mobile hover states");
assert.match(cssSource, /:is\(\.dashboard-chart, \.analytics-stage\)\[data-chart="stock"\] \.chart-color-0/, "Stock movement trend must preserve indigo/evergreen color swap inside analytics-stage");
assert.match(cssSource, /\.analytics-stage \.chart-column[\s\S]*?chartBarGrow/, "Active trend bars must animate cleanly inside analytics-stage");
assert.match(cssSource, /\.analytics-stage \.chart-line[\s\S]*?chartLineDraw/, "Active trend lines must animate cleanly inside analytics-stage");

console.log("Dashboard analytics explorer & unified stock watch tests passed");
