import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createOutbox } from "../src/outbox.js";
import { normalizeWhatsAppPhone, formatStatementMessage, formatReceiptMessage } from "../src/whatsapp.js";

// --- Task 1: Cache-first safe queueing (writeVerified), per-pharmacy outbox skip & WhatsApp hardening ---

// 1a. Cache-first mount hydration sets writeContext(user, business, false) so saves queue safely without flushing prematurely
const dataSource = readFileSync(new URL("../src/data.js", import.meta.url), "utf8");
const mainSource = readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8");
assert.match(dataSource, /export function setWriteContext\(userId,\s*businessId,\s*verified\s*=\s*true\)/, "setWriteContext must accept verified flag defaulting to true");
assert.match(dataSource, /writeVerified\s*&&\s*scope\s*===\s*writeScope/, "pendingWrites.isActive must require writeVerified === true");
assert.match(mainSource, /setWriteContext\(user\.id,\s*cached\.business\.id,\s*false\)/, "Mount cache hydration must set unverified write context so slow-network saves queue locally instead of throwing");

// Test real runtime behavior of src/data.js with stubbed localStorage
const store = new Map();
const origStorage = globalThis.localStorage;
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
try {
  const { setWriteContext, pendingWrites, saveSale } = await import("../src/data.js");
  setWriteContext("u-cache", "b-cache", false);
  const res = await saveSale({ request_id: "req-cache-1", date: "2026-12-08", pharmacy_id: "ph1", notes: "", items: [{ product_id: "p1", quantity_sold: 2 }] }, "b-cache");
  assert.equal(res.queued, true, "Save during unverified cache-first boot must queue locally instead of failing");
  assert.equal(pendingWrites.entries("u-cache:b-cache").length, 1);
  assert.equal(await pendingWrites.flush("u-cache:b-cache"), 0, "Unverified cache-first context must NOT auto-flush writes before live membership confirms");
  setWriteContext("", "", false);
} finally {
  if (origStorage === undefined) delete globalThis.localStorage;
  else globalThis.localStorage = origStorage;
}

// 1b. Outbox flush must skip a failed pharmacy's entries without blocking unrelated pharmacies
{
  const values = new Map();
  const storage = { getItem: (k) => values.get(k) ?? null, setItem: (k, v) => values.set(k, v) };
  let online = false;
  const sent = [];
  const box = createOutbox({
    storage: () => storage,
    isOnline: () => online,
    isActive: () => true,
    send: async (name, args) => {
      sent.push(args.p_request_id);
      if (args.p_request_id === "a-1") throw Object.assign(new Error("Stock negative"), { code: "23514" });
      return { id: args.p_request_id };
    },
  });
  const doc = (id, pharmacyId) => ({ p_request_id: id, p_document: { business_id: "b1", date: "2026-12-08", pharmacy_id: pharmacyId, items: [{ product_id: "p1", quantity: 1 }] } });
  await box.submit("u1:b1", "save_sale", doc("a-1", "ph-a"));
  await box.submit("u1:b1", "save_sale", doc("a-2", "ph-a"));
  await box.submit("u1:b1", "save_sale", doc("b-1", "ph-b"));
  online = true;
  const flushed = await box.flush("u1:b1");
  assert.equal(flushed, 1, "Unrelated pharmacy ph-b must flush even when ph-a has a validation failure");
  assert.deepEqual(sent, ["a-1", "b-1"], "Second entry for failed ph-a must stay blocked while ph-b flushes");
  const remaining = box.entries("u1:b1");
  assert.deepEqual(remaining.map((r) => [r.id, r.status]), [["a-1", "failed"], ["a-2", "pending"]]);

  // Subsequent flush without retryFailed still skips ph-a and flushes a new ph-c
  online = false;
  await box.submit("u1:b1", "save_sale", doc("c-1", "ph-c"));
  online = true;
  assert.equal(await box.flush("u1:b1"), 1, "Later flush must still skip failed ph-a and send unrelated ph-c");
  assert.deepEqual(box.entries("u1:b1").map((r) => r.id), ["a-1", "a-2"]);
}

// 1c. WhatsApp phone normalization (+6208...) & header markdown sanitization
assert.equal(normalizeWhatsAppPhone("+620812-3456-7890"), "6281234567890", "Strip redundant 0 after country code 62");
assert.equal(normalizeWhatsAppPhone("62081398765432"), "6281398765432");
assert.equal(normalizeWhatsAppPhone("62 021 5551234"), "62215551234");
const boldBrandStmt = formatStatementMessage({ pharmacy: { name: "Apotek *Sehat*" }, asOf: "2026-12-08", outstanding: 50000, credit: 0, rows: [] }, "FIFA *Herbal* _Plus_");
assert.match(boldBrandStmt, /^\*Ringkasan Tagihan — FIFA Herbal Plus\*/, "Bold WhatsApp header must not break on *, _, ~ inside business name");
const boldBrandReceipt = formatReceiptMessage({ kind: "payment", pharmacy: "Apotek A", date: "2026-12-08", amount: 50000 }, "FIFA *Herbal*~1");
assert.match(boldBrandReceipt, /^\*Bukti Pembayaran — FIFA Herbal1\*/, "Receipt WhatsApp header must strip markdown breakers inside bold span");

// --- Task 2: Performance core, smart polling, memoization & FK error mapping ---
const reportsMod = await import("../src/reports.js");
assert.equal(typeof reportsMod.dataFingerprint, "function", "src/reports.js must export dataFingerprint(data)");
const fpA = reportsMod.dataFingerprint({ ...reportsMod.emptyData(), products: [{ id: "p1", name: "A", selling_price: 10000 }] });
const fpB = reportsMod.dataFingerprint({ ...reportsMod.emptyData(), products: [{ id: "p1", name: "A", selling_price: 10000 }] });
const fpC = reportsMod.dataFingerprint({ ...reportsMod.emptyData(), products: [{ id: "p1", name: "A", selling_price: 12000 }] });
assert.equal(fpA, fpB, "Identical datasets must produce identical dataFingerprint");
assert.notEqual(fpA, fpC, "Changed field must change dataFingerprint");

// Verify dashboardOverview produces consistent results and avoids duplicate month computation
const reportsSource = readFileSync(new URL("../src/reports.js", import.meta.url), "utf8");
assert.match(reportsSource, /const jakartaDateFormatter = new Intl\.DateTimeFormat/, "today() must reuse hoisted Intl.DateTimeFormat instead of allocating per call");
assert.match(reportsSource, /const idCollator = new Intl\.Collator/, "groupAgedStock must reuse hoisted Intl.Collator");

// Smart background polling & error mapping checks in src/main.jsx
assert.match(mainSource, /if \(!document\.hidden\) void reconnect\(\)/, "Outbox 30s interval must pause when document is hidden");
assert.match(mainSource, /pendingWrites\.entries\(writeScope\)\.length === 0/, "reconnect() must short-circuit before setSyncing(true) when outbox is empty");
assert.match(mainSource, /visibilitychange/, "App must sync cleanly on mobile/tab visibilitychange");
assert.match(mainSource, /dialog-open/, "Quiet background refresh should defer while a form dialog is actively open");
assert.match(mainSource, /23503|foreign key constraint/i, "friendlySupabaseError must map Postgres 23503 FK errors to friendly Indonesian guidance");

const detailSource = readFileSync(new URL("../src/PharmacyDetail.jsx", import.meta.url), "utf8");
assert.match(detailSource, /useMemo/, "PharmacyDetail must memoize derived stock, balances, deliveries, sales, payments, and returns");

// --- Task 3: Caret-preserving number input, clear buttons, month reset, shelf-count draft, beforeunload & hygiene ---
const { editFormattedNumber, formatDigits } = await import("../src/numberInput.js");
assert.equal(formatDigits("50000"), "50.000");
assert.equal(formatDigits("0"), "0");
assert.equal(formatDigits(""), "");
// Mid-string insertion: "50.000" -> type "2" after "5" => "520.000", caret after "52" (index 2)
assert.deepEqual(editFormattedNumber("520.000", 2, "50000"), { digits: "520000", formatted: "520.000", caret: 2 });
// Mid-string insertion crossing thousands: "5.000" -> type "2" after "5" => "52.000", caret after "52" (index 2)
assert.deepEqual(editFormattedNumber("52.000", 2, "5000"), { digits: "52000", formatted: "52.000", caret: 2 });
// Backspace right after separator ".": prev "50000" ("50.000"), deleting "." yields "50000" at selectionEnd 2 -> deletes '0' -> "5.000", caret 1
assert.deepEqual(editFormattedNumber("50000", 2, "50000"), { digits: "5000", formatted: "5.000", caret: 1 });
// Mid-string digit delete: prev "150000" ("150.000") deleting "5" -> "10.000" at selectionEnd 1 -> "10.000", caret 1
assert.deepEqual(editFormattedNumber("10.000", 1, "150000"), { digits: "10000", formatted: "10.000", caret: 1 });
// Paste currency string at end
assert.deepEqual(editFormattedNumber("Rp 125.000", 10, ""), { digits: "125000", formatted: "125.000", caret: 7 });
// Forward Delete right before separator ".": prev "50000" ("50|.000"), deleting "." with deleteContentForward at pos 2 deletes the next digit ('0') -> "5.0|00", caret 3
assert.deepEqual(editFormattedNumber("50000", 2, "50000", "deleteContentForward"), { digits: "5000", formatted: "5.000", caret: 3 });
// Empty clears cleanly
assert.deepEqual(editFormattedNumber("", 0, "5"), { digits: "", formatted: "", caret: 0 });

assert.match(mainSource, /Combobox\.Clear/, "Optional Lookup comboboxes must render Combobox.Clear for 1-tap clearing");
assert.match(mainSource, /Autocomplete\.Clear/, "Optional freeform Lookup inputs must render Autocomplete.Clear");
assert.match(mainSource, /month-clear-btn/, "MonthFilter must offer a compact reset button to switch back to Semua bulan");
assert.match(mainSource, /allowAll=\{false\}/, "Dashboard MonthFilter should keep allowAll={false} since Dashboard always shows a month");
assert.match(mainSource, /_countMode/, "SaleForm must persist Shelf-Count mode inside the form draft");
assert.match(mainSource, /_shelfCounts/, "SaleForm must persist Shelf-Count quantities inside the form draft");
assert.match(mainSource, /beforeunload/, "useFormDraft must guard unsaved dirty drafts with beforeunload");
assert.match(mainSource, /label="Pembayaran diterima \(Rp\)"[^>]*min="1"/, "PaymentForm amount field must enforce min='1'");
assert.match(mainSource, /label="Jumlah dibayar \(Rp\)"[^>]*min="1"/, "SupplierPaymentForm amount field must enforce min='1'");
assert.match(mainSource, /label="Jumlah pengeluaran \(Rp\)"[^>]*min="1"/, "ExpenseForm amount field must enforce min='1'");
assert.match(mainSource, /label="Nomor batch"[^>]*spellCheck=\{false\}/, "Batch number input should disable spellCheck");
assert.match(mainSource, /label="Referensi"[^>]*spellCheck=\{false\}/, "Reference input should disable spellCheck");
assert.match(mainSource, /toLocaleString\("id-ID",\s*\{\s*timeZone:\s*"Asia\/Jakarta"\s*\}\)/, "Audit timestamp must format in Asia/Jakarta timezone");
assert.doesNotMatch(mainSource, /import\s*\{[^}]*\bOwnerControls\b[^}]*\}\s*from\s*"\.\/BusinessTools\.jsx"/, "Remove unused OwnerControls import from src/main.jsx");

// --- Task 4: Modal Back lifecycle, accessibility, print title & BusinessTools polish ---
assert.match(mainSource, /onHide=\{closeForm\}/, "CrudPage Dialog must pass onHide={closeForm} so tab hide clears formOpen without firing returnToStart");
assert.match(mainSource, /button,\s*a\[href\],\s*input,\s*select,\s*textarea,\s*summary/, "Dialog containFocus must include links and <summary> elements");
assert.match(mainSource, /aria-labelledby=\{headingId\}/, "Dialog must link its heading via aria-labelledby");
assert.match(mainSource, /data-autofocus/, "ConfirmDialog must mark safe Batal button with data-autofocus");
assert.match(mainSource, /restoreFocus/, "Dialog must support restoreFocus so mobile Menu navigation does not steal focus back to Menu button");
assert.match(mainSource, /function ConfirmDialog[\s\S]*?popstate/, "ConfirmDialog must dismiss cleanly on browser Back (popstate)");
assert.match(mainSource, /function RenameMemberDialog[\s\S]*?popstate/, "RenameMemberDialog must dismiss cleanly on browser Back (popstate)");

const businessToolsSource = readFileSync(new URL("../src/BusinessTools.jsx", import.meta.url), "utf8");
assert.match(businessToolsSource, /Pilih apotek terlebih dahulu/, "DailyHome must explain why transaction buttons are disabled when no pharmacy is selected");
assert.match(businessToolsSource, /Gagal menyalin/, "Copy buttons must show feedback when clipboard write fails");
assert.match(businessToolsSource, /clearTimeout\(copyTimer\.current\)/, "Copy feedback timers must clear prior timers and clean up on unmount");
assert.match(businessToolsSource, /document\.title = `Tagihan /, "PharmacyStatement print must set a descriptive temporary document.title for saved PDFs");

// --- Task 5: CSS craft — mobile combobox, clear buttons, origin-aware popovers, touch hover gating, reduced-motion, print & content-visibility ---
const cssSource = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
assert.match(cssSource, /--ease-out:\s*cubic-bezier\(0\.23,\s*1,\s*0\.32,\s*1\)/, "styles.css must define --ease-out custom easing token");
assert.match(cssSource, /\.button-link:active\s*\{\s*transform:\s*scale\(0\.97\)/, "button-link must provide tactile :active scale(0.97) feedback");
assert.match(cssSource, /\.lookup-positioner\s*\{[^}]*width:\s*max\(var\(--anchor-width\)/, "lookup-positioner must expand cleanly on narrow 2-column mobile filters");
assert.match(cssSource, /\.lookup-options\s*\{[^}]*transform-origin:\s*var\(--transform-origin\)/, "lookup-options popovers must be origin-aware");
assert.match(cssSource, /\.lookup-options\[data-starting-style\]/, "lookup-options must animate entry/exit via Base UI starting/ending style");
assert.match(cssSource, /@media \(max-width: 600px\)[\s\S]*?\.lookup-options,\s*\.lookup-list\s*\{\s*max-height:\s*min\(180px,\s*var\(--available-height\)\)/, "Mobile combobox options and list must both respect var(--available-height) to prevent clipping");
assert.match(cssSource, /\.lookup-clear\b/, "styles.css must style 1-tap lookup clear buttons");
assert.match(cssSource, /\.month-clear-btn\b/, "styles.css must style MonthFilter Semua reset button");
assert.match(cssSource, /\.month-stepper:has\(\.month-picker-native:focus-visible\)/, "MonthFilter native input must render a visible focus ring");
assert.match(cssSource, /@media \(hover: hover\) and \(pointer: fine\)/, "Hover transforms/fills must be gated behind fine-pointer hover media query");
assert.match(cssSource, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?transition-property:\s*color,\s*background-color,\s*border-color,\s*opacity/, "prefers-reduced-motion must preserve gentle color/opacity cues while removing movement");
assert.match(cssSource, /scroll-padding-bottom:\s*140px/, "Mobile full-screen dialogs must add scroll-padding-bottom for sticky summaries");
assert.match(cssSource, /content-visibility:\s*auto/, "Table rows should opt into content-visibility: auto for large unpaginated ledgers");
assert.match(cssSource, /@media print[\s\S]*?body\.printing-statement #pharmacy-statement\s*\{[^}]*position:\s*static !important/, "Print statement must use position: static for clean multi-page pagination");
assert.match(cssSource, /@media print[\s\S]*?border-color:\s*#cccccc !important/, "Print statement table cells must reset border-color to light gray for Dark Mode prints");

// --- Task 6: Installable PWA manifest + PNG icons, React.lazy chunks, sw-assets.json precache & v2026-12-08.3 ---
const { existsSync } = await import("node:fs");
const htmlSource = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const swSource = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
const viteSource = readFileSync(new URL("../vite.config.js", import.meta.url), "utf8");

assert.ok(existsSync(new URL("../public/manifest.webmanifest", import.meta.url)), "public/manifest.webmanifest must exist for installable PWA");
const manifest = JSON.parse(readFileSync(new URL("../public/manifest.webmanifest", import.meta.url), "utf8"));
assert.equal(manifest.short_name, "FIFA Herbal");
assert.equal(manifest.display, "standalone");
assert.equal(manifest.theme_color, "#17503b");
assert.equal(manifest.background_color, "#f6f2ea");
assert.ok(manifest.icons.some((icon) => icon.sizes === "192x192"), "Manifest must include 192x192 icon");
assert.ok(manifest.icons.some((icon) => icon.sizes === "512x512"), "Manifest must include 512x512 icon");
for (const iconPath of ["../public/icons/icon-192.png", "../public/icons/icon-512.png", "../public/icons/apple-touch-icon-180.png"]) {
  const bytes = readFileSync(new URL(iconPath, import.meta.url));
  assert.deepEqual([...bytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], `${iconPath} must be a valid PNG file`);
}
assert.match(htmlSource, /<link\s+rel="manifest"\s+href="\/manifest\.webmanifest"/i, "index.html must link /manifest.webmanifest");
assert.match(htmlSource, /<link\s+rel="apple-touch-icon"[^>]*href="\/icons\/apple-touch-icon-180\.png"/i, "index.html must link apple-touch-icon");
assert.match(mainSource, /React\.lazy\(\(\) => import\("\.\/PharmacyDetail\.jsx"\)\)/, "PharmacyDetail must be code-split via React.lazy");
assert.match(mainSource, /React\.lazy\(\(\) => import\("\.\/DashboardCharts\.jsx"\)/, "DashboardCharts must be code-split via React.lazy");
assert.match(viteSource, /sw-assets\.json/, "vite.config.js must emit sw-assets.json for offline lazy-chunk precaching");
assert.match(swSource, /sw-assets\.json/, "public/sw.js must precache lazy chunks from sw-assets.json");
assert.match(swSource, /manifest\.webmanifest/, "public/sw.js must cache manifest.webmanifest for offline PWA shell");
assert.equal(mainSource.match(/const APP_VERSION = "([^"]+)";/)?.[1], "2026-12-08.3");
assert.equal(swSource.match(/const SHELL_CACHE = "herbal-shell-([^"]+)";/)?.[1], "2026-12-08.3");

// --- Code Review Regression Guards ---
assert.match(mainSource, /label="Status stok"[^>]*clearable=\{false\}/, "Inventory Status stok sentinel selector must not expose clear button");
assert.match(mainSource, /label="Urutkan jumlah"[^>]*clearable=\{false\}/, "Inventory sort sentinel selector must not expose clear button");
assert.match(mainSource, /label="Jenis"[^\n]*clearable=\{false\}/, "InventoryMovements Jenis sentinel selector must not expose clear button");
assert.match(mainSource, /class ChunkErrorBoundary extends React\.Component/, "Lazy chunks must be wrapped in ChunkErrorBoundary so fetch failures do not crash the whole app");
assert.match(mainSource, /const hasOtherOpenDialog = Boolean\(document\.querySelector\?\.\("dialog\[open\]"\)\)/, "Closing one dialog must not strip body.dialog-open while another dialog remains open");
assert.match(cssSource, /\.active-pharmacy \.lookup-control\.has-selection\.has-clear:has\(\.lookup-input\[aria-expanded="false"\]\) > \.lookup-selection\s*\{\s*padding-inline-end:\s*46px;/, "Mulai active pharmacy display must reserve right padding for clear button on desktop/tablet");
assert.match(cssSource, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.lookup-clear:active:not\(:disabled\)\s*\{\s*transform:\s*translateY\(-50%\);/, "Reduced motion must preserve vertical centering translateY(-50%) on lookup-clear press");
assert.match(cssSource, /@media print[\s\S]*?body\.printing-statement \.pending-panel[\s\S]*?body\.printing-statement \.error-panel/, "Print statement must hide offline pending and error banners");
assert.match(cssSource, /@media print[\s\S]*?body\.printing-statement th,\s*body\.printing-statement td\s*\{[^}]*position:\s*static !important/, "Print statement must disable sticky positioning on th");

// Outbox retryFailed coalescing: calling flush(scope, { retryFailed: true }) while non-retry flush is running must still retry failed entries
{
  const vals = new Map();
  const storage = { getItem: (k) => vals.get(k) ?? null, setItem: (k, v) => vals.set(k, v) };
  let releaseFirst;
  let shouldFailA = true;
  let online = false;
  const mk = (id, ph) => ({ p_request_id: id, p_document: { business_id: "b1", date: "2026-12-08", pharmacy_id: ph, items: [{ product_id: "p1", quantity: 1 }] } });
  const box = createOutbox({
    storage: () => storage,
    isOnline: () => online,
    isActive: () => true,
    send: async (_name, args) => {
      if (args.p_request_id === "a" && shouldFailA) throw Object.assign(new Error("fail a"), { code: "23514" });
      if (args.p_request_id === "b") await new Promise((r) => { releaseFirst = r; });
      return { id: args.p_request_id };
    },
  });
  await box.submit("u:b1", "save_sale", mk("a", "ph-a"));
  online = true;
  await box.flush("u:b1");
  online = false;
  await box.submit("u:b1", "save_sale", mk("b", "ph-b"));
  online = true;
  shouldFailA = false;
  const autoFlush = box.flush("u:b1");
  const manualRetry = box.flush("u:b1", { retryFailed: true });
  await new Promise((r) => setTimeout(r, 10));
  releaseFirst();
  await autoFlush;
  const retrySaved = await manualRetry;
  assert.equal(retrySaved, 2, "Manual retryFailed while auto-flush is running must wait and still retry failed entry");
  assert.equal(box.entries("u:b1").length, 0);
}

console.log("All v2026-12-08.3 polish tests passed");
