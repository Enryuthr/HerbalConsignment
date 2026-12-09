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

function relativeLuminance(hex) {
  const [r, g, b] = hex.slice(1).match(/../g).map((part) => {
    const channel = parseInt(part, 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fg, bg) {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function extractTokens(block) {
  return Object.fromEntries([...block.matchAll(/--([a-z-]+):\s*(#[0-9a-fA-F]{6})\b/g)].map((m) => [m[1], m[2]]));
}

// 1. Metadata, DESIGN.md & paired version checks
const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
assert.ok(pkg.dependencies?.["@fontsource-variable/fraunces"], "package.json must include self-hosted @fontsource-variable/fraunces");
const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
assert.match(html, /<meta\s+name="theme-color"\s+content="#f6f2ea"/i, "index.html must use warm parchment theme-color #f6f2ea");
assert.match(html, /<link\s+rel="icon"/i, "index.html must include a favicon");
assert.match(html, /%2317503b/i, "index.html favicon must use Botanical Ledger evergreen #17503b");

const designDoc = readFileSync(new URL("../DESIGN.md", import.meta.url), "utf8");
assert.doesNotMatch(designDoc, /Shopifi-design-analysis/i, "DESIGN.md must describe FIFA Herbal, not an unrelated template");
assert.match(designDoc, /FIFA Herbal/i);
assert.match(designDoc, /Botanical Ledger/i);
assert.match(designDoc, /Fraunces/i);
assert.match(designDoc, /Plus Jakarta Sans/i);

const mainSource = readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8");
const swSource = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
const appVersion = mainSource.match(/const APP_VERSION = "([^"]+)";/)?.[1];
const swVersion = swSource.match(/const SHELL_CACHE = "herbal-shell-([^"]+)";/)?.[1];
assert.ok(appVersion && swVersion, "App and service worker versions must both be defined");
assert.equal(appVersion, "2026-12-09.4", "APP_VERSION must be bumped to release 2026-12-09.4");
assert.equal(appVersion, swVersion, "APP_VERSION and SHELL_CACHE version must match");
assert.match(mainSource, /@fontsource-variable\/fraunces/, "src/main.jsx must import @fontsource-variable/fraunces");
assert.match(mainSource, /theme === "dark" \? "#101613" : "#f6f2ea"/, "src/main.jsx must sync theme-color to #101613 / #f6f2ea");
assert.doesNotMatch(mainSource, /Memeriksa akun\.\.\./, "Use typographic ellipsis instead of ASCII ...");
assert.doesNotMatch(mainSource, /\bprompt\(/, "Avoid native window.prompt() for team member rename");

// 2. CSS tokens, WCAG 2.1 contrast, anti-wrapping & touch ergonomics
const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
assert.doesNotMatch(css, /@import\s+["']tailwindcss["']/, "Remove unused Tailwind import");
const lightTokens = extractTokens(css.match(/:root\s*\{([\s\S]*?)\}/)?.[1] || "");
const darkTokens = extractTokens(css.match(/\[data-theme="dark"\]\s*\{([\s\S]*?)\}/)?.[1] || "");
assert.ok(contrastRatio(lightTokens.muted, lightTokens["surface-soft"]) >= 4.5, "Light --muted on --surface-soft must pass WCAG AA (>= 4.5:1)");
assert.ok(contrastRatio(lightTokens["line-strong"], lightTokens.surface) >= 3.0, "Light --line-strong on --surface must pass WCAG 1.4.11 (>= 3.0:1)");
assert.ok(contrastRatio(darkTokens["line-strong"], darkTokens.surface) >= 3.0, "Dark --line-strong on --surface must pass WCAG 1.4.11 (>= 3.0:1)");
// Botanical Ledger tokens & scoped sidebar/menu contrast
assert.equal(lightTokens.bg, "#f6f2ea", "Botanical Ledger light canvas must be warm parchment #f6f2ea");
assert.equal(lightTokens.surface, "#fffdf9", "Botanical Ledger light surface must be warm ivory #fffdf9");
assert.equal(lightTokens["surface-soft"], "#efe9dc", "Botanical Ledger light soft surface must be warm oat #efe9dc");
assert.equal(lightTokens.primary, "#17503b", "Botanical Ledger light primary must be evergreen #17503b");
assert.equal(lightTokens.amber, "#9c4a1a", "Botanical Ledger light amber must be terracotta #9c4a1a");
assert.equal(lightTokens["sidebar-bg"], "#143328", "Botanical Ledger desktop sidebar must be deep evergreen #143328");
assert.equal(lightTokens["sidebar-active-ink"], "#f0cf8b", "Botanical Ledger active sidebar accent must be botanical gold #f0cf8b");
assert.ok(contrastRatio(lightTokens["sidebar-ink"], lightTokens["sidebar-bg"]) >= 7.0, "Sidebar ink on evergreen must hit AAA");
assert.ok(contrastRatio(lightTokens["sidebar-muted"], lightTokens["sidebar-bg"]) >= 4.5, "Sidebar muted ink on evergreen must pass WCAG AA");
assert.ok(contrastRatio(lightTokens["sidebar-active-ink"], lightTokens["sidebar-active-bg"]) >= 4.5, "Sidebar active gold ink must pass WCAG AA");
assert.equal(darkTokens.bg, "#101613", "Botanical Ledger dark canvas must be espresso-pine #101613");
assert.equal(darkTokens.surface, "#17201b", "Botanical Ledger dark surface must be #17201b");
assert.equal(darkTokens.primary, "#89cfa8", "Botanical Ledger dark primary must be #89cfa8");
assert.equal(darkTokens.amber, "#eeb360", "Botanical Ledger dark amber must be #eeb360");
assert.equal(darkTokens["sidebar-bg"], "#0c120f", "Botanical Ledger dark sidebar must be #0c120f");
assert.ok(contrastRatio(darkTokens["sidebar-muted"], darkTokens["sidebar-bg"]) >= 4.5, "Dark sidebar muted ink must pass WCAG AA");
assert.match(css, /--font-display:[^;]*Fraunces Variable/, "Display font token must use self-hosted Fraunces Variable");
assert.match(css, /\.sidebar nav button\s*\{[^}]*color:\s*var\(--sidebar-muted\)/, "Desktop sidebar nav links must use sidebar-scoped dark-surface tokens");
assert.match(css, /\.menu-navigation button\s*\{[^}]*color:\s*var\(--muted\)/, "Mobile Menu dialog links must explicitly use light-surface --muted ink so dark sidebar colors never leak");
assert.match(css, /\.dashboard-summary\s*\{[^}]*repeat\(12,\s*minmax\(0,\s*1fr\)\)/, "Desktop Ringkasan must use 12-column asymmetric Bento grid");
assert.match(css, /\.dashboard-summary\s+\.metric\.hero-metric\s*\{[^}]*grid-column:\s*span 6/, "Hero KPI cards must span 6 columns on desktop Bento grid");
assert.match(css, /\.metric\.hero-metric-lead[\s\S]*?\.metric\.metric-span-mobile[\s\S]*?grid-column:\s*1 \/ -1/, "Mobile 360-600px Bento must span Penjualan and Sisa stok full width for balanced 2x2 middle cards");
assert.match(css, /\.shell-split\b/, "Styles must support split desktop Auth card");
assert.match(css, /\.active-pharmacy\b[\s\S]*?\.lookup-selection[\s\S]*?font-family:\s*var\(--font-display\)/, "Mulai active pharmacy selection must render in Fraunces display typography");
assert.match(css, /@media print[\s\S]*?body\.printing-statement #pharmacy-statement :is\(h3, h4, p, a, dt, dd\)/, "Print stylesheet must reset statement headings, address/date paragraphs, links, and balance labels to black");
assert.match(css, /@media print[\s\S]*?body\.printing-statement thead\s*\{[^}]*position:\s*static !important;[^}]*clip-path:\s*none !important;/, "Print stylesheet must unclip mobile-hidden table headers");
assert.match(css, /\.collection-due:hover:not\(:disabled\)\s*\{[^}]*background:\s*var\(--amber\);[^}]*color:\s*var\(--on-primary\)/, "Collection due hover must maintain WCAG AA contrast via high-contrast amber/on-primary inversion");
assert.match(css, /@media \(max-width: 600px\)[\s\S]*?\.recent-pharmacies button,\s*\.daily-secondary-chip,\s*\.auth-secondary-actions > \.secondary,\s*\.auth-show-password,\s*\.view-tabs button,\s*\.form-note button,\s*\.ranking-caption \.text-link\s*\{\s*min-height:\s*44px;/, "Mobile controls at <=600px must enforce >= 44px touch targets above higher-specificity rules");
assert.match(css, /\.dashboard-summary \.metric-breakdown > summary > strong\s*\{[^}]*font-size:\s*clamp\(/, "Subordinate KPI currency figures must scale fluidly via clamp() to avoid narrow-card overflow");
assert.match(css, /@media \(max-width: 600px\)[\s\S]*?\.dashboard-summary \.metric\.hero-metric:not\(\.hero-metric-lead\) \.metric-head\s*\{[^}]*text-transform:\s*none/, "At <=600px, Row 2 Keuntungan card must visually match its sibling Setoran apotek card");
assert.match(css, /\.tone-amber\b[\s\S]*?color:\s*var\(--amber\)/, "Dashboard metric tone-amber must be styled");
assert.match(css, /\bh4\b[\s\S]*?font-weight:\s*600/, "h4 headings must be styled explicitly");
assert.doesNotMatch(css, /^td\s*\{[^}]*overflow-wrap:\s*anywhere/m, "Table cells must not split normal words with overflow-wrap: anywhere");
assert.doesNotMatch(css, /html,\s*body\s*\{\s*overscroll-behavior-y:\s*none;/, "Do not disable mobile pull-to-refresh globally");
assert.match(css, /@media\s*\(pointer:\s*fine\)/, "Scope overscroll-behavior: none to fine-pointer devices");
assert.match(css, /touch-action:\s*manipulation/, "Interactive controls must set touch-action: manipulation");
assert.doesNotMatch(css, /\.chart-point:focus\s+\.chart-hit-area/, "Chart point focus outline must use :focus-visible, not :focus");
assert.match(css, /\.chart-point:focus-visible\s+\.chart-hit-area/, "Chart point must style :focus-visible");
assert.match(css, /select option\s*\{[^}]*background-color:/, "Native select options must declare explicit background/color for Windows dark mode");
assert.match(css, /\.chart-records\s*>\s*summary[\s\S]*?min-height:\s*44px|(?::is\([^)]*\.chart-records\s*>\s*summary[^)]*\)[\s\S]*?min-height:\s*44px)/, "Chart records disclosure must meet 44px touch target");

// 3. Locale date helpers & unified Stok naming
assert.equal(displayName("Inventory"), "Stok", "Sidebar and page title should both use Stok");
assert.equal(formatDisplayDate("2026-12-07"), "7 Des 2026");
assert.equal(formatDisplayDate("2026-08-20"), "20 Agu 2026");
assert.equal(formatDisplayDate(""), "");
assert.equal(shiftMonth("2026-12", 1), "2027-01");
assert.equal(shiftMonth("2026-01", -1), "2025-12");

// 4. Nice Y-axis chart scale (no fractional 609,8 rb / 223,8 rb ticks)
const chartSource = readFileSync(new URL("../src/DashboardCharts.jsx", import.meta.url), "utf8").replace(/^import .*;\r?\n/gm, "").replace(/^export /gm, "");
const bindings = { displayName, formatDisplayDate, shiftMonth, React, useEffect, useId, useMemo, useRef, useState, Combobox, Autocomplete, createPortal: (children) => children, document: { body: {} }, serializeCsv, ...icons, Map, Set, ...reports, ...labels, ...dailyWorkflow, ...whatsapp, resolveTabRoute };
const chartComponents = runInNewContext(transformSync(`${chartSource}\n({ DashboardTrend, DashboardRanking, dashboardMonthLabel, niceScale });`, { loader: "jsx" }).code, bindings);

const scale895k = chartComponents.niceScale([0, 895000]);
assert.deepEqual(Array.from(scale895k.ticks), [0, 250000, 500000, 750000, 1000000], "895k max must round cleanly to 250k steps");
const scale2439k = chartComponents.niceScale([0, 2439000]);
assert.equal(scale2439k.ticks.length, 5);
assert.equal(scale2439k.ticks[0], 0);
assert.ok(scale2439k.high >= 2439000);
assert.ok(scale2439k.ticks.every((tick) => tick % 100000 === 0), `Ticks should be clean 100k multiples, got ${scale2439k.ticks}`);
const scaleMixed = chartComponents.niceScale([-16000, 24000]);
assert.ok(scaleMixed.low <= -16000 && scaleMixed.high >= 24000);
assert.ok(scaleMixed.ticks.includes(0), "Mixed positive/negative scale must include zero tick");
const scaleZero = chartComponents.niceScale([0, 0]);
assert.ok(scaleZero.high > 0 && scaleZero.ticks.length === 5);

// 5. Component markup checks: Topbar h1, AppSidebar open/no duplicate Ringkasan, Sales/Payments newest-first, PharmacyDetail tabs/units, DailyHome, AuthScreen, PaymentForm
const detailSource = readFileSync(new URL("../src/PharmacyDetail.jsx", import.meta.url), "utf8").replace(/^import .*;\r?\n/gm, "").replace("export default function", "function");
const PharmacyDetail = runInNewContext(transformSync(`${detailSource}\nPharmacyDetail;`, { loader: "jsx" }).code, bindings);
const businessSource = readFileSync(new URL("../src/BusinessTools.jsx", import.meta.url), "utf8").replace(/^import .*;\r?\n/gm, "").replace(/^export /gm, "");
const businessComponents = runInNewContext(transformSync(`${businessSource}\n({ DailyHome, OwnerControls, StockCheckPanel, BatchExpiryPanel, MonthlyReviewPanel, CollectionsPage, SaveConfirmation, StockSpendingLimit });`, { loader: "jsx" }).code, { ...bindings, ...operations, ...chartComponents, today: () => "2026-12-07" });
const code = mainSource.slice(mainSource.indexOf("const THEME_KEY"), mainSource.lastIndexOf("createRoot(document"));
const ui = runInNewContext(transformSync(`${code}\n({ Topbar, AppSidebar, Dashboard, Sales, Payments, AuthScreen, PaymentForm, Table, Metric, ownerTabs, tabIcons, sharedUi });`, { loader: "jsx" }).code, { ...bindings, ...chartComponents, ...businessComponents, PharmacyDetail, today: () => "2026-12-07" });

// Topbar uses <h1>
const topbarHtml = renderToStaticMarkup(React.createElement(ui.Topbar, { activeTab: "Dashboard", loading: false, message: "", theme: "light", toggleTheme: () => {} }));
assert.match(topbarHtml, /<h1>Ringkasan<\/h1>/, "Topbar must render page heading as visible <h1>");

// AppSidebar: expanded by default, no duplicate Ringkasan group heading, distinct icons, Botanical Ledger subtitle
const sidebarHtml = renderToStaticMarkup(React.createElement(ui.AppSidebar, { user: { email: "pemilik@test.id" }, tabs: ui.ownerTabs, activeTab: "Start", setActiveTab: () => {} }));
assert.match(sidebarHtml, /<details class="more-navigation" open="">/, "Navigation menu should be expanded so Ringkasan and secondary pages are immediately accessible");
assert.match(sidebarHtml, /class="brand-subtitle">Konsinyasi Apotek<\/span>/, "Desktop sidebar brand block should display Konsinyasi Apotek subtitle");
assert.doesNotMatch(sidebarHtml, /<span class="nav-group-label"[^>]*>Ringkasan<\/span>\s*<button[^>]*>[\s\S]*?Ringkasan/, "Do not duplicate Ringkasan label directly above single Ringkasan button");
const iconSet = new Set(ui.ownerTabs.map((tab) => ui.tabIcons[tab]));
assert.equal(iconSet.size, 10, "All 10 consolidated owner workspace tabs must use distinct icons");

// Sales & Payments newest date first
const multiDateData = {
  ...reports.emptyData(),
  products: [{ id: "p1", name: "Madu Herbal", purchase_price: 50000, selling_price: 80000 }],
  pharmacies: [{ id: "a1", name: "Apotek A" }],
  salesReports: [
    { id: "s1", code: "S001", date: "2026-12-02", pharmacy_id: "a1", created_at: "2026-12-02T09:00:00Z" },
    { id: "s2", code: "S002", date: "2026-12-06", pharmacy_id: "a1", created_at: "2026-12-06T09:00:00Z" },
  ],
  salesItems: [
    { id: "si1", report_id: "s1", product_id: "p1", quantity_sold: 1, purchase_price: 50000, selling_price: 80000 },
    { id: "si2", report_id: "s2", product_id: "p1", quantity_sold: 2, purchase_price: 50000, selling_price: 80000 },
  ],
  payments: [
    { id: "pay1", code: "PAY001", date: "2026-12-01", pharmacy_id: "a1", amount_paid: 50000, created_at: "2026-12-01T09:00:00Z" },
    { id: "pay2", code: "PAY002", date: "2026-12-06", pharmacy_id: "a1", amount_paid: 90000, created_at: "2026-12-06T09:00:00Z" },
  ],
  deliveryBatches: [{ id: "d1", code: "DB001", date: "2026-11-01", pharmacy_id: "a1" }],
  deliveryItems: [{ id: "di1", batch_id: "d1", product_id: "p1", quantity_sent: 10, purchase_price: 50000 }],
};
const salesHtml = renderToStaticMarkup(React.createElement(ui.Sales, { data: multiDateData, filters: { month: "2026-12" }, setFilters: () => {}, run: () => {}, userId: "u", businessId: "b" }));
assert.ok(salesHtml.indexOf("6 Des 2026") !== -1 && salesHtml.indexOf("6 Des 2026") < salesHtml.indexOf("2 Des 2026"), "Sales history must show formatted Indonesian dates newest first");
const paymentsHtml = renderToStaticMarkup(React.createElement(ui.Payments, { data: multiDateData, filters: { month: "2026-12" }, setFilters: () => {}, run: () => {}, userId: "u", businessId: "b" }));
assert.ok(paymentsHtml.indexOf("6 Des 2026") !== -1 && paymentsHtml.indexOf("6 Des 2026") < paymentsHtml.indexOf("1 Des 2026"), "Payments history must show formatted Indonesian dates newest first");

// PharmacyDetail short tab label + unit suffix
const detailHtml = renderToStaticMarkup(React.createElement(PharmacyDetail, { data: multiDateData, pharmacyId: "a1", openQuick: () => {}, Table: ui.Table, Metric: ui.Metric }));
assert.match(detailHtml, />Pembayaran<\/button>/, "PharmacyDetail tab should use compact 'Pembayaran' label to avoid 2-row tab wrapping on 375px");
assert.match(detailHtml, /7 unit/, "PharmacyDetail stock rows should include explicit unit label");

// DailyHome subtitles + icon badges + chip links + single pharmacy selector (no duplicate heading)
const dailyHtml = renderToStaticMarkup(React.createElement(businessComponents.DailyHome, { data: multiDateData, pharmacyId: "a1", setPharmacyId: () => {}, openQuick: () => {}, openPharmacy: () => {}, navigate: () => {}, ui: ui.sharedUi }));
assert.match(dailyHtml, /daily-action-icon/, "Daily actions should include tinted icon badge containers");
assert.match(dailyHtml, /daily-secondary-chip/, "Daily secondary shortcuts should render as styled chips");
assert.match(dailyHtml, /aria-label="Apotek"/, "DailyHome must keep accessible Apotek combobox label");
assert.doesNotMatch(dailyHtml, /class="pharmacy-name"/, "DailyHome must not duplicate pharmacy title above the styled Lookup selector");

// Dashboard Bento KPI classes + single-series current-month terracotta bar highlight
const dashboardHtml = renderToStaticMarkup(React.createElement(ui.Dashboard, { data: multiDateData, filters: { month: "2026-12", pharmacyId: "" }, setFilters: () => {}, openQuick: () => {}, openPharmacy: () => {} }));
assert.equal((dashboardHtml.match(/class="metric-breakdown"/g) || []).length, 6, "Dashboard must preserve all 6 KPI breakdown cards");
assert.match(dashboardHtml, /featured[^"]*hero-metric hero-metric-lead|hero-metric hero-metric-lead/, "Penjualan must render as lead hero Bento card");
assert.equal((dashboardHtml.match(/(?:^|[\s"])hero-metric(?=[\s"])/g) || []).length, 2, "Penjualan and Keuntungan must both render as top Bento hero cards");
assert.match(dashboardHtml, /\bmetric-span-mobile\b/, "Sisa stok must span full width on 360-600px mobile Bento for balanced middle 2x2 grid");
const trendHtml = renderToStaticMarkup(React.createElement(chartComponents.DashboardTrend, {
  title: "Pendapatan", unit: "Rp", format: (v) => String(v), currentMonth: "2026-12",
  rows: [{ month: "2026-11", omzet: 500000 }, { month: "2026-12", omzet: 300000 }],
  series: [{ key: "omzet", label: "Penjualan" }],
}));
assert.match(trendHtml, /class="chart-column chart-color-0 is-current"/, "Single-series bar chart should highlight active current month with is-current");

// AuthScreen split editorial card + polish
const authHtml = renderToStaticMarkup(React.createElement(ui.AuthScreen, { theme: "light", toggleTheme: () => {} }));
assert.match(authHtml, /shell-split/, "AuthScreen must render Botanical Ledger split layout");
assert.match(authHtml, /shell-brand-panel/, "AuthScreen must render deep-forest brand panel");
assert.match(authHtml, /Masuk ke akun/, "AuthScreen form panel must render Masuk ke akun heading");
assert.match(authHtml, /name="email"/, "AuthScreen email input needs name attribute");
assert.match(authHtml, /spellcheck="false"/i, "AuthScreen email input should disable spellcheck");
assert.match(authHtml, /Tampilkan kata sandi/, "AuthScreen should provide password visibility toggle");

// PaymentForm currency prefix
const payFormHtml = renderToStaticMarkup(React.createElement(ui.PaymentForm, { data: multiDateData, defaultPharmacyId: "a1", clear: () => {}, onSave: async () => ({ ok: true }) }));
assert.match(payFormHtml, /currency-prefix/, "PaymentForm amount input should display inline Rp currency prefix");

// Visual inspection polish guards
assert.match(css, /\.mobile-nav button:hover:not\(:disabled\)/, "Mobile bottom nav buttons must override base primary hover fill");
assert.match(css, /\.pharmacy-statement > h4/, "Collections statement pharmacy heading must outrank eyebrow");
assert.match(css, /\.month-picker-label-short/, "MonthFilter must provide compact month display on 360-600px viewports");
assert.equal(chartComponents.dashboardMonthLabel("2026-12", "medium"), "Des 2026", "Medium month format should prevent 375px truncation");

console.log("UI/UX audit regression checks passed");
