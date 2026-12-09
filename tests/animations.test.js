import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { transformSync } from "esbuild";
import {
  parseAnimatedNumeric,
  formatAnimatedNumeric,
  easeOutCubic,
  computeMonthDirection,
  computeStepDirection,
  computeStaggerIndex,
  prefersReducedMotion,
} from "../src/motion.js";

// --- 1. Pure motion helper tests & edge cases ---

// Currency parsing & formatting (positive, negative, zero, NBSP, regular space, large numbers)
{
  const pos = parseAnimatedNumeric("Rp\u00a01.250.000");
  assert.deepEqual(pos, { value: 1250000, isCurrency: true, currencySeparator: "\u00a0", suffix: "", decimals: 0 });
  assert.equal(formatAnimatedNumeric(pos, 1250000), "Rp\u00a01.250.000");
  assert.equal(formatAnimatedNumeric(pos, 500000), "Rp\u00a0500.000");
  assert.equal(formatAnimatedNumeric(pos, -16000), "-Rp\u00a016.000");
  assert.equal(formatAnimatedNumeric(pos, -0.0001), "Rp\u00a00", "Negative zero must format without stray minus sign");

  const neg = parseAnimatedNumeric("-Rp 240.000");
  assert.equal(neg.value, -240000);
  assert.equal(neg.isCurrency, true);
  assert.equal(formatAnimatedNumeric(neg, -240000), "-Rp 240.000");
  assert.equal(formatAnimatedNumeric(neg, 0), "Rp 0");

  const billion = parseAnimatedNumeric("Rp\u00a012.345.678.900");
  assert.equal(billion.value, 12345678900);
  assert.equal(formatAnimatedNumeric(billion, 12345678900), "Rp\u00a012.345.678.900");
}

// Units, plain numbers, percentages & decimals
{
  const units = parseAnimatedNumeric("1.240 unit");
  assert.equal(units.value, 1240);
  assert.equal(units.isCurrency, false);
  assert.equal(units.suffix, " unit");
  assert.equal(formatAnimatedNumeric(units, 850), "850 unit");

  const plain = parseAnimatedNumeric("42");
  assert.equal(plain.value, 42);
  assert.equal(formatAnimatedNumeric(plain, 1000), "1.000");

  const pct = parseAnimatedNumeric("94%");
  assert.equal(pct.value, 94);
  assert.equal(pct.suffix, "%");
  assert.equal(formatAnimatedNumeric(pct, 50), "50%");

  const dec = parseAnimatedNumeric("12,5%");
  assert.equal(dec.value, 12.5);
  assert.equal(dec.decimals, 1);
  assert.equal(formatAnimatedNumeric(dec, 6.25), "6,3%");

  const numInput = parseAnimatedNumeric(350);
  assert.equal(numInput.value, 350);
  assert.equal(formatAnimatedNumeric(numInput, 1200), "1.200");

  const plusVariance = parseAnimatedNumeric("+3 unit");
  assert.equal(plusVariance.value, 3);
  assert.equal(plusVariance.showPlus, true);
  assert.equal(formatAnimatedNumeric(plusVariance, 2), "+2 unit");
  assert.equal(formatAnimatedNumeric(plusVariance, 0), "0 unit");
  assert.equal(formatAnimatedNumeric(plusVariance, -1), "-1 unit");

  const positions = parseAnimatedNumeric("5 posisi");
  assert.equal(positions.value, 5);
  assert.equal(positions.suffix, " posisi");
  assert.equal(formatAnimatedNumeric(positions, 12), "12 posisi");

  const shortMonths = parseAnimatedNumeric("6 bln");
  assert.equal(shortMonths.value, 6);
  assert.equal(shortMonths.suffix, " bln");
  assert.equal(formatAnimatedNumeric(shortMonths, 3), "3 bln");

  const shipments = parseAnimatedNumeric("4 pengiriman");
  assert.equal(shipments.value, 4);
  assert.equal(shipments.suffix, " pengiriman");
  assert.equal(formatAnimatedNumeric(shipments, 10), "10 pengiriman");
}

// Non-numeric strings & boundary invalid inputs must return null safely
for (const invalid of ["", "   ", "Belum dialokasikan", "—", "7 Des 2026", "DB001", "Rp", null, undefined, NaN, Infinity, -Infinity, "99999999999999999"]) {
  assert.equal(parseAnimatedNumeric(invalid), null, `Non-numeric or unsafe value ${String(invalid)} must not parse as animatable number`);
}
assert.equal(formatAnimatedNumeric(null, 100), "");
assert.equal(formatAnimatedNumeric({ isCurrency: false, suffix: "", decimals: 0 }, NaN), "");

// Easing curve bounds & deceleration
assert.equal(easeOutCubic(-0.5), 0);
assert.equal(easeOutCubic(0), 0);
assert.equal(easeOutCubic(1), 1);
assert.equal(easeOutCubic(1.5), 1);
assert.ok(easeOutCubic(0.5) > 0.8 && easeOutCubic(0.5) < 0.95, "easeOutCubic must start fast and decelerate smoothly");
assert.ok(easeOutCubic(0.25) < easeOutCubic(0.5) && easeOutCubic(0.5) < easeOutCubic(0.75));

// Month direction calculation
assert.equal(computeMonthDirection("2026-11", "2026-12"), "next");
assert.equal(computeMonthDirection("2026-12", "2027-01"), "next");
assert.equal(computeMonthDirection("2026-12", "2026-11"), "prev");
assert.equal(computeMonthDirection("2026-01", "2025-12"), "prev");
assert.equal(computeMonthDirection("2026-12", ""), "reset");
assert.equal(computeMonthDirection("", "2026-12"), "next");
assert.equal(computeMonthDirection("2026-12", "2026-12"), "");

// Step direction & stagger clamping helpers
assert.equal(computeStepDirection(0, 3), "forward");
assert.equal(computeStepDirection(4, 1), "backward");
assert.equal(computeStepDirection(2, 2), "");
for (const bad of [[-1, 2], [2, -1], [NaN, 1], [1, Infinity], [null, 2]]) {
  assert.equal(computeStepDirection(bad[0], bad[1]), "", `Invalid indices ${bad} must return empty direction`);
}
assert.equal(computeStaggerIndex(0, 8), 0);
assert.equal(computeStaggerIndex(5, 8), 5);
assert.equal(computeStaggerIndex(20, 8), 7, "Stagger index must clamp to maxItems - 1 so long lists never feel sluggish");
assert.equal(computeStaggerIndex(-4, 8), 0);
assert.equal(computeStaggerIndex(NaN, 8), 0);
assert.equal(computeStaggerIndex(3, 0), 0);

// Reduced motion helper degrades safely outside browser
assert.equal(prefersReducedMotion(), false);

// --- 2. AnimatedValue & useSlidingIndicator runtime verification ---
const mainSource = readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8");
const helperSlice = mainSource.slice(mainSource.indexOf("function AnimatedValue("), mainSource.indexOf("function App("));

{
  let rafQueue = new Map();
  let nextRafId = 1;
  let canceledIds = [];
  let reduced = false;
  let stateVal, stateInitialized = false;
  const refs = [];
  let refIdx = 0;
  let pendingEffect = null;
  let activeCleanup = null;

  const { AnimatedValue } = runInNewContext(transformSync(`${helperSlice}\n({ AnimatedValue });`, { loader: "jsx" }).code, {
    useState(initial) {
      if (!stateInitialized) { stateVal = typeof initial === "function" ? initial() : initial; stateInitialized = true; }
      return [stateVal, (v) => { stateVal = typeof v === "function" ? v(stateVal) : v; }];
    },
    useRef(initial) { return refs[refIdx++] ||= { current: initial }; },
    useEffect(fn) { pendingEffect = fn; },
    parseAnimatedNumeric,
    formatAnimatedNumeric,
    easeOutCubic,
    prefersReducedMotion: () => reduced,
    requestAnimationFrame(cb) { const id = nextRafId++; rafQueue.set(id, cb); return id; },
    cancelAnimationFrame(id) { canceledIds.push(id); rafQueue.delete(id); },
  });

  function renderAnimated(value, duration = 320) {
    refIdx = 0;
    pendingEffect = null;
    const out = AnimatedValue({ value, duration });
    if (pendingEffect) {
      activeCleanup?.();
      activeCleanup = pendingEffect() || null;
    }
    return out;
  }

  // Initial mount renders exact value immediately (no 0 flash)
  assert.equal(renderAnimated("Rp\u00a0100.000"), "Rp\u00a0100.000");
  assert.equal(rafQueue.size, 0, "Initial mount must not schedule an interpolation RAF");

  // Value change schedules RAF interpolation from 100.000 -> 200.000
  renderAnimated("Rp\u00a0200.000");
  assert.equal(rafQueue.size, 1, "Numeric update must schedule requestAnimationFrame");
  const [[firstId, firstCb]] = [...rafQueue.entries()];
  rafQueue.delete(firstId);
  firstCb(1000); // t=0
  assert.equal(stateVal, "Rp\u00a0100.000");
  const [[midId, midCb]] = [...rafQueue.entries()];
  rafQueue.delete(midId);
  midCb(1160); // t=0.5 -> easeOutCubic(0.5) = 0.875 -> 187.500
  assert.equal(stateVal, "Rp\u00a0187.500", "Midpoint frame must follow easeOutCubic interpolation");

  // Rapid interruption mid-animation cancels previous RAF and smoothly continues from current display (187.500 -> 50.000)
  const pendingIdBeforeInterrupt = [...rafQueue.keys()][0];
  renderAnimated("Rp\u00a050.000");
  assert.ok(canceledIds.includes(pendingIdBeforeInterrupt), "Interrupting mid-animation must cancel prior RAF");
  const [[intStartId, intStartCb]] = [...rafQueue.entries()];
  rafQueue.delete(intStartId);
  intStartCb(2000); // t=0 starts cleanly at 187.500 (no snap back)
  assert.equal(stateVal, "Rp\u00a0187.500");
  const [[intEndId, intEndCb]] = [...rafQueue.entries()];
  rafQueue.delete(intEndId);
  intEndCb(2400); // t>=1 snaps cleanly to exact final target
  assert.equal(stateVal, "Rp\u00a050.000");
  assert.equal(rafQueue.size, 0, "Completed animation must stop scheduling frames");

  // Non-numeric switch updates immediately without scheduling RAF
  renderAnimated("Belum dialokasikan");
  assert.equal(stateVal, "Belum dialokasikan");
  assert.equal(rafQueue.size, 0);

  // Reduced motion updates numeric values immediately without RAF
  reduced = true;
  renderAnimated("Rp\u00a0999.000");
  assert.equal(stateVal, "Rp\u00a0999.000");
  assert.equal(rafQueue.size, 0, "prefers-reduced-motion must skip numeric RAF roll");

  // StrictMode double-effect re-run must NOT abort numeric roll
  reduced = false;
  renderAnimated("Rp\u00a01.000.000");
  assert.equal(rafQueue.size, 1);
  activeCleanup?.(); // Simulate StrictMode unmount cleanup before first frame runs
  assert.equal(rafQueue.size, 0);
  activeCleanup = pendingEffect() || null; // Simulate StrictMode immediate re-mount effect
  assert.equal(rafQueue.size, 1, "StrictMode effect re-run must reschedule RAF instead of snapping");
  const [[smId, smCb]] = [...rafQueue.entries()];
  rafQueue.delete(smId);
  smCb(5000);
  assert.equal(stateVal, "Rp\u00a0999.000");
  const [[smEndId, smEndCb]] = [...rafQueue.entries()];
  rafQueue.delete(smEndId);
  smEndCb(5400);
  assert.equal(stateVal, "Rp\u00a01.000.000");

  // Non-primitive JSX element passthrough must not coerce to "[object Object]"
  const fakeElement = { $$typeof: Symbol.for("react.element"), type: "span" };
  assert.equal(renderAnimated(fakeElement), fakeElement, "JSX element value must pass through untouched");
}

// useSlidingIndicator measures active button, tracks conditional mount (ready flag), and clears when hidden
{
  let indicatorState = null;
  let resizeCb = null;
  let disconnected = false;
  const observedTargets = [];
  let activeButton = { offsetLeft: 5, offsetTop: 5, offsetWidth: 120, offsetHeight: 38 };
  const fakeContainer = { querySelector: () => activeButton };
  let cleanup;
  const runHook = (key, ready = true) => {
    const mod = runInNewContext(transformSync(`${helperSlice}\n({ useSlidingIndicator });`, { loader: "jsx" }).code, {
      useState(initial) { return [indicatorState ?? initial, (v) => { indicatorState = typeof v === "function" ? v(indicatorState) : v; }]; },
      useEffect(fn) { cleanup = fn(); },
      ResizeObserver: class { constructor(cb) { resizeCb = cb; } observe(t) { observedTargets.push(t); } disconnect() { disconnected = true; } },
    });
    return mod.useSlidingIndicator({ current: ready ? fakeContainer : null }, key, ready);
  };
  // Conditional container not mounted yet (ready=false) -> null cleanly
  runHook("30", false);
  assert.equal(indicatorState, null, "Unmounted conditional control must keep indicator null");
  // Conditional container mounts (ready=true, same key) -> measures & observes both container and active button
  runHook("30", true);
  assert.deepEqual({ ...indicatorState }, { x: 5, y: 5, width: 120, height: 38 });
  assert.ok(observedTargets.includes(fakeContainer) && observedTargets.includes(activeButton), "ResizeObserver must observe both container and active button for font/label resizes");
  activeButton = { offsetLeft: 131, offsetTop: 5, offsetWidth: 140, offsetHeight: 38 };
  resizeCb();
  assert.deepEqual({ ...indicatorState }, { x: 131, y: 5, width: 140, height: 38 }, "Indicator tracks active button move");
  activeButton = { offsetLeft: 0, offsetTop: 0, offsetWidth: 0, offsetHeight: 0 };
  resizeCb();
  assert.equal(indicatorState, null, "Hidden tab resets indicator cleanly so reopening snaps without flying from 0,0");
  cleanup?.();
  assert.equal(disconnected, true, "Cleanup disconnects ResizeObserver");
}

// --- 3. Comprehensive Animation & Motion System Guard Checks ---
const htmlSource = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const cssSource = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
const businessSource = readFileSync(new URL("../src/BusinessTools.jsx", import.meta.url), "utf8");
const chartSource = readFileSync(new URL("../src/DashboardCharts.jsx", import.meta.url), "utf8");
const detailSource = readFileSync(new URL("../src/PharmacyDetail.jsx", import.meta.url), "utf8");
const quickSearchSource = readFileSync(new URL("../src/QuickSearch.jsx", import.meta.url), "utf8");

// Intro boot splash in index.html
assert.match(htmlSource, /@keyframes bootCardIn/, "index.html boot shell must animate card entrance");
assert.match(htmlSource, /@keyframes bootLeafDraw/, "index.html boot seal must draw botanical leaf");
assert.match(htmlSource, /pathLength="1"/, "index.html boot leaf SVG paths must normalize length to avoid clipped dash gaps");
assert.match(htmlSource, /@keyframes bootSealPulseDark/, "index.html dark mode boot seal must pulse with mint-evergreen halo");
assert.match(htmlSource, /@keyframes bootBar/, "index.html boot shell must display animated top loading beam");
assert.match(htmlSource, /@media \(prefers-reduced-motion: reduce\)/, "index.html boot splash must respect prefers-reduced-motion");

// Motion design tokens & smooth theme crossfade in styles.css
assert.match(cssSource, /interpolate-size:\s*allow-keywords;/, "Root must opt into smooth native disclosure sizing");
assert.match(cssSource, /--ease-smooth-out:\s*cubic-bezier\(0\.22,\s*1,\s*0\.36,\s*1\)/, "Define smooth-out easing token");
assert.match(cssSource, /html\.theme-transitioning/, "Theme switch must crossfade surfaces smoothly");
assert.match(cssSource, /\.shell-split \.shell-brand-rule\s*\{[\s\S]*?ruleDraw/, "Auth split intro must animate brand rule draw");
assert.match(cssSource, /\.sidebar\s*\{[\s\S]*?sidebarEnter/, "Desktop sidebar must animate workspace intro");
assert.match(cssSource, /\.mobile-nav\s*\{[\s\S]*?mobileNavEnter/, "Mobile bottom dock must slide up on workspace intro");

// Loading states
assert.match(cssSource, /\.topbar\[data-loading="true"\]::after[\s\S]*?loadingBeam/, "Topbar must render animated loading beam across desktop & mobile");
assert.match(cssSource, /\.pending-panel\[data-syncing="true"\]::before[\s\S]*?loadingBeam/, "Pending outbox panel must animate syncing beam");
assert.match(cssSource, /\.skeleton-line[\s\S]*?skeletonShimmer/, "Skeleton loaders must shimmer smoothly");
assert.match(cssSource, /form\[aria-busy="true"\] button\[type="submit"\]::after/, "Busy submit buttons must show progress sheen");

// Tab, sub-tab & menu transitions (sticky-safe backwards fill, never forwards on containers!)
assert.match(cssSource, /\.tab-page:not\(\[hidden\]\)\s*\{\s*animation:\s*tabPageEnter[^;]*backwards;/, "TabPage transition must use backwards fill so position:sticky descendants never break");
assert.match(cssSource, /\.subtab-stage\s*\{\s*animation:\s*subtabEnter[^;]*backwards;/, "Subtab transition must use backwards fill for sticky safety");
assert.match(cssSource, /\.sliding-pill\s*\{/, "Sliding active pill indicator must be styled");
assert.match(cssSource, /\.sidebar nav button::before[\s\S]*?\.sidebar nav button\.active::before/, "Sidebar menu must animate active botanical-gold indicator");
assert.match(cssSource, /\.mobile-nav button\[aria-current="page"\] svg[\s\S]*?mobileNavIconPop/, "Mobile nav icon must pop on active tab change");

// Native Dialogs, Disclosures, Charts, Text & Alerts
assert.match(cssSource, /@starting-style\s*\{\s*\.dialog-panel\[open\]/, "Dialogs must animate open/close via @starting-style + allow-discrete");
assert.match(cssSource, /details::details-content/, "Accordions and disclosures must animate height smoothly");
assert.match(cssSource, /\.month-picker-label\[data-dir="next"\]/, "Month filter must slide directionally on next month");
assert.match(cssSource, /\.month-picker-label\[data-dir="prev"\]/, "Month filter must slide directionally on previous month");
assert.match(cssSource, /\.error-panel\s*\{\s*animation:\s*errorShake/, "Errors must trigger crisp horizontal shake");
assert.match(cssSource, /\.dashboard-chart\[open\] \.chart-column[\s\S]*?chartBarGrow/, "Chart bars must grow upward from zero axis");
assert.match(cssSource, /\.dashboard-chart\[open\] \.chart-line[\s\S]*?chartLineDraw/, "Chart trend lines must draw smoothly");
assert.match(cssSource, /\.ranking-track b[\s\S]*?rankBarGrow/, "Ranking bars must grow smoothly from axis");
assert.match(cssSource, /\.theme-toggle \.theme-toggle-label\s*\{\s*display:\s*none;\s*\}/, "Mobile <=600px must hide only theme toggle text label, keeping animated icon visible");
assert.match(cssSource, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.dialog-panel:not\(\.dialog-compact\)/, "Reduced motion must neutralize mobile full-screen sheet transforms");
assert.match(cssSource, /@media print\s*\{\s*\*\s*\{\s*animation:\s*none !important;\s*transition:\s*none !important;/, "Print stylesheet must disable animations");

// Component wiring checks
assert.match(mainSource, /<h1 key=\{activeTab\}>/, "Topbar h1 must key on activeTab to animate heading text swap");
assert.match(mainSource, /data-loading=\{loading \? "true" : undefined\}/, "Topbar must expose data-loading for progress beam");
assert.match(mainSource, /<AnimatedValue value=\{formattedValue\} \/>/, "Metric must roll numeric values with AnimatedValue");
assert.match(mainSource, /className="subtab-stage"/, "Workspace sub-tabs must wrap view panels in animated subtab-stage");
assert.match(mainSource, /className="sliding-pill"/, "Segmented controls and workspace sub-tabs must render sliding pill");
assert.match(businessSource, /className="statement-stage"/, "Collections pharmacy statement must animate on selection change");
assert.match(chartSource, /pathLength=\{1\}/, "Dashboard trend polyline must set pathLength=1 for SVG stroke draw");
assert.match(chartSource, /chart-point-detail-inner/, "Chart point hover/click detail must animate text swap");
assert.match(detailSource, /className="subtab-stage"/, "PharmacyDetail activity view tabs must animate panel changes");
assert.match(quickSearchSource, /quick-search-results-stage/, "QuickSearch results must animate on query change");

// Audited animation regression guards
assert.match(cssSource, /@media \(prefers-reduced-motion: no-preference\)\s*\{\s*html\.theme-transitioning/, "Theme transition must be gated on prefers-reduced-motion: no-preference");
assert.match(cssSource, /\.lookup-clear\s*\{\s*animation:\s*clearButtonPop/, "Lookup clear button must preserve translateY(-50%) centering during entrance");
assert.match(cssSource, /@keyframes clearButtonPop\s*\{\s*from\s*\{\s*opacity:\s*0;\s*transform:\s*translateY\(-50%\)/, "clearButtonPop keyframe must preserve translateY(-50%)");
assert.match(cssSource, /\.month-picker-display\s*\{[^}]*overflow:\s*hidden;/, "MonthFilter center display must clip horizontal directional slides");
assert.match(cssSource, /\.view-tabs\s*\{[^}]*background:\s*var\(--surface-soft\);/, "view-tabs must provide a recessed track so sliding-pill is never hidden behind opaque buttons");
assert.match(cssSource, /\.dialog-panel:not\(\[open\]\)\[data-empty-exit="true"\]/, "Dialogs closing with unmounted form children must exit briskly without blank sheet flash");
assert.match(cssSource, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.dialog-panel::backdrop[\s\S]*?transition:\s*none !important;/, "Reduced motion must disable ::backdrop transitions explicitly");
assert.match(quickSearchSource, /!displayResults\.query \? "recent" : displayResults\.total === 0 \? "empty" : "results"/, "QuickSearch must key stage on view state, not every typed character");
assert.match(quickSearchSource, /lastResultsRef\.current/, "QuickSearch must retain rendered results during dialog close exit");
assert.match(mainSource, /lastStateRef\.current/, "ConfirmDialog must retain title/message during dialog close exit");
assert.match(mainSource, /renderedDetailId/, "Detail apotek dialog must retain content briefly during close exit");
assert.match(mainSource, /useSlidingIndicator\(restockPillsRef,\s*restockDays,\s*Boolean\(restockPlan\)\)/, "DeliveryForm restock pills must measure on conditional mount");
assert.match(mainSource, /useSlidingIndicator\(modeSwitchRef,\s*countMode,\s*Boolean\(!edit && !repair && hasSellableStock\)\)/, "SaleForm mode switch must measure on conditional mount");
assert.match(businessSource, /function PlainValue\(/, "BusinessTools must use module-level PlainValue fallback instead of inline render component");
assert.doesNotMatch(businessSource, /const Val = AnimatedValue \|\| \(\(\{ value \}\) => value\)/, "Must not create React component inside render body");
assert.match(businessSource, /<dl className="review-totals">[\s\S]*?<Val value=\{money\.format\(totals\.omzet\)\}/, "MonthlyReview totals must roll smoothly with AnimatedValue");

// --- 4. Follow-up verification fixes (CSS hygiene, ShellMessage keys, DashboardCharts & AgedStockBreakdown) ---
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

  // 4a. ShellMessage must assign distinct keys across loading, split, and plain message states
  const shellStart = mainSource.indexOf("function ShellMessage(");
  const shellCode = mainSource.slice(shellStart, mainSource.indexOf("\nfunction ", shellStart + 1));
  const ShellMessage = runInNewContext(transformSync(`${shellCode}\nShellMessage;`, { loader: "jsx" }).code, {
    React: mockReact,
    Leaf: "leaf",
    ThemeToggle: "theme-toggle",
  });
  const loadingTree = ShellMessage({ loading: true, title: "Memuat", text: "Memeriksa akun…", theme: "light", toggleTheme: () => {} });
  const splitTree = ShellMessage({ split: true, formHeading: "Masuk", title: "FIFA Herbal", text: "Desc", footer: "v1", theme: "light", toggleTheme: () => {} });
  const plainTree = ShellMessage({ title: "Setup", text: "Need config", footer: "v1", theme: "light", toggleTheme: () => {} });
  const loadingSection = findNodes(loadingTree, (n) => n.tag === "section")[0];
  const splitSection = findNodes(splitTree, (n) => n.tag === "section")[0];
  const plainSection = findNodes(plainTree, (n) => n.tag === "section")[0];
  assert.equal(loadingSection.props.key, "loading", "Loading ShellMessage must key section as loading");
  assert.equal(splitSection.props.key, "split", "Split ShellMessage must key section as split");
  assert.equal(plainSection.props.key, "message", "Plain ShellMessage must key section as message");
  assert.equal(new Set([loadingSection.props.key, splitSection.props.key, plainSection.props.key]).size, 3, "All three ShellMessage states must use distinct keys");
  assert.equal(findNodes(splitTree, (n) => n.tag === "p" && n.props.className === "auth-footer")[0].props.key, "split");

  // 4b. DashboardTrend, DashboardRanking, and DashboardChartsGrid runtime checks
  const chartCodeNoImport = chartSource.replace(/^import\s+[\s\S]*?;\s*\r?\n/, "").replace(/export\s+function\s+/g, "function ");
  let states = [];
  let stateIdx = 0;
  let refs = [];
  let refIdx = 0;
  let effectDeps = [];
  let effectIdx = 0;
  const chartMod = runInNewContext(transformSync(`${chartCodeNoImport}\n({ DashboardTrend, DashboardRanking, DashboardChartsGrid });`, { loader: "jsx" }).code, {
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
        fn();
      }
    },
    window: { addEventListener() {}, removeEventListener() {} },
  });
  const resetHooks = () => { states = []; refs = []; effectDeps = []; };
  const renderWithHooks = (fn) => { stateIdx = 0; refIdx = 0; effectIdx = 0; return fn(); };

  // DashboardTrend re-animates series layer on resetKey (periodKey) changes while keeping <svg> stable
  resetHooks();
  const sixMonthsA = ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"].map((m, i) => ({ month: m, omzet: (i + 1) * 1000 }));
  const sixMonthsB = ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"].map((m, i) => ({ month: m, omzet: (i + 1) * 900 }));
  const trendProps = { title: "Penjualan", rows: sixMonthsA, series: [{ key: "omzet", label: "Penjualan" }], format: String, unit: "Rp", currentMonth: "2026-12", resetKey: "2026-12:" };
  const t1 = renderWithHooks(() => chartMod.DashboardTrend(trendProps));
  const svg1 = findNodes(t1, (n) => n.tag === "svg")[0];
  const layer1 = findNodes(t1, (n) => n.tag === "g" && n.props.className === "chart-series-layer")[0];
  const detail1 = findNodes(t1, (n) => n.props.className === "chart-point-detail-inner")[0];
  assert.equal(svg1.props.key, undefined, "DashboardTrend <svg> must stay mounted so ResizeObserver and measured width remain intact");
  assert.ok(layer1?.props.key, "DashboardTrend must wrap plotted elements in keyed chart-series-layer");
  // Simulate selecting a point, then changing only pharmacyId (same 6 months)
  findNodes(t1, (n) => n.props.className === "chart-point")[2].props.onClick();
  const t1Active = renderWithHooks(() => chartMod.DashboardTrend(trendProps));
  assert.equal(findNodes(t1Active, (n) => n.props.className === "chart-series-layer")[0].props.key, layer1.props.key, "Selecting a point must not replay bar/line entrance animation");
  const t2 = renderWithHooks(() => chartMod.DashboardTrend({ ...trendProps, resetKey: "2026-12:ph-1" }));
  const layer2 = findNodes(t2, (n) => n.tag === "g" && n.props.className === "chart-series-layer")[0];
  assert.notEqual(layer2.props.key, layer1.props.key, "Changing pharmacyId (resetKey) must replay DashboardTrend series animation");
  assert.equal(findNodes(t2, (n) => n.props.className === "chart-point")[2].props["aria-pressed"], false, "Changing resetKey must clear stale active point selection");
  // Changing month also changes both series layer key and summary detail key
  const t3 = renderWithHooks(() => chartMod.DashboardTrend({ ...trendProps, rows: sixMonthsB, resetKey: "2026-11:ph-1" }));
  const layer3 = findNodes(t3, (n) => n.tag === "g" && n.props.className === "chart-series-layer")[0];
  const detail3 = findNodes(t3, (n) => n.props.className === "chart-point-detail-inner")[0];
  assert.notEqual(layer3.props.key, layer2.props.key, "Changing month must replay DashboardTrend series animation");
  assert.notEqual(detail3.props.key, detail1.props.key, "Changing month must animate chart summary footer text swap");
  // Standalone usage without resetKey still produces a non-empty signature key, and empty rows must not throw
  resetHooks();
  const tStandalone1 = renderWithHooks(() => chartMod.DashboardTrend({ ...trendProps, resetKey: undefined }));
  const tStandalone2 = renderWithHooks(() => chartMod.DashboardTrend({ ...trendProps, rows: sixMonthsB, resetKey: undefined }));
  assert.notEqual(
    findNodes(tStandalone1, (n) => n.props.className === "chart-series-layer")[0].props.key,
    findNodes(tStandalone2, (n) => n.props.className === "chart-series-layer")[0].props.key,
    "DashboardTrend without resetKey must still re-animate when month rows change",
  );
  resetHooks();
  const tEmpty = renderWithHooks(() => chartMod.DashboardTrend({ ...trendProps, rows: [] }));
  assert.ok(findNodes(tEmpty, (n) => n.props.className === "chart-point-detail-inner")[0], "DashboardTrend with empty rows must render cleanly without crashing");
  const legendList = findNodes(t1, (n) => n.tag === "ul" && n.props.className === "chart-legend")[0];
  const legendLabel = findNodes(legendList, (n) => n.tag === "span" && n.props.className === "text-swap")[0];
  assert.equal(legendLabel?.props.key, "Penjualan", "DashboardTrend legend label must key on item.label with text-swap");

  // DashboardRanking expand/collapse button label uses keyed text-swap span without remounting button
  resetHooks();
  const manyRows = Array.from({ length: 12 }, (_, idx) => ({ id: `r${idx}`, label: `Item ${idx}`, value: 100 - idx }));
  const rank1 = renderWithHooks(() => chartMod.DashboardRanking({ rows: manyRows, format: String, resetKey: "2026-12:" }));
  const btn1 = findNodes(rank1, (n) => n.tag === "button" && n.props.className?.includes("ranking-more"))[0];
  const span1 = findNodes(btn1, (n) => n.tag === "span" && n.props.className === "text-swap")[0];
  assert.equal(btn1.props.key, undefined, "ranking-more button itself must not remount so keyboard focus stays intact");
  assert.ok(span1, "ranking-more label must wrap text in .text-swap span");
  assert.equal(span1.children.join(""), "Tampilkan 12");
  btn1.props.onClick();
  const rank2 = renderWithHooks(() => chartMod.DashboardRanking({ rows: manyRows, format: String, resetKey: "2026-12:" }));
  const btn2 = findNodes(rank2, (n) => n.tag === "button" && n.props.className?.includes("ranking-more"))[0];
  const span2 = findNodes(btn2, (n) => n.tag === "span" && n.props.className === "text-swap")[0];
  assert.equal(span2.children.join(""), "Tampilkan 10");
  assert.notEqual(span2.props.key, span1.props.key, "Toggling ranking-more must change inner text-swap key");
  const rankReset = renderWithHooks(() => chartMod.DashboardRanking({ rows: manyRows.concat([{ id: "r12", label: "Item 12", value: 1 }]), format: String, resetKey: "2026-11:" }));
  const btnReset = findNodes(rankReset, (n) => n.tag === "button" && n.props.className?.includes("ranking-more"))[0];
  const spanReset = findNodes(btnReset, (n) => n.tag === "span" && n.props.className === "text-swap")[0];
  assert.equal(btnReset.props["aria-expanded"], false, "Changing resetKey must collapse ranking synchronously");
  assert.equal(spanReset.children.join(""), "Tampilkan 13");
  assert.notEqual(spanReset.props.key, span1.props.key, "Changing row count while collapsed must animate button label swap");

  // DashboardChartsGrid keys ranking chart-period on month with text-swap, keys chart-description with text-swap, and forwards resetKey to DashboardTrend & DashboardRanking
  resetHooks();
  const gridProps = {
    charts: [
      { id: "sales", shortTitle: "Penjualan", title: "Trend", description: "Desc A", rows: sixMonthsA, series: [{ key: "omzet", label: "Omzet" }], format: String, unit: "Rp", headers: ["B", "O"] },
      { id: "products", shortTitle: "Produk", title: "Top", rows: manyRows, format: String, headers: ["P", "V"] },
      { id: "expenses", shortTitle: "Biaya", title: "Biaya", description: "Desc Unallocated", rows: null, format: String, headers: ["K", "B"] },
    ],
    month: "2026-12",
    currentMonth: "2026-12",
    periodKey: "2026-12:ph-1",
    Table: "table",
  };
  const gridTrend = renderWithHooks(() => chartMod.DashboardChartsGrid(gridProps));
  const trendPeriod = findNodes(gridTrend, (n) => n.tag === "span" && String(n.props.className || "").includes("chart-period"))[0];
  assert.equal(trendPeriod.props.key, "6m");
  assert.equal(trendPeriod.props.className, "chart-period");
  const descNodes = findNodes(gridTrend, (n) => n.tag === "p" && String(n.props.className || "").includes("chart-description"));
  assert.equal(descNodes[0].props.key, "Desc A", "DashboardChartsGrid description must key on description text");
  assert.match(descNodes[0].props.className, /\btext-swap\b/, "DashboardChartsGrid description must animate via text-swap");
  const trendEl = findNodes(gridTrend, (n) => n.tag === chartMod.DashboardTrend)[0];
  assert.equal(trendEl.props.resetKey, "2026-12:ph-1", "DashboardChartsGrid must forward periodKey as resetKey to DashboardTrend");

  // Switch to ranking tab (products)
  findNodes(gridTrend, (n) => n.tag === "button" && n.props.id === "dashboard-products-tab")[0].props.onClick();
  const gridRanking = renderWithHooks(() => chartMod.DashboardChartsGrid(gridProps));
  const rankingPeriod = findNodes(gridRanking, (n) => n.tag === "span" && String(n.props.className || "").includes("chart-period"))[0];
  assert.equal(rankingPeriod.props.key, "2026-12");
  assert.equal(rankingPeriod.props.className, "chart-period text-swap");
  const rankingEl = findNodes(gridRanking, (n) => n.tag === chartMod.DashboardRanking)[0];
  assert.equal(rankingEl.props.resetKey, "2026-12:ph-1", "DashboardChartsGrid must forward periodKey as resetKey to DashboardRanking");

  // Switch to unallocated expenses tab (rows: null)
  findNodes(gridRanking, (n) => n.tag === "button" && n.props.id === "dashboard-expenses-tab")[0].props.onClick();
  const gridUnallocated = renderWithHooks(() => chartMod.DashboardChartsGrid(gridProps));
  const unallocatedEmpty = findNodes(gridUnallocated, (n) => n.tag === "p" && String(n.props.className || "").includes("empty-state"))[0];
  assert.match(unallocatedEmpty.props.className, /\btext-swap\b/, "Unallocated chart empty state must animate via text-swap");
}

// 4c. AgedStockBreakdown delivery month label animation + fallback chart sync + CSS cleanliness guards
assert.match(mainSource, /\{deliveryMonth && <small key=\{deliveryMonth\} className="muted">Kiriman \{dashboardMonthLabel\(deliveryMonth\)\}<\/small>\}/, "AgedStockBreakdown must key delivery month label while preserving class='muted'");
assert.match(cssSource, /\.text-swap,\s*\.metric-status,\s*\.aged-stock-heading > small\s*\{\s*animation:\s*textSwapMicro/, "AgedStockBreakdown delivery month label must animate via textSwapMicro");
assert.match(mainSource, /<DashboardTrend [^>]*resetKey=\{periodKey\}/, "Fallback Dashboard chart grid in main.jsx must forward resetKey={periodKey} to DashboardTrend");
assert.match(mainSource, /<span key=\{chart\.series \? "6m" : month\} className=\{chart\.series \? "chart-period" : "chart-period text-swap"\}>/, "Fallback Dashboard chart grid in main.jsx must animate ranking chart-period text changes");

// CSS cleanliness: no stray duplicate empty-exit blocks, balanced braces, clean @media indentation, and reduced-motion backdrop blur restricted to [open]
assert.equal((cssSource.match(/data-empty-exit="true"/g) || []).length, 3, "styles.css must contain only the 3 intended data-empty-exit rules (desktop panel, desktop backdrop, mobile panel)");
{
  const cssLines = cssSource.split(/\r?\n/);
  let depth = 0;
  for (let i = 0; i < cssLines.length; i++) {
    const line = cssLines[i];
    const trimmed = line.trim();
    if (depth > 0 && trimmed && !trimmed.startsWith("}") && !trimmed.startsWith("/*")) {
      assert.ok(line.startsWith("  "), `styles.css line ${i + 1} inside block must be cleanly indented: ${line}`);
    }
    depth += (line.match(/\{/g) || []).length - (line.match(/\}/g) || []).length;
    assert.ok(depth >= 0, `styles.css brace depth went negative at line ${i + 1}`);
  }
  assert.equal(depth, 0, "styles.css must have balanced braces");
}
{
  const reducedBlock = cssSource.match(/@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*?\n\}/)?.[0] || "";
  assert.ok(reducedBlock, "Reduced motion media block must exist");
  assert.match(reducedBlock, /\.dialog-panel::backdrop,\s*\.dialog-panel\[open\]::backdrop\s*\{\s*transition:\s*none !important;\s*\}/, "Reduced motion must disable transition on both ::backdrop states without setting blur on closed ::backdrop");
  assert.match(reducedBlock, /\.dialog-panel\[open\]::backdrop\s*\{\s*backdrop-filter:\s*blur\(3px\);\s*\}/, "Reduced motion must restrict backdrop-filter blur to .dialog-panel[open]::backdrop");
  assert.match(reducedBlock, /\.dialog-panel,[\s\S]*?\.quick-search-dialog\[open\]\s*\{\s*transform:\s*none !important;\s*filter:\s*none !important;\s*\}/, "Reduced motion must neutralize high-specificity transforms including closing empty-exit dialogs");
  assert.match(reducedBlock, /\.lookup-clear:active:not\(:disabled\)\s*\{\s*transform:\s*translateY\(-50%\);\s*\}/, "Reduced motion must preserve lookup-clear vertical centering");
}

// 4d. Specificity safety, light-button sheen, synchronous Detail apotek open, Rata-rata bulanan stable keys & JSX caption animation
assert.match(cssSource, /:where\(span\.text-swap,\s*small\.text-swap\)\s*\{\s*display:\s*inline-block;\s*\}/, "text-swap inline-block helper must use zero-specificity :where() so .product-picker-name stays display:grid and small.text-swap can translate");
assert.doesNotMatch(cssSource, /span\.text-swap:not\(\.theme-toggle-label\)\s*\{/, "Must not clobber .product-picker-name display:grid with high-specificity span.text-swap rule");
assert.match(cssSource, /\.secondary\[data-loading="true"\]::after,[\s\S]*?color-mix\(in srgb, var\(--primary\)/, "Secondary/ghost loading buttons must render a visible sheen on light surfaces");
assert.match(mainSource, /const activeDetailId = detailPharmacyId \|\| renderedDetailId;/, "Detail apotek dialog must render immediately on open without a 1-frame empty dialog flash");
assert.match(mainSource, /\["profit",\s*pharmacyId \? "Laba sebelum biaya bersama" : "Keuntungan",/, "Rata-rata bulanan must key metrics on stable ids so AnimatedValue rolls cleanly when pharmacyId changes");
assert.match(mainSource, /captionKey:\s*`\$\{t\.deliveryCount\}:\$\{t\.sent\}:\$\{t\.modal_delivered\}`/, "Sisa stok JSX caption must supply captionKey so delivery totals animate cleanly");
assert.match(businessSource, /<span key=\{installment \? "edit" : "add"\}>\{installment \? "Ubah cicilan" : "Atur cicilan"\}<\/span>/, "StockSpendingLimit disclosure label must key on installment state while keeping plain span markup");

// --- 5. Detailed Micro-Interaction & Attention-to-Detail Verification ---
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

  // 5a. DashboardTrend crosshair, focus spotlight, directional readout scrub, line area wash & active dot halo
  const chartCodeNoImport = chartSource.replace(/^import\s+[\s\S]*?;\s*\r?\n/, "").replace(/export\s+function\s+/g, "function ");
  let states = [];
  let refs = [];
  let effectDeps = [];
  let pendingEffects = [];
  let stateIdx = 0;
  let refIdx = 0;
  let effectIdx = 0;
  const chartMod = runInNewContext(transformSync(`${chartCodeNoImport}\n({ DashboardTrend, DashboardRanking, DashboardChartsGrid });`, { loader: "jsx" }).code, {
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
  const render = (fn) => {
    stateIdx = 0; refIdx = 0; effectIdx = 0; pendingEffects = [];
    const tree = fn();
    for (const effect of pendingEffects) effect();
    return tree;
  };

  const sixMonths = ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"].map((m, i) => ({ month: m, gross: (i + 1) * 1200, profit: (i + 1) * 800 }));
  const lineProps = {
    title: "Keuntungan penjualan",
    rows: sixMonths,
    series: [{ key: "gross", label: "Laba" }, { key: "profit", label: "Untung" }],
    line: true,
    format: String,
    unit: "Rp",
    currentMonth: "2026-12",
    resetKey: "2026-12:",
  };

  resetHooks();
  let t = render(() => chartMod.DashboardTrend(lineProps));
  assert.equal(findNodes(t, (n) => n.tag === "linearGradient" && n.props.className === "chart-color-0").length, 1, "Line chart gradient must carry series color class so currentColor resolves properly");
  assert.equal(findNodes(t, (n) => n.tag === "polygon" && String(n.props.className || "").includes("chart-area")).length, 2, "Line chart must render botanical area gradient wash per series");
  assert.equal(findNodes(t, (n) => n.props.className === "chart-crosshair")[0].props["data-visible"], undefined, "Crosshair starts hidden before hover/select");
  assert.equal(findNodes(t, (n) => n.props.className === "chart-series-layer")[0].props["data-has-active"], undefined, "Series spotlight dims only when a point is active");
  assert.equal(findNodes(t, (n) => String(n.props.className || "").includes("chart-dot-halo")).length, 0, "No dot halo when nothing is active");

  // Hover month 1 -> crosshair & active band visible, spotlight active, halo rendered for active dots, no fly-in glide on first hover
  findNodes(t, (n) => n.props.className === "chart-point")[1].props.onMouseEnter();
  t = render(() => chartMod.DashboardTrend(lineProps));
  const crosshair1 = findNodes(t, (n) => n.props.className === "chart-crosshair")[0];
  const band1 = findNodes(t, (n) => n.props.className === "chart-active-band")[0];
  assert.equal(crosshair1.props["data-visible"], "true");
  assert.equal(crosshair1.props["data-glide"], undefined, "First hover from hidden must appear directly on hovered month without flying across chart");
  assert.equal(band1.props["data-visible"], "true");
  assert.equal(band1.props["data-glide"], undefined, "First hover active band must appear directly in place without flying across chart");
  assert.match(crosshair1.props.style.transform, /^translateX\(\d+(?:\.\d+)?px\)$/);
  assert.equal(findNodes(t, (n) => n.props.className === "chart-series-layer")[0].props["data-has-active"], "true");
  assert.equal(findNodes(t, (n) => String(n.props.className || "").includes("chart-dot-halo")).length, 2, "Active month renders halo behind each series dot");

  // Scrub forward 1 -> 4 enables data-glide="true", sets data-dir="next" and moves crosshair right
  findNodes(t, (n) => n.props.className === "chart-point")[4].props.onMouseEnter();
  t = render(() => chartMod.DashboardTrend(lineProps));
  const crosshair4 = findNodes(t, (n) => n.props.className === "chart-crosshair")[0];
  assert.notEqual(crosshair4.props.style.transform, crosshair1.props.style.transform, "Crosshair must glide to newly hovered month");
  assert.equal(crosshair4.props["data-glide"], "true", "Scrubbing between active columns must glide crosshair smoothly");
  assert.equal(findNodes(t, (n) => n.props.className === "chart-active-band")[0].props["data-glide"], "true", "Scrubbing between active columns must glide active column band smoothly");
  assert.equal(findNodes(t, (n) => n.props.className === "chart-point-detail-inner")[0].props["data-dir"], "next");

  // Scrub backward 4 -> 0 sets data-dir="prev"
  findNodes(t, (n) => n.props.className === "chart-point")[0].props.onMouseEnter();
  t = render(() => chartMod.DashboardTrend(lineProps));
  assert.equal(findNodes(t, (n) => n.props.className === "chart-point-detail-inner")[0].props["data-dir"], "prev");

  // Leaving SVG releases transient hover spotlight & hides crosshair cleanly
  findNodes(t, (n) => n.tag === "svg")[0].props.onMouseLeave();
  t = render(() => chartMod.DashboardTrend(lineProps));
  assert.equal(findNodes(t, (n) => n.props.className === "chart-series-layer")[0].props["data-has-active"], undefined, "Mouse leaving chart must release spotlight dimming");
  assert.equal(findNodes(t, (n) => n.props.className === "chart-crosshair")[0].props["data-visible"], undefined, "Mouse leaving chart must fade out crosshair");

  // Clicking pins a month so it survives mouseleave, and clicking the same month again unpins it cleanly
  findNodes(t, (n) => n.props.className === "chart-point")[2].props.onClick();
  t = render(() => chartMod.DashboardTrend(lineProps));
  findNodes(t, (n) => n.tag === "svg")[0].props.onMouseLeave();
  t = render(() => chartMod.DashboardTrend(lineProps));
  assert.equal(findNodes(t, (n) => n.props.className === "chart-point")[2].props["aria-pressed"], true, "Explicitly clicked month remains pinned after mouseleave");
  findNodes(t, (n) => n.props.className === "chart-point")[2].props.onClick();
  t = render(() => chartMod.DashboardTrend(lineProps));
  assert.equal(findNodes(t, (n) => n.props.className === "chart-point")[2].props["aria-pressed"], false, "Clicking already-pinned month toggles selection off cleanly");

  // Edge case: line chart with single row or null value omits area polygon cleanly without NaN
  resetHooks();
  const singleLine = render(() => chartMod.DashboardTrend({ ...lineProps, rows: [sixMonths[0]] }));
  assert.equal(findNodes(singleLine, (n) => n.tag === "polygon").length, 0, "Single-point line chart must omit area polygon");
  resetHooks();
  const partialLine = render(() => chartMod.DashboardTrend({ ...lineProps, rows: [{ month: "2026-11", gross: 100, profit: null }, { month: "2026-12", gross: 200, profit: 50 }] }));
  assert.equal(findNodes(partialLine, (n) => n.tag === "polygon").length, 1, "Series with null values must skip area polygon to avoid NaN points");

  // 5b. DashboardRanking top-3 rank attributes
  resetHooks();
  const rankTree = render(() => chartMod.DashboardRanking({
    rows: [1, 2, 3, 4].map((n) => ({ id: `r${n}`, label: `Item ${n}`, value: 100 - n })),
    format: String,
    resetKey: "2026-12:",
  }));
  const rankItems = findNodes(rankTree, (n) => n.tag === "li");
  assert.deepEqual(rankItems.map((li) => li.props["data-rank"]), [1, 2, 3, undefined], "Top 3 ranking items expose data-rank 1..3 for subtle podium accent");

  // 5c. DashboardChartsGrid directional stage, mobile group-switch attribute, and layout-immune sliding pill measurement
  resetHooks();
  const gridProps = {
    charts: [
      { id: "sales", shortTitle: "Penjualan", title: "Penjualan", rows: sixMonths, series: [{ key: "gross", label: "Penjualan" }], format: String, unit: "Rp", headers: ["B", "O"] },
      { id: "profit", shortTitle: "Keuntungan", title: "Keuntungan", rows: sixMonths, series: [{ key: "profit", label: "Untung" }], line: true, format: String, unit: "Rp", headers: ["B", "U"] },
      { id: "products", shortTitle: "Produk", title: "Produk", rows: [{ id: "p1", label: "Teh", value: 10 }], format: String, headers: ["P", "V"] },
    ],
    month: "2026-12",
    currentMonth: "2026-12",
    periodKey: "2026-12:",
    Table: "table",
  };
  const renderGridWithLayout = () => {
    stateIdx = 0; refIdx = 0; effectIdx = 0; pendingEffects = [];
    const tree = chartMod.DashboardChartsGrid(gridProps);
    const tablistNode = findNodes(tree, (n) => n.props.className === "analytics-tablist")[0];
    const containerObj = { id: "tablist" };
    if (tablistNode?.props?.ref) tablistNode.props.ref.current = containerObj;
    const tabButtons = findNodes(tree, (n) => n.tag === "button" && n.props.role === "tab");
    tabButtons.forEach((btn, idx) => {
      btn.props.ref?.({ offsetLeft: 0, offsetTop: idx * 40, offsetWidth: 200, offsetHeight: 36, offsetParent: containerObj });
    });
    for (const effect of pendingEffects) effect();
    return tree;
  };
  let g = renderGridWithLayout();
  g = renderGridWithLayout(); // Commit measured navPill state
  const pill0 = findNodes(g, (n) => n.props.className === "analytics-sliding-pill")[0];
  assert.ok(pill0, "Analytics tablist must render measured sliding pill");
  assert.equal(pill0.props.role, "none", "Sliding pill inside role='tablist' must carry role='none' for WAI-ARIA 1.2 compliance");
  assert.equal(pill0.props.style.transform, "translate3d(0px, 0px, 0)");
  assert.equal(findNodes(g, (n) => n.props.className === "analytics-group-switch")[0].props["data-active-group"], "trend");

  // Move forward: sales (0) -> products (2) with visible prev tab glides smoothly (data-snap absent)
  findNodes(g, (n) => n.props.id === "dashboard-products-tab")[0].props.onClick();
  g = renderGridWithLayout();
  g = renderGridWithLayout();
  assert.equal(findNodes(g, (n) => String(n.props.className || "").includes("analytics-stage-inner"))[0].props["data-dir"], "forward");
  assert.equal(findNodes(g, (n) => n.props.className === "analytics-group-switch")[0].props["data-active-group"], "month");
  const pill2 = findNodes(g, (n) => n.props.className === "analytics-sliding-pill")[0];
  assert.equal(pill2.props.style.transform, "translate3d(0px, 80px, 0)");
  assert.equal(pill2.props["data-snap"], undefined, "Desktop / in-group move must glide smoothly without data-snap");

  // Move backward: products (2) -> sales (0)
  findNodes(g, (n) => n.props.id === "dashboard-sales-tab")[0].props.onClick();
  g = renderGridWithLayout();
  assert.equal(findNodes(g, (n) => String(n.props.className || "").includes("analytics-stage-inner"))[0].props["data-dir"], "backward");

  // Mobile hidden-group switch (prev tab offsetWidth === 0) snaps pill instead of flying from hidden group
  findNodes(g, (n) => n.props.id === "dashboard-products-tab")[0].props.onClick();
  stateIdx = 0; refIdx = 0; effectIdx = 0; pendingEffects = [];
  g = chartMod.DashboardChartsGrid(gridProps);
  const mobileContainer = { id: "tablist", offsetWidth: 360 };
  findNodes(g, (n) => n.props.className === "analytics-tablist")[0].props.ref.current = mobileContainer;
  findNodes(g, (n) => n.tag === "button" && n.props.role === "tab").forEach((btn) => {
    const isMonth = btn.props.id === "dashboard-products-tab";
    btn.props.ref?.({ offsetLeft: 0, offsetTop: 0, offsetWidth: isMonth ? 110 : 0, offsetHeight: isMonth ? 44 : 0, offsetParent: mobileContainer });
  });
  for (const effect of pendingEffects) effect();
  stateIdx = 0; refIdx = 0; effectIdx = 0; pendingEffects = [];
  g = chartMod.DashboardChartsGrid(gridProps);
  assert.equal(findNodes(g, (n) => n.props.className === "analytics-sliding-pill")[0].props["data-snap"], "true", "Switching across hidden mobile groups must snap sliding pill cleanly");

  // 5d. Field stepper alternating micro-tick without remounting input
  const fieldStart = mainSource.indexOf("function Field(");
  const fieldCode = mainSource.slice(fieldStart, mainSource.indexOf("\nfunction Lookup(", fieldStart));
  let fStates = [];
  let fStateIdx = 0;
  let fRefs = [];
  let fRefIdx = 0;
  let scheduledTimers = [];
  const FieldFn = runInNewContext(transformSync(`${fieldCode}\nField;`, { loader: "jsx" }).code, {
    React: mockReact,
    useState(initial) {
      const i = fStateIdx++;
      if (!(i in fStates)) fStates[i] = typeof initial === "function" ? initial() : initial;
      return [fStates[i], (v) => { fStates[i] = typeof v === "function" ? v(fStates[i]) : v; }];
    },
    useRef(initial) { return fRefs[fRefIdx++] ||= { current: initial }; },
    useEffect() {},
    useId: () => "field-1",
    setTimeout: (fn) => { const id = scheduledTimers.length + 1; scheduledTimers.push({ id, fn, cleared: false }); return id; },
    clearTimeout: (id) => { const t = scheduledTimers.find((item) => item.id === id); if (t) t.cleared = true; },
    digitsOnly: (v) => String(v ?? "").replace(/\D/g, ""),
    numbers: new Intl.NumberFormat("id-ID"),
    byText: (a, b) => String(a).localeCompare(String(b)),
    stepQuantity: (digits, delta, min, max) => String(Math.min(max, Math.max(min, Number(digits || 0) + delta))),
  });
  let qtyVal = "2";
  const renderField = () => {
    fStateIdx = 0; fRefIdx = 0;
    return FieldFn({ label: "Jumlah", type: "number", value: qtyVal, set: (v) => { qtyVal = v; }, min: "1", max: "10", stepper: true });
  };
  let fieldTree = renderField();
  assert.equal(findNodes(fieldTree, (n) => n.props.className === "quantity-control")[0].props["data-step"], undefined);
  findNodes(fieldTree, (n) => n.tag === "button")[1].props.onClick(); // +
  fieldTree = renderField();
  assert.equal(qtyVal, "3");
  assert.equal(findNodes(fieldTree, (n) => n.props.className === "quantity-control")[0].props["data-step"], "up-a");
  findNodes(fieldTree, (n) => n.tag === "button")[1].props.onClick(); // + again alternates to up-b and clears prior timeout
  fieldTree = renderField();
  assert.equal(qtyVal, "4");
  assert.equal(findNodes(fieldTree, (n) => n.props.className === "quantity-control")[0].props["data-step"], "up-b");
  assert.equal(scheduledTimers[0].cleared, true, "Rapid step click must cancel prior auto-clear timer");
  findNodes(fieldTree, (n) => n.tag === "button")[0].props.onClick(); // -
  fieldTree = renderField();
  assert.equal(qtyVal, "3");
  assert.equal(findNodes(fieldTree, (n) => n.props.className === "quantity-control")[0].props["data-step"], "down-a");
  assert.equal(findNodes(fieldTree, (n) => n.tag === "input")[0].props.key, undefined, "Stepper input must never remount on step pulse so focus stays intact");
  // Once idle timer expires, data-step clears so switching tabs never replays stale ticks
  scheduledTimers.at(-1).fn();
  fieldTree = renderField();
  assert.equal(findNodes(fieldTree, (n) => n.props.className === "quantity-control")[0].props["data-step"], undefined, "Idle stepper must clear data-step after animation completes");

  // 5d-2. Overlapping & duplicate toast() calls must cancel stale timers and assign unique keys
  const toastSlice = mainSource.slice(mainSource.indexOf("const toastTimers = new WeakMap();"), mainSource.indexOf("function sleep("));
  const toastQueue = [];
  const { toast: toastFn } = runInNewContext(`${toastSlice}\n({ toast });`, {
    WeakMap,
    setTimeout: (fn, ms) => { const id = toastQueue.length + 1; toastQueue.push({ id, fn, ms, cleared: false }); return id; },
    clearTimeout: (id) => { const t = toastQueue.find((item) => item.id === id); if (t) t.cleared = true; },
  });
  let toastVal = "";
  const setToastVal = (next) => { toastVal = typeof next === "function" ? next(toastVal) : next; };
  toastFn(setToastVal, "Tersimpan");
  const firstToast = toastVal;
  assert.equal(firstToast.text, "Tersimpan");
  assert.equal(toastQueue[0].ms, 3500);
  toastFn(setToastVal, "Tersimpan"); // Same text back-to-back must produce a new key & cancel timer 1
  const secondToast = toastVal;
  assert.equal(secondToast.text, "Tersimpan");
  assert.notEqual(secondToast.id, firstToast.id, "Duplicate toast message must get a fresh key so toastEnter and 3.5s progress bar restart");
  assert.equal(toastQueue[0].cleared, true, "Second toast must clear previous timer so it never dismisses early");
  toastQueue[0].fn(); // Even if stale timer ran, id guard keeps secondToast alive
  assert.equal(toastVal.id, secondToast.id);
  toastQueue[1].fn(); // Active timer clears cleanly
  assert.equal(toastVal, "");
}

// 5e. Detailed animation CSS, boot splash, checkmark seal, copy feedback & hygiene guards
assert.match(htmlSource, /@keyframes bootSheen/, "index.html boot card must include subtle entrance sheen");
assert.match(htmlSource, /@keyframes bootRingFloat/, "index.html boot seal must render breathing outer ring");
assert.match(htmlSource, /@keyframes bootDewPop/, "index.html boot leaf SVG must include dewdrop pop detail");
assert.match(htmlSource, /@keyframes bootDotWave/, "index.html boot label must animate staggered loading dots");
assert.match(businessSource, /save-check-badge[\s\S]*?<circle pathLength=\{1\}[\s\S]*?<path pathLength=\{1\}/, "SaveConfirmation saved state must draw handcrafted botanical checkmark seal");
assert.match(businessSource, /save-pending-dot/, "SaveConfirmation pending offline state must render calm amber indicator instead of checkmark");
assert.match(businessSource, /data-ready=\{pharmacy && !loading \? "true" : undefined\}/, "DailyHome actions must trigger sequential wake when a pharmacy is selected");
assert.match(businessSource, /data-copied=\{copyState === "copied" \? "true" : undefined\}/, "Copy buttons in BusinessTools must expose emerald copied state");
assert.match(mainSource, /data-copied=\{copyState === "copied" \? "true" : undefined\}/, "Dashboard WA summary copy button must expose emerald copied state");
assert.match(mainSource, /data-flash=\{flash \|\| undefined\}/, "Currency input must support Bayar lunas confirmation ring flash");
assert.doesNotMatch(cssSource, /transition:\s*all\b/, "styles.css must never use transition: all");
assert.match(cssSource, /@keyframes editorialSheen/, "Hero Penjualan KPI card must include one-shot editorial sheen");
assert.match(cssSource, /@keyframes analyticsStageForward[\s\S]*?@keyframes analyticsStageBackward/, "Analytics stage must animate directionally");
assert.match(cssSource, /@keyframes chartAreaReveal/, "Line charts must reveal botanical area wash left-to-right");
assert.match(cssSource, /@keyframes checkMarkDraw/, "SaveConfirmation checkmark must draw SVG stroke smoothly");
assert.match(cssSource, /@keyframes toastProgress/, "Toast must show 3500ms lifetime countdown bar");
assert.match(cssSource, /@keyframes stepTickUpA[\s\S]*?@keyframes stepTickUpB/, "Quantity stepper must alternate tick animations without remounting input");
assert.match(cssSource, /@keyframes lunasFlashA[\s\S]*?@keyframes lunasFlashB/, "Bayar lunas must alternate emerald confirmation ring flash");
assert.match(cssSource, /@media print[\s\S]*?body\.printing-statement #pharmacy-statement::after\s*\{\s*display:\s*none !important;/, "Print mode must hide decorative statement top rule");
assert.match(cssSource, /\.chart-negative\s*\{[^}]*color:\s*var\(--brand\);/, "Negative chart series must declare color: var(--brand) so dot halo currentColor renders red, not ink");
assert.match(cssSource, /\.chart-dot\s*\{[^}]*opacity\s+170ms/, "Chart dots must smoothly transition opacity during series spotlight dimming");
assert.match(cssSource, /\.chart-active-band\[data-glide="true"\]/, "Chart active column band must glide only while scrubbing between active columns");
assert.match(cssSource, /\.analytics-tablist\[data-indicator="ready"\] \.analytics-nav-item:not\(\.active\)\s*\{\s*background:\s*transparent;/, "Mobile analytics chips must stay transparent when sliding pill is ready so pill is never occluded");
assert.match(cssSource, /@keyframes dailyActionWake\s*\{\s*0%\s*\{\s*background-color:\s*transparent;/, "Daily action wake wave must start transparent so buttons cascade sequentially instead of flashing simultaneously");
{
  const reducedBlock = cssSource.match(/@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]*?\n\}/)?.[0] || "";
  assert.match(reducedBlock, /button:not\(\.lookup-clear\):active:not\(:disabled\)/, "Reduced motion must exclude lookup-clear from !important active transform reset so vertical centering is preserved");
  assert.match(reducedBlock, /\.analytics-sliding-pill,[\s\S]*?\.analytics-group-switch::before,[\s\S]*?\.chart-active-band,[\s\S]*?\.chart-crosshair\s*\{\s*transition:\s*none !important;/, "Reduced motion must snap gliding indicators, active column band and chart crosshair cleanly");
  assert.match(reducedBlock, /\.toast::after,\s*\.save-check-badge::after\s*\{\s*display:\s*none;/, "Reduced motion must hide decorative progress bar and burst halo");
}

console.log("Botanical Ledger animation helpers, RAF interpolation, sliding indicators & CSS guards passed");
