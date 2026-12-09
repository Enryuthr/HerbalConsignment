import "@fontsource-variable/fraunces/soft.css";
import "@fontsource-variable/plus-jakarta-sans";
import { displayName, formatDisplayDate, shiftMonth, dashboardMonthLabel } from "./locale.js";
import { reportPeriod, metricNotes, metricNoteItems, exportHeading, balanceLabel } from "./metricLabels.js";
import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { Combobox } from "@base-ui/react/combobox";
import { Autocomplete } from "@base-ui/react/autocomplete";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import {
  ArrowLeftRight,
  BarChart3,
  Box,
  Building2,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  Copy,
  HandCoins,
  History,
  House,
  Landmark,
  Layers,
  LayoutDashboard,
  Leaf,
  LogOut,
  Menu,
  MessageCircle,
  Moon,
  Package,
  Pencil,
  Plus,
  ReceiptText,
  RotateCcw,
  Scale,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  Truck,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { hasSupabaseConfig, supabase } from "./supabase.js";
import { parseAnimatedNumeric, formatAnimatedNumeric, easeOutCubic, computeMonthDirection, prefersReducedMotion } from "./motion.js";
import { deleteMasterRecord, pendingWrites, setWriteContext, saveDelivery, saveInventoryReturn, saveMasterRecord, saveMoneyRecord, saveSale, voidDocument } from "./data.js";
import { queuedDraft } from "./outbox.js";
import { clearOfflineSnapshot, loadOfflineSnapshot, offlineDataForRole, saveOfflineSnapshot } from "./offlineSnapshot.js";
import { DailyHome, StockCheckPanel, BatchExpiryPanel, MonthlyReviewPanel, CollectionsPage, SaveConfirmation, StockSpendingLimit } from "./BusinessTools.jsx";
import QuickSearch, { QuickSearchTrigger } from "./QuickSearch.jsx";
import {
  RESTOCK_TARGET_OPTIONS,
  dashboardComparisonAndInsights,
  formatDaysLeft,
  formatMonthlyRate,
  inventoryVelocityRows,
  pharmacyHealthScores,
  pharmacyVelocityAndRestock,
  supplierReorderSummary,
} from "./analytics.js";
import { formatOwnerSummaryMessage, whatsAppUrl } from "./whatsapp.js";
import { editFormattedNumber, formatDigits } from "./numberInput.js";
import { recentPharmacies, rememberPharmacy, stepQuantity, receiptReference, confirmedReceipt, lastDeliveryTemplate, pendingPharmacyDelta, shelfCountSold } from "./dailyWorkflow.js";
import { createAppNavigation, resolveTabRoute, returnToStart } from "./navigation.js";
import { serializeCsv } from "./csv.js";
import {
  pharmacyStock,
  balanceReportRows,
  dashboardOverview,
  dataFingerprint,
  deliveries,
  emptyData,
  financeCashbookRows,
  groupAgedStock,
  inventoryMovementRows,
  makeCode,
  normalizeData,
  paymentResultingBalance,
  pharmacyName,
  productName,
  sales,
  saleOmzet,
  saleProfit,
  stockReportRows,
  today,
  totals,
} from "./reports.js";
import "../styles.css";

const LazyPharmacyDetail = React.lazy(() => import("./PharmacyDetail.jsx"));
const LazyDashboardCharts = React.lazy(() => import("./DashboardCharts.jsx").then((mod) => ({ default: mod.DashboardChartsGrid })));

class ChunkErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return <section className="error-panel" role="alert">
        <strong>Tampilan ini gagal dimuat.</strong>
        <span>Periksa koneksi atau muat ulang halaman untuk memperbarui aplikasi.</span>
        <button type="button" className="secondary" onClick={() => { this.setState({ error: null }); window.location?.reload?.(); }}>Muat ulang</button>
      </section>;
    }
    return this.props.children;
  }
}

const THEME_KEY = "herbal_theme";
const FormDraftScope = React.createContext("");
const PageVisibility = React.createContext(true);
const digitsOnly = (value) => String(value ?? "").replace(/\D/g, "");
const newRequestId = () => globalThis.crypto?.randomUUID?.() || "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
  const value = Math.random() * 16 | 0;
  return (char === "x" ? value : (value & 3) | 8).toString(16);
});
const APP_VERSION = "2026-12-09.5";
const money = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
const numbers = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });
const percentOne = new Intl.NumberFormat("id-ID", { style: "percent", maximumFractionDigits: 1 });
const ownerTabs = ["Start", "Dashboard", "Inventory", "Deliveries", "Sales", "Products", "Payments", "Collections", "Finance", "Team"];
const salespersonTabs = ["Start", "Inventory", "Deliveries", "Sales", "Payments", "Collections"];
const primaryTabs = ["Start", "Deliveries", "Sales", "Payments"];
const primaryTabLabel = (tab) => ({ Start: "Mulai", Deliveries: "Pengiriman", Sales: "Penjualan", Payments: "Pembayaran", Inventory: "Stok" }[tab] || displayName(tab));
const mobileTabLabels = { Deliveries: "Kirim", Sales: "Jual", Payments: "Bayar" };
const navGroups = [
  { label: "Ringkasan", tabs: ["Start", "Dashboard"] },
  { label: "Operasional", tabs: ["Inventory", "Deliveries", "Sales", "Products"] },
  { label: "Keuangan", tabs: ["Payments", "Collections", "Finance"] },
  { label: "Administrasi", tabs: ["Team"] },
];
const tabIcons = {
  Start: House,
  Collections: HandCoins,
  Controls: ShieldCheck,
  Dashboard: LayoutDashboard,
  Products: Box,
  Pharmacies: Building2,
  Inventory: Layers,
  Movements: ArrowLeftRight,
  Deliveries: Truck,
  Sales: CircleDollarSign,
  Returns: RotateCcw,
  Payments: Wallet,
  SupplierPayments: Landmark,
  Expenses: ReceiptText,
  Finance: Scale,
  Reports: BarChart3,
  Team: Users,
  Audit: History,
};
const movementTypeOptions = [{ id: "all", name: "Semua mutasi" }, ...["Delivery", "Sale", "Return"].map((name) => ({ id: name, name: displayName(name) }))];
const inventoryReturnReasonOptions = [{ id: "damaged", name: "Rusak" }, { id: "expired", name: "Kedaluwarsa" }];
const inventoryStatusOptions = [{ id: "all", name: "Semua status" }, { id: "empty", name: "Habis" }, { id: "low", name: "Menipis" }, { id: "available", name: "Tersedia" }];
const inventorySortOptions = [{ id: "lowest", name: "Jumlah terendah" }, { id: "fastest", name: "Paling cepat habis" }, { id: "highest", name: "Jumlah tertinggi" }];
const expenseCategoryOptions = ["Gasoline", "Hospitality", "Food & Drink", "Shipping", "Packaging", "Operations"].map((name) => ({ id: name, name: displayName(name) }));
const teamRoleOptions = [{ id: "salesperson", name: "Staf penjualan" }, { id: "owner", name: "Pemilik" }];
const sharedUi = { Table, Lookup, Field, FormGrid, Actions, useFormDraft, newRequestId, downloadFile, AnimatedValue };

function AnimatedValue({ value, duration = 320 }) {
  const isPrimitive = value == null || typeof value === "string" || typeof value === "number";
  const targetText = !isPrimitive ? "" : value == null ? "" : String(value);
  const [display, setDisplay] = useState(targetText);
  const displayRef = useRef(targetText);
  displayRef.current = display;
  useEffect(() => {
    if (!isPrimitive) return;
    if (displayRef.current === targetText) return;
    const previousText = displayRef.current;
    const reduced = typeof prefersReducedMotion === "function" ? prefersReducedMotion() : false;
    if (reduced || typeof requestAnimationFrame !== "function" || typeof parseAnimatedNumeric !== "function" || typeof formatAnimatedNumeric !== "function") {
      setDisplay(targetText);
      return;
    }
    const from = parseAnimatedNumeric(previousText);
    const to = parseAnimatedNumeric(targetText);
    if (!from || !to || from.isCurrency !== to.isCurrency || from.suffix !== to.suffix || from.value === to.value) {
      setDisplay(targetText);
      return;
    }
    let rafId = 0;
    let start = 0;
    const delta = to.value - from.value;
    const step = (now) => {
      if (!start) start = now;
      const progress = Math.min(1, (now - start) / duration);
      if (progress >= 1) {
        setDisplay(targetText);
        return;
      }
      const eased = typeof easeOutCubic === "function" ? easeOutCubic(progress) : 1 - (1 - progress) ** 3;
      setDisplay(formatAnimatedNumeric(to, from.value + delta * eased));
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => { if (rafId && typeof cancelAnimationFrame === "function") cancelAnimationFrame(rafId); };
  }, [isPrimitive, targetText, duration]);
  return isPrimitive ? display : value;
}

function useSlidingIndicator(containerRef, activeKey, ready = true) {
  const [indicator, setIndicator] = useState(null);
  useEffect(() => {
    const container = containerRef.current;
    if (!ready || !container || typeof container.querySelector !== "function") {
      setIndicator(null);
      return;
    }
    let active = true;
    const measure = () => {
      if (!active) return;
      const activeEl = container.querySelector('[aria-pressed="true"], .active');
      if (!activeEl || !activeEl.offsetWidth || !activeEl.offsetHeight) {
        setIndicator(null);
        return;
      }
      setIndicator((prev) => {
        const next = { x: activeEl.offsetLeft, y: activeEl.offsetTop, width: activeEl.offsetWidth, height: activeEl.offsetHeight };
        return prev && prev.x === next.x && prev.y === next.y && prev.width === next.width && prev.height === next.height ? prev : next;
      });
    };
    measure();
    const raf = typeof requestAnimationFrame === "function" ? requestAnimationFrame(measure) : 0;
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    observer?.observe(container);
    const activeEl = container.querySelector('[aria-pressed="true"], .active');
    if (activeEl) observer?.observe(activeEl);
    if (typeof document !== "undefined" && document.fonts?.ready?.then) {
      document.fonts.ready.then(measure).catch?.(() => {});
    }
    if (typeof window !== "undefined") window.addEventListener("resize", measure);
    return () => {
      active = false;
      if (raf && typeof cancelAnimationFrame === "function") cancelAnimationFrame(raf);
      observer?.disconnect();
      if (typeof window !== "undefined") window.removeEventListener("resize", measure);
    };
  }, [activeKey, ready]);
  return indicator;
}

function App() {
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [theme, setTheme] = useState(initialTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector?.('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#101613" : "#f6f2ea");
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Keep rendering even when storage is blocked.
    }
  }, [theme]);

  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setAuthReady(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const themeTimer = useRef(null);
  useEffect(() => () => { if (typeof clearTimeout === "function") clearTimeout(themeTimer.current); }, []);
  const toggleTheme = () => {
    const root = document?.documentElement;
    if (typeof clearTimeout === "function") clearTimeout(themeTimer.current);
    const reduced = typeof prefersReducedMotion === "function" && prefersReducedMotion();
    if (!reduced) {
      root?.classList?.add("theme-transitioning");
      if (typeof setTimeout === "function") {
        themeTimer.current = setTimeout(() => root?.classList?.remove("theme-transitioning"), 340);
      }
    } else {
      root?.classList?.remove("theme-transitioning");
    }
    setTheme((value) => value === "dark" ? "light" : "dark");
  };

  if (!hasSupabaseConfig) return <SetupMissing key="setup" theme={theme} toggleTheme={toggleTheme} />;
  if (!authReady) return <ShellMessage key="auth-loading" loading title="Memuat" text="Memeriksa akun…" theme={theme} toggleTheme={toggleTheme} />;
  if (!session) return <AuthScreen key="auth" theme={theme} toggleTheme={toggleTheme} />;
  return <Tracker key={session.user.id} user={session.user} theme={theme} toggleTheme={toggleTheme} />;
}

function initialTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "dark" || saved === "light") return saved;
    return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  } catch {
    return "light";
  }
}

function Tracker({ user, theme, toggleTheme }) {
  const navigation = useRef(null);
  if (!navigation.current) navigation.current = createAppNavigation(window);
  const [route, setRoute] = useState(() => navigation.current.read());
  const resolvedRoute = resolveTabRoute(route.get("page") || "Start");
  const activeTab = resolvedRoute.tab;
  const activeSubtab = route.get("sub") || resolvedRoute.subtab || "";
  const detailPharmacyId = route.get("pharmacy") || "";
  function navigate(tab, pharmacyId = "", subtab = "") {
    const resolved = resolveTabRoute(tab);
    const next = new URLSearchParams({ page: resolved.tab });
    const finalSub = subtab || resolved.subtab;
    if (finalSub) next.set("sub", finalSub);
    if (pharmacyId) next.set("pharmacy", pharmacyId);
    if (navigation.current.go(next)) setRoute(next);
  }
  const setActiveTab = (tab, subtab = "") => navigate(tab, "", subtab);
  const openPharmacy = (id) => navigate(activeTab, id, activeSubtab);
  useEffect(() => {
    const syncRoute = () => setRoute(navigation.current.read());
    const popRoute = () => setRoute(navigation.current.onPopState());
    const goHome = () => navigate("Start");
    const openDialog = () => navigation.current.openDialog();
    window.addEventListener("hashchange", syncRoute);
    window.addEventListener("popstate", popRoute);
    window.addEventListener("herbal-go-home", goHome);
    window.addEventListener("herbal-dialog-open", openDialog);
    return () => { window.removeEventListener("hashchange", syncRoute); window.removeEventListener("popstate", popRoute); window.removeEventListener("herbal-go-home", goHome); window.removeEventListener("herbal-dialog-open", openDialog); };
  }, []);
  const [renderedDetailId, setRenderedDetailId] = useState(detailPharmacyId);
  const activeDetailId = detailPharmacyId || renderedDetailId;
  useEffect(() => {
    if (detailPharmacyId) {
      setRenderedDetailId(detailPharmacyId);
      return;
    }
    if (!renderedDetailId) return;
    if (typeof setTimeout !== "function" || (typeof prefersReducedMotion === "function" && prefersReducedMotion())) {
      setRenderedDetailId("");
      return;
    }
    const timer = setTimeout(() => setRenderedDetailId(""), 200);
    return () => { if (typeof clearTimeout === "function") clearTimeout(timer); };
  }, [detailPharmacyId, renderedDetailId]);
  const [data, setData] = useState(emptyData());
  const [business, setBusiness] = useState(null);
  const [role, setRole] = useState("");
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [loadError, setLoadError] = useState("");
  const [accessRequired, setAccessRequired] = useState(false);
  const [creatingBusiness, setCreatingBusiness] = useState(false);
  const businessCreation = useRef(false);
  const [filters, setFilters] = useState({ month: today().slice(0, 7), pharmacyId: "", productId: "", startDate: "", endDate: "" });
  const [financeFilters, setFinanceFilters] = useState({ month: today().slice(0, 7), pharmacyId: "", startDate: "", endDate: "" });
  const [reportFilters, setReportFilters] = useState(() => ({ month: today().slice(0, 7), pharmacyId: "", startDate: "", endDate: "" }));
  const [quickPharmacyId, setQuickPharmacyId] = useState("");
  const [recentPharmacyIds, setRecentPharmacyIds] = useState([]);
  const [quickAction, setQuickAction] = useState({ tab: "", key: 0, fromStart: false });
  const [connectionOnline, setConnectionOnline] = useState(() => navigator.onLine !== false);
  const [cachedAt, setCachedAt] = useState(0);
  const [dataReady, setDataReady] = useState(false);
  const [writeNotice, setWriteNotice] = useState(null);
  const [pendingEntries, setPendingEntries] = useState([]);
  const [pendingError, setPendingError] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [confirmState, setConfirmState] = useState(null);
  const [renameMember, setRenameMember] = useState(null);
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [inventorySearchJump, setInventorySearchJump] = useState({ query: "", key: 0 });
  const [txPharmacyJump, setTxPharmacyJump] = useState({ tab: "", pharmacyId: "", key: 0 });
  const [pharmacyPreferenceScope, setPharmacyPreferenceScope] = useState("");
  const [teamActivity, setTeamActivity] = useState({ loaded: false, loading: false, error: "", businessInvites: [], auditLogs: [] });
  const loadedData = useRef(false);
  const contextRef = useRef(null);
  const refreshSerial = useRef(0);
  const teamActivitySerial = useRef(0);
  const quickSerial = useRef(0);
  const backgroundInviteChecked = useRef("");
  const refreshing = useRef(false);
  const syncJobs = useRef(0);
  const ownerVisibleTabs = business?.id ? ownerTabs : ownerTabs.filter((tab) => tab !== "Team");
  const visibleTabs = role ? (role === "salesperson" ? salespersonTabs : ownerVisibleTabs) : [];
  const isOwner = role === "owner";
  const writeScope = business?.id ? `${user.id}:${business.id}` : "";
  const flushReady = Boolean(writeScope) && (!loading || cachedAt === 0);

  async function refresh({ quiet = false } = {}) {
    if (quiet && refreshing.current) return;
    const startedAt = Date.now();
    const serial = ++refreshSerial.current;
    refreshing.current = true;
    if (!quiet) setLoading(true);
    try {
      const cachedContext = contextRef.current;
      const context = cachedContext && !cachedContext.accessDenied && Date.now() - cachedContext.loadedAt < 300000 ? cachedContext : { ...await loadBusinessContext(user, cachedContext?.business?.id), loadedAt: Date.now() };
      if (serial !== refreshSerial.current) return;
      contextRef.current = context;
      setAccessRequired(false);
      const { context: checkedContext, data: nextData } = await loadCurrentData(context, user.id);
      if (serial !== refreshSerial.current) return;
      const nextFp = typeof dataFingerprint === "function" ? dataFingerprint(nextData) : "";
      const prevFp = cachedContext?._fp || "";
      const contextChanged = cachedContext?.role !== checkedContext.role || cachedContext?.business?.id !== checkedContext.business?.id || cachedContext?.business?.name !== checkedContext.business?.name;
      const unchanged = quiet && Boolean(nextFp) && nextFp === prevFp && !contextChanged;
      contextRef.current = { ...checkedContext, _fp: nextFp };
      setBusiness(checkedContext.business);
      setRole(checkedContext.role);
      if (!unchanged) setData(nextData);
      setWriteNotice((current) => current?.awaitingRefresh && Date.parse(current.receipt?.savedAt) <= startedAt ? { ...current, awaitingRefresh: false } : current);
      setWriteContext(user.id, checkedContext.business?.id);
      setCachedAt(0);
      loadedData.current = true;
      setDataReady(true);
      setLoadError("");
      setMessage("");
      if (cachedContext?.role === "owner" && checkedContext.role === "salesperson") toast(setMessage, "Akses berubah. Hanya pemilik yang dapat mengubah catatan.");
      if (!unchanged) void saveOfflineSnapshot(user.id, checkedContext, nextData);
      return nextData;
    } catch (error) {
      if (serial !== refreshSerial.current) return;
      if (error?.code === "business_access_required") {
        contextRef.current = { accessDenied: true };
        setAccessRequired(true); setDataReady(false); loadedData.current = false;
        setBusiness(null); setRole(""); setData(emptyData()); setCachedAt(0); setWriteNotice(null);
        setQuickAction({ tab: "", key: 0, fromStart: false }); setQuickPharmacyId(""); setRecentPharmacyIds([]); setPharmacyPreferenceScope("");
        setFilters((current) => ({ ...current, pharmacyId: "", productId: "" }));
        setFinanceFilters((current) => ({ ...current, pharmacyId: "" }));
        setReportFilters((current) => ({ ...current, pharmacyId: "" }));
        setPendingEntries([]); setPendingError(""); setWriteContext("", "");
        await clearOfflineSnapshot(user.id);
        if (serial !== refreshSerial.current) return;
      } else if (!loadedData.current) {
        const cached = await loadOfflineSnapshot(user.id, contextRef.current);
        if (serial !== refreshSerial.current) return;
        if (cached) {
          setBusiness(cached.business); setRole(cached.role); setData(normalizeData(cached.data)); setCachedAt(cached.savedAt);
          setWriteContext(user.id, cached.business.id); loadedData.current = true; setDataReady(true);
        } else if (contextRef.current?.role === "salesperson") {
          setRole("salesperson"); setData((current) => offlineDataForRole(current, "salesperson", user.id));
        }
      } else if (contextRef.current?.role === "salesperson") {
        setRole("salesperson"); setData((current) => offlineDataForRole(current, "salesperson", user.id));
        await loadOfflineSnapshot(user.id, contextRef.current);
        if (serial !== refreshSerial.current) return;
      }
      setLoadError(friendlySupabaseError(error));
    } finally {
      if (serial === refreshSerial.current) refreshing.current = false;
      if (!quiet && serial === refreshSerial.current) setLoading(false);
    }
  }

  async function createOwnBusiness() {
    if (businessCreation.current) return;
    businessCreation.current = true; setCreatingBusiness(true);
    try {
      contextRef.current = { ...await createBusinessContext(user), loadedAt: Date.now() };
      await refresh();
    } catch (error) { setLoadError(friendlySupabaseError(error)); }
    finally { businessCreation.current = false; setCreatingBusiness(false); }
  }

  useEffect(() => {
    let active = true;
    setData(emptyData());
    setBusiness(null);
    setRole("");
    setQuickPharmacyId(""); setRecentPharmacyIds([]); setPharmacyPreferenceScope(""); setWriteNotice(null);
    setWriteContext("", "");
    loadedData.current = false; setDataReady(false); setCachedAt(0);
    contextRef.current = null;
    backgroundInviteChecked.current = "";
    // Hydrate immediately from scoped IndexedDB cache while fresh Supabase data loads in parallel.
    // Set unverified write context so slow-network saves queue locally without auto-flushing before membership settles.
    loadOfflineSnapshot(user.id).then((cached) => {
      if (!active || loadedData.current || contextRef.current || !cached) return;
      setBusiness(cached.business);
      setRole(cached.role);
      setWriteContext(user.id, cached.business.id, false);
      setData(normalizeData(cached.data));
      setCachedAt(cached.savedAt);
      setDataReady(true);
    }).catch(() => {});
    refresh();
    let lastSyncAt = Date.now();
    const sync = () => {
      if (document.hidden || document.body?.classList?.contains("dialog-open")) return;
      const now = Date.now();
      if (now - lastSyncAt < 5000) return;
      lastSyncAt = now;
      refresh({ quiet: true });
    };
    const onVisible = () => { if (document.visibilityState === "visible") sync(); };
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(() => {
      if (!document.hidden) sync();
    }, 30000);
    return () => {
      active = false;
      refreshSerial.current++;
      teamActivitySerial.current++;
      setWriteContext("", "");
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(timer);
    };
  }, [user.id]);

  // Claim pending same-business invites (e.g. role updates) non-blockingly without switching active workspaces.
  useEffect(() => {
    if (!dataReady || cachedAt > 0 || loading || !connectionOnline || !business?.id || contextRef.current?.accessDenied) return;
    if (backgroundInviteChecked.current === user.id) return;
    backgroundInviteChecked.current = user.id;
    let active = true;
    acceptBusinessInvites(user, business.id).then((claimed) => {
      if (active && claimed > 0) void refresh({ quiet: true });
    }).catch(() => {});
    return () => { active = false; };
  }, [user.id, business?.id, dataReady, cachedAt, loading, connectionOnline]);

  async function refreshTeamActivity(businessId = contextRef.current?.business?.id || business?.id) {
    if (!businessId) return;
    const serial = ++teamActivitySerial.current;
    setTeamActivity((current) => ({ ...current, loading: true, error: "" }));
    try {
      const next = await loadTeamActivity(businessId);
      if (serial === teamActivitySerial.current) {
        setTeamActivity({ loaded: true, loading: false, error: "", ...next });
      }
    } catch (error) {
      if (serial === teamActivitySerial.current) {
        setTeamActivity((current) => ({ ...current, loading: false, error: friendlySupabaseError(error) }));
      }
    }
  }

  useEffect(() => {
    teamActivitySerial.current++;
    setTeamActivity({ loaded: false, loading: false, error: "", businessInvites: [], auditLogs: [] });
  }, [user.id, business?.id, isOwner]);

  useEffect(() => {
    if (!isOwner || !business?.id || activeTab !== "Team" || !dataReady || cachedAt > 0 || !connectionOnline) return;
    void refreshTeamActivity(business.id);
  }, [isOwner, activeTab, dataReady, cachedAt, connectionOnline, business?.id]);

  useEffect(() => {
    if (!isOwner) setRenameMember(null);
  }, [isOwner]);

  useEffect(() => {
    if (!accessRequired) return;
    backgroundInviteChecked.current = "";
    setConfirmState(null);
    setRenameMember(null);
    setQuickSearchOpen(false);
  }, [accessRequired]);

  useEffect(() => {
    setWriteNotice(null);
  }, [writeScope]);

  useEffect(() => {
    if (!writeScope || !dataReady) return;
    try {
      const saved = localStorage.getItem(`herbal_last_pharmacy:${writeScope}`);
      setQuickPharmacyId((current) => {
        if (current && data.pharmacies.some((row) => row.id === current)) return current;
        return saved && data.pharmacies.some((row) => row.id === saved) ? saved : "";
      });
      setRecentPharmacyIds(recentPharmacies(localStorage.getItem(`herbal_recent_pharmacies:${writeScope}`), saved, data.pharmacies));
    } catch { /* Remembering the pharmacy is optional when storage is blocked. */ }
    setPharmacyPreferenceScope(writeScope);
  }, [writeScope, dataReady, data.pharmacies]);

  useEffect(() => {
    if (writeScope && pharmacyPreferenceScope === writeScope && quickPharmacyId && data.pharmacies.some((row) => row.id === quickPharmacyId)) { try { localStorage.setItem(`herbal_last_pharmacy:${writeScope}`, quickPharmacyId); } catch {} }
  }, [writeScope, pharmacyPreferenceScope, quickPharmacyId]);

  useEffect(() => {
    let active = true;
    function update() {
      try {
        const rows = pendingWrites.entries(writeScope);
        if (active) {
          setPendingEntries((prev) => rows.length === 0 && prev.length === 0 ? prev : rows);
          setPendingError("");
        }
      } catch (error) { if (active) { setPendingEntries([]); setPendingError(error.message); } }
    }
    async function reconnect() {
      setConnectionOnline(navigator.onLine !== false);
      if (!flushReady || navigator.onLine === false) return;
      try {
        if (pendingWrites.entries(writeScope).length === 0) return;
      } catch (error) {
        if (active) setPendingError(error.message);
        return;
      }
      syncJobs.current++;
      setSyncing(true);
      try { const saved = await pendingWrites.flush(writeScope); if (active && saved) { setWriteNotice({ state: "saved", text: `${saved} catatan antrean tersimpan di server.`, receipt: confirmedReceipt(pendingWrites.lastConfirmed(writeScope)), awaitingRefresh: true }); await refresh(); } }
      catch (error) { if (active) setPendingError(error.message); }
      finally {
        syncJobs.current = Math.max(0, syncJobs.current - 1);
        if (active) {
          if (syncJobs.current === 0) setSyncing(false);
          update();
        }
      }
    }
    const onVisibleReconnect = () => { if (document.visibilityState === "visible") void reconnect(); };
    update(); void reconnect();
    window.addEventListener("herbal-pending-change", update);
    window.addEventListener("storage", update);
    window.addEventListener("online", reconnect);
    window.addEventListener("offline", reconnect);
    window.addEventListener("focus", reconnect);
    document.addEventListener("visibilitychange", onVisibleReconnect);
    const timer = setInterval(() => { if (!document.hidden) void reconnect(); }, 30000);
    return () => { active = false; clearInterval(timer); window.removeEventListener("herbal-pending-change", update); window.removeEventListener("storage", update); window.removeEventListener("online", reconnect); window.removeEventListener("offline", reconnect); window.removeEventListener("focus", reconnect); document.removeEventListener("visibilitychange", onVisibleReconnect); };
  }, [writeScope, flushReady]);

  useEffect(() => {
    if (!visibleTabs.length) return;
    if (!visibleTabs.includes(activeTab)) {
      setActiveTab(visibleTabs[0]);
    } else if (!isOwner && activeTab === "Inventory" && activeSubtab && activeSubtab !== "returns") {
      navigate("Inventory");
    }
  }, [activeTab, activeSubtab, isOwner, visibleTabs.join("|")]);

  async function run(action, success = "Tersimpan.", context = {}) {
    setWriteNotice(null);
    setMessage("");
    try {
      const value = await action();
      if (value?.queued) {
        setWriteNotice({ state: "pending", text: "Tersimpan di HP. Belum masuk laporan." });
        return { ok: true, queued: true, value };
      }
      const refreshed = await refresh();
      const latestContext = contextRef.current;
      if (latestContext?.role === "owner" && !latestContext.accessDenied && latestContext.business?.id && activeTab === "Team" && navigator.onLine !== false) {
        void refreshTeamActivity(latestContext.business.id);
      }
      setWriteNotice({ state: "saved", text: `${success} ${value?.code || ""}`, pharmacyId: context.pharmacyId, receipt: receiptReference(context.receiptKind, value, { requestId: context.requestId, businessId: business?.id }), awaitingRefresh: !refreshed });
      return { ok: true, value };
    } catch (error) {
      toast(setMessage, friendlySupabaseError(error));
      return { ok: false, error };
    }
  }

  function choosePharmacy(pharmacyId) {
    setQuickPharmacyId(pharmacyId);
    if (!writeScope || pharmacyPreferenceScope !== writeScope || !pharmacyId) return;
    const ids = rememberPharmacy(recentPharmacyIds, pharmacyId, data.pharmacies);
    setRecentPharmacyIds(ids);
    try { localStorage.setItem(`herbal_recent_pharmacies:${writeScope}`, JSON.stringify(ids)); } catch { /* Recent choices remain available for this session. */ }
  }

  function clearQuickAction() {
    setQuickAction({ tab: "", key: 0, fromStart: false });
  }

  function openQuick(tab, pharmacyId = quickPharmacyId, repair = null) {
    const resolved = resolveTabRoute(tab);
    const fromStart = activeTab === "Start";
    choosePharmacy(pharmacyId);
    navigate(resolved.tab, "", resolved.subtab);
    setQuickAction({ tab, key: ++quickSerial.current, repair, fromStart });
  }

  function finishQuickAction() {
    const returnHome = quickAction.fromStart;
    clearQuickAction();
    if (returnHome) navigate("Start");
  }

  function editReceipt(receipt) {
    if (!isOwner) return;
    const tab = receipt.kind === "delivery" ? "Deliveries" : receipt.kind === "sale" ? "Sales" : "Payments";
    choosePharmacy(receipt.pharmacyId);
    setActiveTab(tab);
    setQuickAction({ tab, key: ++quickSerial.current, editId: receipt.id, fromStart: false });
  }

  async function retryPending() {
    setPendingError("");
    syncJobs.current++;
    setSyncing(true);
    try { const saved = await pendingWrites.flush(writeScope, { retryFailed: true }); if (saved) { setWriteNotice({ state: "saved", text: `${saved} catatan antrean tersimpan di server.`, receipt: confirmedReceipt(pendingWrites.lastConfirmed(writeScope)), awaitingRefresh: true }); await refresh(); } }
    catch (error) { setPendingError(error.message); }
    finally {
      syncJobs.current = Math.max(0, syncJobs.current - 1);
      if (syncJobs.current === 0) setSyncing(false);
    }
  }

  function repairPending(entry) {
    try {
      const draft = queuedDraft(entry);
      openQuick(draft.tab, draft.form.pharmacy_id, draft);
    } catch (error) { setPendingError(error.message); }
  }

  function discardPending(entry) {
    const label = entry.name === "save_sale" ? "Penjualan" : entry.name === "save_money_record" ? "Pembayaran" : entry.name === "save_delivery" ? "Pengiriman" : entry.name === "save_business_check" ? "Tindak lanjut" : "Retur";
    confirmAction({
      title: "Hapus dari antrean",
      message: `Batalkan dan hapus ${label} (${pharmacyName(data, entry.args.p_document.pharmacy_id)}) dari antrean HP? Catatan ini belum dikirim ke server.`,
      confirmLabel: "Hapus dari antrean",
      onConfirm: () => {
        if (syncing) return;
        try {
          if (pendingWrites.discard(writeScope, entry.id)) toast(setMessage, "Catatan antrean dihapus dari HP.");
          else toast(setMessage, "Catatan sedang dikirim, tidak dapat dibatalkan sekarang.");
        } catch (error) { setPendingError(error.message); }
      },
    });
  }

  async function saveBusinessName(nextName) {
    const trimmed = String(nextName || "").trim();
    if (!trimmed) throw new Error("Nama usaha wajib diisi.");
    if (!business?.id || business.owner_id !== user.id) throw new Error("Hanya pemilik utama usaha yang dapat mengubah nama usaha.");
    const { data: updated, error } = await supabase.from("businesses").update({ name: trimmed, updated_at: new Date().toISOString() }).eq("id", business.id).select().single();
    if (error) throw error;
    if (!updated) throw new Error("Nama usaha tidak dapat diperbarui.");
    contextRef.current = { ...contextRef.current, business: updated, loadedAt: Date.now() };
    setBusiness(updated);
    return updated;
  }

  function confirmAction(config) {
    setConfirmState(config);
  }

  function handleSearchSelectPharmacy(pharmacyId) {
    if (!pharmacyId) return;
    openPharmacy(pharmacyId);
  }

  function handleSearchSelectPharmacyStart(pharmacyId) {
    if (!pharmacyId) return;
    choosePharmacy(pharmacyId);
    navigate("Start");
  }

  function handleSearchSelectProduct(product) {
    if (!product?.name) return;
    setInventorySearchJump((curr) => ({ query: product.name, key: curr.key + 1 }));
    navigate("Inventory", "", "");
  }

  function handleSearchSelectTransaction(tx) {
    if (!tx?.tab) return;
    const txMonth = /^\d{4}-\d{2}/.test(tx.date || "") ? tx.date.slice(0, 7) : "";
    if (tx.tab === "Finance") {
      setFinanceFilters((current) => ({ ...current, month: txMonth, startDate: "", endDate: "" }));
    } else if (txMonth) {
      setFilters((current) => ({ ...current, month: txMonth, startDate: "", endDate: "" }));
    }
    if (tx.pharmacy_id) {
      const targetKey = tx.subtab === "returns" ? "Returns" : tx.tab;
      setTxPharmacyJump((curr) => ({ tab: targetKey, pharmacyId: tx.pharmacy_id, key: curr.key + 1 }));
    }
    navigate(tx.tab, "", tx.subtab || "");
  }

  return (
    <FormDraftScope.Provider value={`${user.id}:${business?.id || "personal"}`}><div className="app">
      <a className="skip-link" href="#workspace" onClick={(event) => { event.preventDefault(); document.getElementById("workspace")?.focus(); }}>Langsung ke area kerja</a>
      <AppSidebar user={user} tabs={visibleTabs} activeTab={activeTab} setActiveTab={setActiveTab} />
      <main className="content" id="workspace" tabIndex={-1}>
        <Topbar activeTab={activeTab} loading={loading && Boolean(role) && connectionOnline} message={message} theme={theme} toggleTheme={toggleTheme} onOpenSearch={role ? () => setQuickSearchOpen(true) : undefined} />
        {(!connectionOnline || (cachedAt > 0 && !loading)) && <section className="connection-banner" role="status"><strong>{connectionOnline ? "Salinan data di HP" : "Tanpa internet"}</strong><span>{cachedAt ? `Salinan ${new Date(cachedAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })}. ` : ""}Transaksi di antrean belum masuk stok dan laporan.</span></section>}
        {writeNotice && <SaveConfirmation key={writeNotice.receipt?.savedAt || `${writeNotice.state}:${writeNotice.text}`} notice={writeNotice} data={data} canEdit={isOwner && connectionOnline && !loading && !loadError && !cachedAt} onEdit={editReceipt} onQuick={openQuick} businessName={business?.name || "FIFA Herbal"} onClose={() => setWriteNotice(null)} />}
        {(pendingEntries.length > 0 || pendingError) && <section className="panel pending-panel" data-syncing={syncing ? "true" : undefined} aria-label="Antrean penyimpanan"><div className="section-head"><h3>Antrean · {pendingError ? "Perlu diperiksa" : `${pendingEntries.length} catatan`}</h3><button type="button" className="secondary" data-loading={syncing ? "true" : undefined} disabled={syncing || !connectionOnline} onClick={retryPending}>{syncing ? "Mengirim…" : "Kirim ulang"}</button></div><p>Belum tersimpan di server. Gunakan Kirim ulang untuk transaksi di sini.</p>{pendingError && <p role="alert">{pendingError}</p>}<ul>{pendingEntries.map((entry) => {
          const entryLabel = entry.name === "save_sale" ? "Penjualan" : entry.name === "save_money_record" ? "Pembayaran" : entry.name === "save_delivery" ? "Pengiriman" : entry.name === "save_business_check" ? "Tindak lanjut" : "Retur";
          const entryDate = entry.args.p_document.date || entry.args.p_document.next_followup || entry.args.p_document.due_date || "";
          return <li key={entry.id}><span><strong>{entryLabel}{entryDate ? ` · ${formatDisplayDate(entryDate)}` : ""}</strong><small>{pharmacyName(data, entry.args.p_document.pharmacy_id)} · {entry.status === "failed" ? "Perlu diperbaiki" : "Menunggu konfirmasi"}{entry.error ? `: ${friendlySupabaseError({ message: entry.error })}` : ""}</small></span><div className="pending-item-actions">{entry.status === "failed" && <button type="button" className="secondary" disabled={syncing} onClick={() => repairPending(entry)}>Perbaiki</button>}<button type="button" className="danger" disabled={syncing} onClick={() => discardPending(entry)}>Batalkan</button></div></li>;
        })}</ul></section>}
        {loadError && (connectionOnline || !dataReady) && (accessRequired
          ? <section className="panel welcome-access-card" role="status">
              <h3>Akun Anda belum terhubung ke usaha</h3>
              <p className="muted">Jika Anda staf penjualan, minta pemilik usaha mengundang email <strong>{user.email}</strong> melalui menu <em>Tim &amp; Aktivitas</em>, lalu tekan tombol di bawah ini.</p>
              <div className="welcome-access-actions">
                <button type="button" disabled={creatingBusiness || loading} onClick={() => refresh()}>Periksa akses lagi</button>
              </div>
              <details className="owner-setup-disclosure">
                <summary>Pemilik usaha baru? Buat usaha sendiri</summary>
                <p className="muted">Gunakan pilihan ini hanya jika Anda adalah pemilik usaha baru yang belum memiliki ruang kerja di FIFA Herbal.</p>
                <button type="button" className="secondary" data-loading={creatingBusiness ? "true" : undefined} disabled={creatingBusiness || loading || !connectionOnline} onClick={createOwnBusiness}>{creatingBusiness ? "Menyiapkan usaha…" : "Buat usaha sendiri"}</button>
              </details>
            </section>
          : <section className="error-panel" role="alert"><strong>Data belum berhasil diperbarui.</strong><span>{loadError}</span><button type="button" className="secondary" disabled={loading} onClick={() => refresh()}>Coba lagi</button></section>)}
        {loading && !role && <section className="panel loading-panel workspace-skeleton" role="status" aria-live="polite">
          <div className="loading-panel-head"><span className="loading-dot" aria-hidden="true" /><span>Memuat area kerja…</span></div>
          <div className="skeleton-grid" aria-hidden="true">
            <div className="skeleton-card"><span className="skeleton-line w-40" /><span className="skeleton-line h-lg w-75" /><span className="skeleton-line w-60" /></div>
            <div className="skeleton-card"><span className="skeleton-line w-50" /><span className="skeleton-line h-lg w-65" /><span className="skeleton-line w-45" /></div>
          </div>
        </section>}
        {role && <TabPage active={activeTab === "Start"}><DailyHome data={data} pharmacyId={quickPharmacyId} setPharmacyId={choosePharmacy} recentIds={recentPharmacyIds} openQuick={openQuick} openPharmacy={openPharmacy} navigate={setActiveTab} ui={sharedUi} loading={!dataReady} pendingEntries={pendingEntries} isOwner={isOwner} /></TabPage>}
        {role && <Dialog title="Detail apotek" open={Boolean(detailPharmacyId)} onClose={() => navigate(activeTab, "", activeSubtab)}>{activeDetailId && (() => {
          const DetailView = typeof LazyPharmacyDetail !== "undefined" ? LazyPharmacyDetail : PharmacyDetail;
          const node = <DetailView key={activeDetailId} data={data} pharmacyId={activeDetailId} openQuick={openQuick} Table={Table} Metric={Metric} />;
          return typeof LazyPharmacyDetail !== "undefined" ? <ChunkErrorBoundary key={activeDetailId}><React.Suspense fallback={<div className="loading-panel detail-skeleton" role="status" aria-live="polite"><div className="loading-panel-head"><span className="loading-dot" aria-hidden="true" /><span>Memuat detail apotek…</span></div><div className="skeleton-grid" aria-hidden="true"><div className="skeleton-card"><span className="skeleton-line w-45" /><span className="skeleton-line h-lg w-70" /></div><div className="skeleton-card"><span className="skeleton-line w-45" /><span className="skeleton-line h-lg w-70" /></div></div></div>}>{node}</React.Suspense></ChunkErrorBoundary> : node;
        })()}</Dialog>}
        {isOwner && <TabPage active={activeTab === "Dashboard"}>
          <WorkspaceTabs tabs={[{ id: "overview", label: "Ringkasan" }, { id: "reports", label: "Laporan & CSV" }]} active={activeSubtab === "reports" ? "reports" : "overview"} onSelect={(sub) => navigate("Dashboard", "", sub === "overview" ? "" : sub)} />
          <div key={activeSubtab === "reports" ? "reports" : "overview"} className="subtab-stage">
            {activeSubtab === "reports"
              ? <Reports data={data} filters={reportFilters} setFilters={setReportFilters} />
              : <Dashboard data={data} filters={filters} setFilters={setFilters} loading={loading && !dataReady} loadError={dataReady ? "" : loadError} openQuick={openQuick} openPharmacy={openPharmacy} businessName={business?.name || "FIFA Herbal"} />}
          </div>
        </TabPage>}
        {isOwner && <TabPage active={activeTab === "Products"}><Products data={data} run={run} confirmAction={confirmAction} userId={user.id} businessId={business?.id} /></TabPage>}
        {dataReady && <TabPage active={activeTab === "Inventory"}>
          <WorkspaceTabs tabs={[
            { id: "stock", label: "Posisi stok" },
            { id: "returns", label: "Retur" },
            ...(isOwner ? [{ id: "lots", label: "Batch & ED" }, { id: "counts", label: "Periksa stok" }, { id: "movements", label: "Mutasi stok" }] : []),
          ]} active={isOwner ? (["returns", "lots", "counts", "movements"].includes(activeSubtab) ? activeSubtab : "stock") : (activeSubtab === "returns" ? "returns" : "stock")} onSelect={(sub) => navigate("Inventory", "", sub === "stock" ? "" : sub)} />
          <div key={isOwner ? (["returns", "lots", "counts", "movements"].includes(activeSubtab) ? activeSubtab : "stock") : (activeSubtab === "returns" ? "returns" : "stock")} className="subtab-stage">
            {activeSubtab === "returns"
              ? <InventoryReturns data={data} filters={filters} setFilters={setFilters} run={run} confirmAction={confirmAction} userId={user.id} businessId={business?.id} defaultPharmacyId={quickPharmacyId} quickActionKey={quickAction.tab === "Returns" ? quickAction.key : 0} quickRepair={quickAction.tab === "Returns" ? quickAction.repair : null} onChoosePharmacy={choosePharmacy} onQuickDone={finishQuickAction} onCloseForm={clearQuickAction} canDelete={isOwner} pendingEntries={pendingEntries} pharmacyJump={txPharmacyJump.tab === "Returns" ? txPharmacyJump : null} onConsumeJump={() => setTxPharmacyJump({ tab: "", pharmacyId: "", key: 0 })} />
              : isOwner && activeSubtab === "lots"
                ? <BatchExpiryPanel data={data} ui={sharedUi} openPharmacy={openPharmacy} />
                : isOwner && activeSubtab === "counts"
                  ? <StockCheckPanel data={data} businessId={business?.id} run={run} ui={sharedUi} fresh={!loadError && !loading && !cachedAt} openPharmacy={openPharmacy} />
                  : isOwner && activeSubtab === "movements"
                    ? <InventoryMovements data={data} filters={filters} setFilters={setFilters} showCreator={isOwner} />
                    : <Inventory data={data} openPharmacy={openPharmacy} isOwner={isOwner} initialQueryJump={inventorySearchJump} onConsumeJump={() => setInventorySearchJump({ query: "", key: 0 })} />}
          </div>
        </TabPage>}
        {dataReady && <TabPage canEdit={isOwner} active={activeTab === "Deliveries"}><Deliveries data={data} filters={filters} setFilters={setFilters} run={run} confirmAction={confirmAction} userId={user.id} businessId={business?.id} defaultPharmacyId={quickPharmacyId} quickActionKey={quickAction.tab === "Deliveries" ? quickAction.key : 0} quickEditId={quickAction.tab === "Deliveries" ? quickAction.editId : ""} quickRepair={quickAction.tab === "Deliveries" ? quickAction.repair : null} onChoosePharmacy={choosePharmacy} onQuickDone={finishQuickAction} onCloseForm={clearQuickAction} canCreate canManage={isOwner} pharmacyJump={txPharmacyJump.tab === "Deliveries" ? txPharmacyJump : null} onConsumeJump={() => setTxPharmacyJump({ tab: "", pharmacyId: "", key: 0 })} /></TabPage>}
        {dataReady && <TabPage canEdit={isOwner} active={activeTab === "Sales"}><Sales data={data} filters={filters} setFilters={setFilters} run={run} confirmAction={confirmAction} userId={user.id} businessId={business?.id} defaultPharmacyId={quickPharmacyId} quickActionKey={quickAction.tab === "Sales" ? quickAction.key : 0} quickEditId={quickAction.tab === "Sales" ? quickAction.editId : ""} quickRepair={quickAction.tab === "Sales" ? quickAction.repair : null} onChoosePharmacy={choosePharmacy} onQuickDone={finishQuickAction} onCloseForm={clearQuickAction} canDelete={isOwner} pendingEntries={pendingEntries} pharmacyJump={txPharmacyJump.tab === "Sales" ? txPharmacyJump : null} onConsumeJump={() => setTxPharmacyJump({ tab: "", pharmacyId: "", key: 0 })} /></TabPage>}
        {dataReady && <TabPage canEdit={isOwner} active={activeTab === "Payments"}><Payments data={data} filters={filters} setFilters={setFilters} run={run} confirmAction={confirmAction} userId={user.id} businessId={business?.id} defaultPharmacyId={quickPharmacyId} quickActionKey={quickAction.tab === "Payments" ? quickAction.key : 0} quickEditId={quickAction.tab === "Payments" ? quickAction.editId : ""} quickRepair={quickAction.tab === "Payments" ? quickAction.repair : null} onChoosePharmacy={choosePharmacy} onQuickDone={finishQuickAction} onCloseForm={clearQuickAction} canDelete={isOwner} pendingEntries={pendingEntries} pharmacyJump={txPharmacyJump.tab === "Payments" ? txPharmacyJump : null} onConsumeJump={() => setTxPharmacyJump({ tab: "", pharmacyId: "", key: 0 })} /></TabPage>}
        {role && <TabPage active={activeTab === "Collections"}>
          <WorkspaceTabs tabs={[{ id: "collections", label: "Tagihan & tindak lanjut" }, { id: "pharmacies", label: "Daftar apotek" }]} active={activeSubtab === "pharmacies" ? "pharmacies" : "collections"} onSelect={(sub) => navigate("Collections", "", sub === "collections" ? "" : sub)} />
          <div key={activeSubtab === "pharmacies" ? "pharmacies" : "collections"} className="subtab-stage">
            {activeSubtab === "pharmacies"
              ? <Pharmacies data={data} run={run} confirmAction={confirmAction} userId={user.id} businessId={business?.id} openPharmacy={openPharmacy} canManage={isOwner} />
              : activeTab === "Collections" && <CollectionsPage data={data} businessId={business?.id} run={run} ui={sharedUi} openQuick={openQuick} businessName={business?.name || "FIFA Herbal"} fresh={!loadError && !loading && !cachedAt} quickActionKey={quickAction.tab === "Collections" ? quickAction.key : 0} quickRepair={quickAction.tab === "Collections" ? quickAction.repair : null} onQuickDone={finishQuickAction} />}
          </div>
        </TabPage>}
        {isOwner && <TabPage active={activeTab === "Finance"}>
          <WorkspaceTabs tabs={[{ id: "cashflow", label: "Arus kas & batas stok" }, { id: "expenses", label: "Pengeluaran" }, { id: "supplier_payments", label: "Pembayaran pemasok" }, { id: "review", label: "Review bulanan" }]} active={["expenses", "supplier_payments", "review"].includes(activeSubtab) ? activeSubtab : "cashflow"} onSelect={(sub) => navigate("Finance", "", sub === "cashflow" ? "" : sub)} />
          <div key={["expenses", "supplier_payments", "review"].includes(activeSubtab) ? activeSubtab : "cashflow"} className="subtab-stage">
            {activeSubtab === "expenses"
              ? <Expenses data={data} filters={financeFilters} setFilters={setFinanceFilters} run={run} confirmAction={confirmAction} userId={user.id} businessId={business?.id} />
              : activeSubtab === "supplier_payments"
                ? <SupplierPayments data={data} filters={financeFilters} setFilters={setFinanceFilters} run={run} confirmAction={confirmAction} businessId={business?.id} />
                : activeSubtab === "review"
                  ? <MonthlyReviewPanel data={data} businessId={business?.id} run={run} ui={sharedUi} fresh={!loadError && !loading && !cachedAt} openPharmacy={openPharmacy} />
                  : <Finance data={data} filters={financeFilters} setFilters={setFinanceFilters} scope={writeScope} stockHistoryReady={dataReady && !loadError && !cachedAt} />}
          </div>
        </TabPage>}
        {isOwner && <TabPage active={activeTab === "Team"}>
          <WorkspaceTabs tabs={[{ id: "audit", label: "Aktivitas & log" }, { id: "members", label: "Tim & profil usaha" }]} active={activeSubtab === "members" ? "members" : "audit"} onSelect={(sub) => navigate("Team", "", sub === "audit" ? "" : sub)} />
          {teamActivity.error && !cachedAt && <section className="error-panel" role="alert"><strong>Riwayat aktivitas atau undangan gagal dimuat.</strong><span>{teamActivity.error}</span><button type="button" className="secondary" disabled={teamActivity.loading} onClick={() => refreshTeamActivity()}>Coba lagi</button></section>}
          <div key={activeSubtab === "members" ? "members" : "audit"} className="subtab-stage">
            {activeSubtab === "members"
              ? (cachedAt ? (loading && connectionOnline ? <p className="panel loading-panel" role="status"><span className="loading-dot" aria-hidden="true" />Memperbarui data tim…</p> : <p className="panel">Pengelolaan tim memerlukan koneksi. Perbarui data sebelum mengubah akses.</p>) : !teamActivity.loaded && teamActivity.loading ? <p className="panel loading-panel" role="status"><span className="loading-dot" aria-hidden="true" />Memuat data tim…</p> : <Team data={{ ...data, businessInvites: teamActivity.businessInvites }} run={run} confirmAction={confirmAction} onRenameMember={setRenameMember} userId={user.id} userEmail={user.email} businessId={business?.id} business={business} onSaveBusinessName={(name) => run(() => saveBusinessName(name), "Nama usaha tersimpan.")} />)
              : (cachedAt ? (loading && connectionOnline ? <p className="panel loading-panel" role="status"><span className="loading-dot" aria-hidden="true" />Memperbarui riwayat aktivitas…</p> : <p className="panel">Riwayat aktivitas tidak disimpan dalam salinan offline. Hubungkan internet dan perbarui data.</p>) : !teamActivity.loaded && teamActivity.loading ? <p className="panel loading-panel" role="status"><span className="loading-dot" aria-hidden="true" />Memuat riwayat aktivitas…</p> : <Audit data={{ ...data, auditLogs: teamActivity.auditLogs }} />)}
          </div>
        </TabPage>}
        <ConfirmDialog state={confirmState} onClose={() => setConfirmState(null)} />
        <RenameMemberDialog member={renameMember} onClose={() => setRenameMember(null)} onSave={(name) => run(() => saveTeamMemberName(renameMember, name), "Nama tersimpan.")} />
        {role && typeof QuickSearch !== "undefined" && <QuickSearch
          open={quickSearchOpen}
          onOpen={() => setQuickSearchOpen(true)}
          onClose={() => setQuickSearchOpen(false)}
          data={data}
          isOwner={isOwner}
          recentPharmacyIds={recentPharmacyIds}
          onSelectPharmacy={handleSearchSelectPharmacy}
          onSelectPharmacyStart={handleSearchSelectPharmacyStart}
          onSelectProduct={handleSearchSelectProduct}
          onSelectTransaction={handleSearchSelectTransaction}
        />}
      </main>
    </div></FormDraftScope.Provider>
  );
}

function WorkspaceTabs({ tabs, active, onSelect }) {
  const ref = useRef(null);
  const indicator = useSlidingIndicator(ref, active);
  return <div ref={ref} className="workspace-subtabs" data-indicator={indicator ? "ready" : undefined} role="group" aria-label="Bagian halaman">
    {indicator && <span className="sliding-pill" aria-hidden="true" style={{ transform: `translate3d(${indicator.x}px, ${indicator.y}px, 0)`, width: `${indicator.width}px`, height: `${indicator.height}px` }} />}
    {tabs.map((item) => <button type="button" key={item.id} aria-pressed={active === item.id} className={active === item.id ? "active" : "secondary"} onClick={() => onSelect(item.id)}>{item.label}</button>)}
  </div>;
}

// Hidden forms must receive permission changes before their next visit.
const TabPage = React.memo(function TabPage({ active, children }) {
  const [visited, setVisited] = useState(active);
  if (active && !visited) setVisited(true);
  return <PageVisibility.Provider value={active}>{(active || visited) && <section className="tab-page" hidden={!active}>{children}</section>}</PageVisibility.Provider>;
}, (previous, next) => !previous.active && !next.active && previous.canEdit === next.canEdit);

function AppSidebar({ user, tabs, activeTab, setActiveTab }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const signOutPending = useRef(false);
  const restoreMenuFocus = useRef(true);
  useEffect(() => setMenuOpen(false), [activeTab]);
  useEffect(() => {
    const closeMenu = () => setMenuOpen(false);
    window.addEventListener("popstate", closeMenu);
    return () => window.removeEventListener("popstate", closeMenu);
  }, []);
  function navigate(tab) {
    restoreMenuFocus.current = false;
    setActiveTab(tab);
    setMenuOpen(false);
    requestAnimationFrame(() => {
      document.getElementById("workspace")?.focus({ preventScroll: true });
      window.scrollTo({ top: 0 });
    });
  }
  async function signOut() {
    if (signOutPending.current) return;
    signOutPending.current = true; setSigningOut(true); setSignOutError("");
    try {
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) throw error;
      await clearOfflineSnapshot(user.id);
    } catch (error) { setSignOutError(friendlySupabaseError(error)); }
    finally { signOutPending.current = false; setSigningOut(false); }
  }
  const primary = primaryTabs.filter((tab) => tabs.includes(tab));
  const navigation = <nav aria-label="Navigasi utama">
    <div className="nav-group">{primary.map((tab) => { const Icon = tabIcons[tab]; return <button type="button" key={tab} data-tab={tab} className={activeTab === tab ? "active" : ""} aria-current={activeTab === tab ? "page" : undefined} onClick={() => navigate(tab)}><Icon aria-hidden="true" /><span>{primaryTabLabel(tab)}</span></button>; })}</div>
    <details className="more-navigation" open><summary>Menu lainnya</summary>
    <div className="more-navigation-groups">
    {navGroups.map((group) => {
      const visibleGroupTabs = group.tabs.filter((tab) => tabs.includes(tab)).filter((tab) => !primaryTabs.includes(tab));
      if (!visibleGroupTabs.length) return null;
      const groupTitle = displayName(group.label);
      const duplicateSingle = visibleGroupTabs.length === 1 && displayName(visibleGroupTabs[0]) === groupTitle;
      return <div className="nav-group" role="group" aria-label={groupTitle} key={group.label}>
        {!duplicateSingle && <span className="nav-group-label" aria-hidden="true">{groupTitle}</span>}
        {visibleGroupTabs.map((tab) => {
          const Icon = tabIcons[tab];
          return <button type="button" key={tab} data-tab={tab} className={activeTab === tab ? "active" : ""} aria-current={activeTab === tab ? "page" : undefined} onClick={() => navigate(tab)}><Icon aria-hidden="true" /> <span>{displayName(tab)}</span></button>;
        })}
      </div>;
    })}</div></details>
  </nav>;
  return <><aside className="sidebar">
    <div className="brand-block">
      <div className="brand-mark" aria-hidden="true"><Leaf aria-hidden="true" /></div>
      <div className="brand-copy">
        <span className="brand-title">FIFA Herbal</span>
        <span className="brand-subtitle">Konsinyasi Apotek</span>
      </div>
    </div>
    {navigation}
    <div className="sidebar-footer">
      <p className="account-email">{user.email}</p>
      <button type="button" className="ghost sign-out" data-loading={signingOut ? "true" : undefined} disabled={signingOut} onClick={signOut}><LogOut aria-hidden="true" /> <span>{signingOut ? "Keluar…" : "Keluar"}</span></button>
      {signOutError && <p role="alert">{signOutError}</p>}
    </div>
  </aside>
    <nav className="mobile-nav" aria-label="Halaman utama">
      {primaryTabs.filter((tab) => tabs.includes(tab)).map((tab) => {
        const Icon = tabIcons[tab];
        return <button type="button" key={tab} data-tab={tab} aria-label={primaryTabLabel(tab)} aria-current={activeTab === tab ? "page" : undefined} onClick={() => navigate(tab)}><Icon aria-hidden="true" /><span>{mobileTabLabels[tab] || primaryTabLabel(tab)}</span></button>;
      })}
      <button type="button" data-tab="Menu" aria-label="Semua halaman" aria-haspopup="dialog" aria-expanded={menuOpen} onClick={() => { restoreMenuFocus.current = true; setMenuOpen(true); }}><Menu aria-hidden="true" /><span>Menu</span></button>
    </nav>
    <Dialog title="Semua halaman" open={menuOpen} restoreFocus={restoreMenuFocus.current} onClose={() => { restoreMenuFocus.current = true; setMenuOpen(false); }}>
      <div className="menu-navigation">{navigation}</div>
      <div className="sidebar-footer"><p className="account-email">{user.email}</p><button type="button" className="secondary" data-loading={signingOut ? "true" : undefined} disabled={signingOut} onClick={signOut}><LogOut aria-hidden="true" />{signingOut ? "Keluar…" : "Keluar"}</button>{signOutError && <p role="alert">{signOutError}</p>}</div>
    </Dialog>
  </>;
}

function Topbar({ activeTab, loading, message, theme, toggleTheme, onOpenSearch }) {
  const toastText = typeof message === "object" && message !== null ? message.text : message;
  const toastKey = typeof message === "object" && message !== null ? message.id : message;
  return <div className="topbar" data-loading={loading ? "true" : undefined}>
    <div className="topbar-title">
      <span className="topbar-brand" aria-hidden="true"><Leaf aria-hidden="true" /></span>
      <h1 key={activeTab}>{primaryTabLabel(activeTab)}</h1>
    </div>
    <div className="topbar-actions">
      {loading && <span role="status" className="sync-status">Memperbarui…</span>}
      {onOpenSearch && typeof QuickSearchTrigger !== "undefined" && <QuickSearchTrigger onOpen={onOpenSearch} />}
      <ThemeToggle theme={theme} toggleTheme={toggleTheme} />
      {toastText && <span key={toastKey} className="toast" role="status" aria-live="polite">{toastText}</span>}
    </div>
  </div>;
}

function ThemeToggle({ theme, toggleTheme }) {
  const dark = theme === "dark";
  return <button type="button" className="secondary theme-toggle" data-theme-mode={theme} onClick={toggleTheme} aria-label={dark ? "Gunakan tampilan terang" : "Gunakan tampilan gelap"} title={dark ? "Gunakan tampilan terang" : "Gunakan tampilan gelap"}>
    <span key={theme} className="icon-swap" aria-hidden="true">{dark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}</span>
    <span key={`label-${theme}`} className="theme-toggle-label text-swap">{dark ? "Terang" : "Gelap"}</span>
  </button>;
}

function MetricNotes({ filters, ledger = false, children }) {
  const items = metricNoteItems(filters, ledger);
  return <details className="metric-notes"><summary>Dasar perhitungan</summary><ul className="metric-notes-list">{children}{items.map((item) => <li key={item}>{item}</li>)}</ul></details>;
}

async function copyPlainText(text) {
  if (!text) return false;
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back below when Clipboard API is unavailable.
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand?.("copy");
    document.body.removeChild(area);
    return Boolean(ok);
  } catch {
    return false;
  }
}

function Dashboard({ data, filters, setFilters, openQuick, openPharmacy, loading = false, loadError = "", businessName = "FIFA Herbal", insight = "" }) {
  const currentDate = today();
  const [copyState, setCopyState] = useState("");
  const copyTimer = useRef(null);
  useEffect(() => () => clearTimeout(copyTimer.current), []);
  const overview = useMemo(() => loading || loadError ? null : dashboardOverview(data, filters, currentDate), [data, filters.month, filters.pharmacyId, loading, loadError, currentDate]);
  const comparison = useMemo(() => overview && typeof dashboardComparisonAndInsights === "function" ? dashboardComparisonAndInsights(data, overview, { asOf: currentDate }) : null, [data, overview, currentDate]);
  const selectedPharmacyLabel = overview?.pharmacyId ? pharmacyName(data, overview.pharmacyId) : "";
  const summaryText = useMemo(() => overview && comparison && typeof formatOwnerSummaryMessage === "function" ? formatOwnerSummaryMessage(overview, comparison, businessName, selectedPharmacyLabel) : "", [overview, comparison, businessName, selectedPharmacyLabel]);
  useEffect(() => { clearTimeout(copyTimer.current); setCopyState(""); }, [summaryText]);
  if (!overview) return <section className={`panel dashboard-unavailable${loading ? " loading-panel" : ""}`} role="status">
    <div className={loading ? "loading-panel-head" : undefined}>{loading && <span className="loading-dot" aria-hidden="true" />}<span>{loading ? "Memuat ringkasan dan grafik…" : "Ringkasan belum tersedia. Perbarui data untuk melihat angka."}</span></div>
    {loading && <div className="skeleton-grid skeleton-bento" aria-hidden="true">
      <div className="skeleton-card skeleton-hero"><span className="skeleton-line w-35" /><span className="skeleton-line h-xl w-65" /><span className="skeleton-line w-45" /></div>
      <div className="skeleton-card skeleton-hero"><span className="skeleton-line w-35" /><span className="skeleton-line h-xl w-65" /><span className="skeleton-line w-45" /></div>
      <div className="skeleton-card"><span className="skeleton-line w-50" /><span className="skeleton-line h-lg w-70" /></div>
      <div className="skeleton-card"><span className="skeleton-line w-50" /><span className="skeleton-line h-lg w-70" /></div>
      <div className="skeleton-card"><span className="skeleton-line w-50" /><span className="skeleton-line h-lg w-70" /></div>
      <div className="skeleton-card"><span className="skeleton-line w-50" /><span className="skeleton-line h-lg w-70" /></div>
    </div>}
  </section>;
  const { summary: t, rankings, months, month, pharmacyId, outstandingPharmacies, agedStock, monthlyAverage } = overview;
  const currentMonth = currentDate.slice(0, 7);
  const scopedFilters = { ...filters, month, startDate: "", endDate: "" };
  const moneyValue = (value) => value == null ? "Belum dialokasikan" : money.format(value);
  const margin = t.margin == null ? "—" : new Intl.NumberFormat("id-ID", { style: "percent", maximumFractionDigits: 1 }).format(t.margin);
  const periodKey = month + ":" + pharmacyId;
  async function handleCopySummary() {
    clearTimeout(copyTimer.current);
    const ok = await copyPlainText(summaryText);
    setCopyState(ok ? "copied" : "error");
    copyTimer.current = setTimeout(() => setCopyState(""), 2400);
  }
  const metricGroups = [
    { id: "sales", label: "Penjualan", value: money.format(t.omzet), featured: true, className: "hero-metric hero-metric-lead",
      delta: comparison?.deltas?.omzet || null,
      caption: `${numbers.format(t.sold)} unit terjual`,
      details: [{ label: "Terjual (unit)", value: numbers.format(t.sold) }] },
    { id: "profit", label: pharmacyId ? "Laba apotek" : "Keuntungan", value: money.format(t.profit), tone: t.profit < 0 ? "red" : "neutral", className: "hero-metric",
      delta: comparison?.deltas?.profit || null,
      caption: `Margin ${margin}`,
      details: [{ label: "Laba penjualan (Rp)", value: money.format(t.gross_profit) }, { label: pharmacyId ? "Margin sebelum biaya bersama" : "Margin keuntungan", value: margin }] },
    { id: "paid", label: "Setoran apotek", value: money.format(t.paid),
      delta: comparison?.deltas?.paid || null,
      caption: comparison?.collectionRate != null ? `Rasio tertagih ${Math.round(comparison.collectionRate * 100)}%` : undefined,
      details: [{ label: "Pembayaran pemasok (Rp)", value: moneyValue(t.supplier_payments) }, { label: "Arus kas tercatat (Rp)", value: moneyValue(t.net_cash) }] },
    { id: "outstanding", label: "Sisa tagihan", value: money.format(t.outstanding), tone: t.outstanding > 0 ? "amber" : "neutral",
      delta: comparison?.deltas?.outstanding || null,
      disclosure: {
        label: `${numbers.format(outstandingPharmacies.length)} apotek`,
        content: outstandingPharmacies.length ? <ul className="outstanding-list" aria-label="Apotek dengan tagihan">
          {outstandingPharmacies.map((row, idx) => <li key={row.id} style={{ "--i": Math.min(idx, 7) }}><button type="button" onClick={() => openPharmacy(row.id)}><span>{row.label}</span><span>{money.format(row.value)}</span></button></li>)}
        </ul> : <p className="empty-state">Tidak ada tagihan.</p>,
      },
      details: [{ label: "Kredit / kelebihan pembayaran (Rp)", value: money.format(t.credits) }, { label: "Saldo tagihan bersih (Rp)", value: money.format(t.unpaid) }] },
    { id: "expenses", label: "Pengeluaran usaha", value: moneyValue(t.expenses), isStatus: t.expenses == null,
      details: [{ label: "Harga pokok penjualan (Rp)", value: money.format(t.modal_sold) }, { label: "Kerugian stok (Rp)", value: money.format(t.stock_loss), tone: t.stock_loss ? "red" : "neutral" }] },
    { id: "stock", label: "Sisa stok", value: `${numbers.format(t.remaining)} unit`, className: "metric-span-mobile",
      captionKey: `${t.deliveryCount}:${t.sent}:${t.modal_delivered}`,
      caption: <>{numbers.format(t.deliveryCount)} pengiriman · {numbers.format(t.sent)} unit<br /><b>{money.format(t.modal_delivered)}</b> harga beli</>,
      details: [{ label: "Perkiraan nilai sisa stok (harga beli, Rp)", value: money.format(t.modal_remaining) }, { label: "Diretur (unit)", value: numbers.format(t.returned) }] },
  ];
  const cashSeries = [{ key: "paid", label: "Pembayaran diterima" }, ...(!pharmacyId ? [{ key: "cash_out", label: "Pemasok + pengeluaran" }] : [])];
  const charts = [
    { id: "sales", shortTitle: "Penjualan", title: "Pendapatan penjualan bulanan (Rp)", description: "Penjualan yang tercatat pada tanggal laporan, bukan jumlah pembayaran.",
      rows: months, series: [{ key: "omzet", label: "Pendapatan penjualan" }], unit: "Rp", format: moneyValue, extra: { key: "sold", label: "Terjual (unit)", format: numbers.format },
      headers: ["Bulan", "Terjual (unit)", "Pendapatan penjualan (Rp)"], render: (row) => [dashboardMonthLabel(row.month), row.sold, money.format(row.omzet)] },
    { id: "profit", shortTitle: "Keuntungan", title: "Keuntungan penjualan bulanan (Rp)", description: pharmacyId ? "Keuntungan = penjualan − HPP − kerugian stok. Pengeluaran usaha bersama belum dialokasikan ke apotek." : "Keuntungan = penjualan − HPP − kerugian stok − pengeluaran usaha tercatat.",
      rows: months, series: [{ key: "gross_profit", label: "Laba penjualan" }, { key: "profit", label: pharmacyId ? "Laba setelah kerugian stok" : "Keuntungan setelah biaya" }], line: true, unit: "Rp", format: moneyValue,
      details: "Rincian keuntungan per bulan", headers: ["Bulan", "Pendapatan penjualan (Rp)", "HPP (Rp)", "Kerugian stok (Rp)", "Pengeluaran (Rp)", "Keuntungan (Rp)"],
      render: (row) => [dashboardMonthLabel(row.month), money.format(row.omzet), money.format(row.modal_sold), money.format(row.stock_loss), moneyValue(row.expenses), money.format(row.profit)] },
    { id: "cash", shortTitle: "Arus kas", title: "Arus kas bulanan (Rp)", description: pharmacyId ? "Pembayaran pelanggan apotek ini. Pembayaran pemasok dan pengeluaran bersama belum dialokasikan." : "Kas masuk dari pelanggan dibandingkan kas keluar kepada pemasok dan pengeluaran. Bukan saldo rekening atau laba.",
      rows: months, series: cashSeries, unit: "Rp", format: moneyValue,
      headers: ["Bulan", "Pembayaran diterima (Rp)", "Pembayaran pemasok (Rp)", "Pengeluaran (Rp)", "Kas keluar (Rp)", "Arus kas bersih (Rp)"],
      render: (row) => [dashboardMonthLabel(row.month), money.format(row.paid), moneyValue(row.supplier_payments), moneyValue(row.expenses), moneyValue(row.cash_out), moneyValue(row.net_cash)] },
    { id: "stock", shortTitle: "Pergerakan stok", title: "Pergerakan stok bulanan (unit)", description: "Unit dikirim, terjual, dan diretur per bulan. Sisa stok dihitung hingga akhir bulan pilihan.",
      rows: months, series: [{ key: "sent", label: "Dikirim" }, { key: "sold", label: "Terjual" }, { key: "returned", label: "Diretur" }], unit: "unit", format: numbers.format,
      headers: ["Bulan", "Dikirim (unit)", "Terjual (unit)", "Diretur (unit)", "Sisa stok (unit)"],
      render: (row) => [dashboardMonthLabel(row.month), row.sent, row.sold, row.returned, row.remaining] },
    { id: "products", shortTitle: "Produk terlaris", title: "Produk terlaris (unit)", rows: rankings.products, format: numbers.format, headers: ["Produk", "Terjual (unit)"] },
    { id: "product-profit", shortTitle: "Laba produk", title: "Laba produk setelah kerugian stok (Rp)", description: "Pendapatan penjualan dikurangi HPP dan kerugian stok rusak/kedaluwarsa. Belum dikurangi pengeluaran usaha bersama.", rows: rankings.productProfit, format: moneyValue, headers: ["Produk", "Laba setelah kerugian stok (Rp)"] },
    { id: "pharmacies", shortTitle: "Penjualan apotek", title: "Apotek menurut penjualan (Rp)", rows: rankings.pharmacies, format: moneyValue, onSelect: openPharmacy, headers: ["Apotek", "Pendapatan penjualan (Rp)"] },
    { id: "outstanding", shortTitle: "Tagihan apotek", title: "Tagihan belum dibayar per apotek (Rp)", description: "Tagihan positif hingga akhir bulan pilihan. Kredit apotek lain tidak mengurangi tagihan ini.", rows: rankings.outstanding, format: moneyValue, onSelect: openPharmacy, headers: ["Apotek", "Tagihan belum dibayar (Rp)"] },
    { id: "expenses", shortTitle: "Pengeluaran", title: "Pengeluaran menurut kategori (Rp)", description: pharmacyId ? "Pengeluaran usaha bersama belum dialokasikan ke apotek. Pilih Semua apotek untuk melihat rincian usaha." : "Pengeluaran usaha yang tercatat pada bulan pilihan.",
      rows: rankings.expenses?.map((row) => ({ ...row, label: displayName(row.label) })) ?? null, format: moneyValue, headers: ["Kategori", "Pengeluaran (Rp)"] },
  ];
  const averageSection = {
    id: "average",
    shortTitle: "Rata-rata bulanan",
    title: "Rata-rata bulanan",
    periodKey: monthlyAverage ? String(monthlyAverage.count) : "none",
    periodLabel: monthlyAverage ? `${numbers.format(monthlyAverage.count)} bulan` : "",
    badge: monthlyAverage ? `${numbers.format(monthlyAverage.count)} bln` : "",
    content: monthlyAverage ? <>
      <p key={`${monthlyAverage.firstMonth}:${monthlyAverage.lastMonth}:${pharmacyId ? "ph" : "all"}`} className="muted chart-description text-swap">{dashboardMonthLabel(monthlyAverage.firstMonth)} – {dashboardMonthLabel(monthlyAverage.lastMonth)} · Bulan selesai{pharmacyId ? " · Apotek pilihan" : ""}</p>
      <dl className="ledger-totals dashboard-average-values">{[
        ["omzet", "Penjualan", money.format(monthlyAverage.omzet)],
        ["sold", "Terjual", `${numbers.format(monthlyAverage.sold)} unit`],
        ["profit", pharmacyId ? "Laba sebelum biaya bersama" : "Keuntungan", money.format(monthlyAverage.profit)],
        ["paid", "Setoran apotek", money.format(monthlyAverage.paid)],
        ["modal_delivered", "Stok dikirim (harga beli)", money.format(monthlyAverage.modal_delivered)],
        ["expenses", "Pengeluaran usaha", moneyValue(monthlyAverage.expenses), monthlyAverage.expenses == null],
      ].map(([id, label, value, isStatus]) => <div className="metric" key={id}><dt key={label} className="metric-head text-swap">{label}</dt><dd className={isStatus ? "is-status" : undefined}><AnimatedValue value={value} /></dd></div>)}</dl>
    </> : <p className="empty-state">Belum ada riwayat untuk bulan yang sudah selesai.</p>,
  };
  const queues = [{ label: "Stok menipis · 1–5 unit", rows: overview.lowStock }, { label: "Stok tanpa penjualan bulan ini", rows: overview.unsoldStock }];
  const queueTotal = overview.lowStock.length + overview.unsoldStock.length;
  const hasStockAttention = agedStock.units > 0 || queueTotal > 0;
  return <>
    <section className="dashboard-hero">
      <div className="dashboard-filters"><MonthFilter filters={scopedFilters} setFilters={(next) => setFilters({ ...next, month: next.month || currentMonth })} allowAll={false} /><Lookup label="Apotek" className="compact-lookup" value={pharmacyId} set={(id) => setFilters({ ...scopedFilters, pharmacyId: id })} options={data.pharmacies} placeholder="Semua apotek" /></div>
      {month === currentMonth && <span className="period-badge">Bulan berjalan</span>}
    </section>
    <p key={comparison?.comparisonNote || month} className="muted dashboard-period-note text-swap">Stok dan tagihan per akhir bulan{comparison?.comparisonNote ? ` · ${comparison.comparisonNote}` : ""}</p>
    {pharmacyId && <p className="muted dashboard-period-note dashboard-filter-note" role="note">Laba apotek sebelum biaya bersama. Biaya usaha dan pembayaran pemasok berlaku untuk seluruh usaha.</p>}
    <section className="dashboard-summary" aria-label="Ringkasan kinerja bulan pilihan">{metricGroups.map((card) => <Metric key={card.id || card.label} {...card} compact />)}</section>
    {comparison && (comparison.highlights.length > 0 || summaryText) && <section className="panel dashboard-insights" aria-labelledby="dashboard-insights-title">
      <div className="dashboard-insights-head">
        <div>
          <h3 id="dashboard-insights-title">Sorotan bulan ini</h3>
          <p key={periodKey} className="muted text-swap">{dashboardMonthLabel(month)}{selectedPharmacyLabel ? ` · ${selectedPharmacyLabel}` : ""}</p>
        </div>
        <div className="dashboard-insights-actions">
          <button type="button" className="secondary copy-feedback-btn" data-copied={copyState === "copied" ? "true" : undefined} onClick={handleCopySummary}><span key={`icon-${copyState || "idle"}`} className="icon-swap" aria-hidden="true">{copyState === "copied" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}</span><span key={`txt-${copyState || "idle"}`} className="text-swap">{copyState === "copied" ? "Tersalin" : copyState === "error" ? "Gagal menyalin" : "Salin ringkasan WA"}</span></button>
          <a className="button-link secondary wa-button" href={typeof whatsAppUrl === "function" ? whatsAppUrl("", summaryText) : "#"} target="_blank" rel="noopener noreferrer"><MessageCircle aria-hidden="true" /><span>Buka WA</span></a>
        </div>
      </div>
      {comparison.highlights.length > 0 && <ul key={periodKey} className="insights-list">
        {comparison.highlights.map((item) => <li key={item.id} className={`insight-item tone-${item.tone || "neutral"}`}>
          <span className="insight-dot" aria-hidden="true" />
          <span className="insight-text">{item.text}</span>
          {item.pharmacyId && <button type="button" className="text-link insight-jump" onClick={() => openPharmacy(item.pharmacyId)}>Lihat apotek</button>}
        </li>)}
      </ul>}
    </section>}
    <section className={`panel dashboard-stock-watch${hasStockAttention ? " has-attention" : ""}`} aria-label="Perhatian stok">
      <AgedStockBreakdown stock={agedStock} openPharmacy={openPharmacy} />
      <details className="panel attention-panel dashboard-stock-queues" aria-labelledby="attention-title">
        <summary className="dashboard-chart-summary">
          <div className="aged-stock-heading">
            <h3 id="attention-title">Tindak lanjut stok</h3>
            <small key={`${overview.lowStock.length}:${overview.unsoldStock.length}`} className="muted text-swap">Stok menipis: {numbers.format(overview.lowStock.length)} · Tanpa penjualan: {numbers.format(overview.unsoldStock.length)}</small>
          </div>
          <span className={`chart-period${queueTotal > 0 ? " stock-queue-total" : ""}`}><AnimatedValue value={`${numbers.format(queueTotal)} posisi`} /></span>
        </summary>
        <div className="attention-grid">{queues.map((queue, groupIdx) => <section className="attention-group" style={{ "--i": groupIdx }} key={queue.label}>
          <h4>{queue.label}<span><AnimatedValue value={numbers.format(queue.rows.length)} /></span></h4>
          {queue.rows.length ? <><ul>{queue.rows.slice(0, 5).map((row, rowIdx) => <li key={row.pharmacy_id + ":" + row.product_id} style={{ "--i": rowIdx }}><button type="button" onClick={() => openPharmacy(row.pharmacy_id)}><span><strong>{row.product}</strong><small>{row.pharmacy}</small></span><b>{numbers.format(row.remaining)} unit</b></button></li>)}</ul>{queue.rows.length > 5 && <p>Menampilkan 5 dari {numbers.format(queue.rows.length)} posisi stok. Buka apotek untuk melihat rinciannya.</p>}</> : <p>Tidak ada catatan yang sesuai.</p>}
        </section>)}</div>
      </details>
    </section>
    {typeof LazyDashboardCharts !== "undefined" ? (
      <ChunkErrorBoundary>
        <React.Suspense fallback={<section className="panel loading-panel" role="status"><div className="loading-panel-head"><span className="loading-dot" aria-hidden="true" /><span>Memuat grafik ringkasan…</span></div><div className="skeleton-grid" aria-hidden="true"><div className="skeleton-card"><span className="skeleton-line w-45" /><span className="skeleton-line h-lg w-80" /><span className="skeleton-line w-60" /></div><div className="skeleton-card"><span className="skeleton-line w-55" /><span className="skeleton-line h-lg w-80" /><span className="skeleton-line w-50" /></div></div></section>}>
          <LazyDashboardCharts charts={charts} average={averageSection} initialId={insight} month={month} currentMonth={currentMonth} periodKey={periodKey} Table={Table} />
        </React.Suspense>
      </ChunkErrorBoundary>
    ) : typeof DashboardChartsGrid !== "undefined" ? (
      <DashboardChartsGrid charts={charts} average={averageSection} initialId={insight} month={month} currentMonth={currentMonth} periodKey={periodKey} Table={Table} />
    ) : <DashboardAnalyticsFallback charts={charts} average={averageSection} initialId={insight} month={month} currentMonth={currentMonth} periodKey={periodKey} Table={Table} />}
  </>;
}

function DashboardAnalyticsFallback({ charts = [], month, currentMonth, periodKey, Table, average = null, initialId = "" }) {
  const trendItems = [...charts.filter((item) => item.series), ...(average ? [{ ...average, id: average.id || "average", isAverage: true }] : [])];
  const monthItems = charts.filter((item) => !item.series);
  const allItems = [...trendItems, ...monthItems];
  const mappedId = initialId === "monthlyProfit" ? "profit" : initialId === "topNetMargin" ? "product-profit" : initialId;
  const defaultId = mappedId && allItems.some((item) => item.id === mappedId) ? mappedId : (allItems[0]?.id || "");
  const [selectedId, setSelectedId] = useState(defaultId);
  const chart = allItems.find((item) => item.id === selectedId) || allItems[0] || null;
  if (!chart) return null;
  const activeGroup = monthItems.some((item) => item.id === chart.id) ? "month" : "trend";
  const shortMonthLabel = dashboardMonthLabel(month, true);
  const groups = [
    ...(trendItems.length ? [{ id: "trend", label: "Tren 6 bulan", items: trendItems }] : []),
    ...(monthItems.length ? [{ id: "month", label: `Peringkat · ${shortMonthLabel}`, items: monthItems }] : []),
  ];
  return <section className="panel dashboard-analytics" aria-label="Grafik kinerja usaha">
    <div className="analytics-nav">
      {groups.length > 1 && <div className="analytics-group-switch" data-active-group={activeGroup} role="group" aria-label="Kategori grafik">
        {groups.map((group) => <button key={group.id} type="button" className={activeGroup === group.id ? "active" : "secondary"} aria-pressed={activeGroup === group.id} onClick={() => setSelectedId(group.items[0].id)}>
          <span key={group.id === "month" ? month : "trend"} className={group.id === "month" ? "text-swap" : undefined}>{group.label}</span>
        </button>)}
      </div>}
      <div className="analytics-tablist" role="tablist" aria-label="Pilih analisis kinerja">
        {groups.map((group) => <div key={group.id} role="none" className="analytics-nav-group" data-active-group={activeGroup === group.id ? "true" : "false"}>
          <span className="analytics-nav-label" aria-hidden="true">{group.label}</span>
          <div role="none" className="analytics-nav-items">{group.items.map((item) => <button key={item.id} type="button" role="tab" id={`dashboard-${item.id}-tab`} aria-selected={item.id === chart.id} aria-controls={item.id === chart.id ? `dashboard-${item.id}-panel` : undefined} tabIndex={item.id === chart.id ? 0 : -1} className={`analytics-nav-item${item.id === chart.id ? " active" : ""}`} onClick={() => setSelectedId(item.id)}><span className="analytics-nav-title">{item.shortTitle || item.title}</span>{item.badge && <span className="analytics-nav-badge">{item.badge}</span>}</button>)}</div>
        </div>)}
      </div>
    </div>
    <div className="analytics-stage" role="tabpanel" id={`dashboard-${chart.id}-panel`} aria-labelledby={`dashboard-${chart.id}-tab`} data-chart={chart.id}>
      <div key={chart.id} className="analytics-stage-inner subtab-stage">
        <div className="analytics-stage-head">
          <h3 id={`dashboard-${chart.id}-title`}>{chart.title}</h3>
          {chart.isAverage ? (chart.periodLabel && <span key={chart.periodKey || chart.periodLabel} className="chart-period text-swap">{chart.periodLabel}</span>) : <span key={chart.series ? "6m" : month} className={chart.series ? "chart-period" : "chart-period text-swap"}>{chart.series ? "6 bulan" : shortMonthLabel}</span>}
        </div>
        {chart.isAverage ? chart.content : <>
          {chart.description && <p key={chart.description} className="muted chart-description text-swap">{chart.description}</p>}
          {chart.rows == null ? <p key="unallocated" className="empty-state text-swap">Belum dialokasikan ke apotek.</p> : chart.series
            ? <DashboardTrend title={chart.title} rows={chart.rows} series={chart.series} format={chart.format} unit={chart.unit} line={chart.line} extra={chart.extra} currentMonth={currentMonth} resetKey={periodKey} />
            : <DashboardRanking rows={chart.rows} format={chart.format} onSelect={chart.onSelect} resetKey={periodKey} />}
          {chart.rows && chart.rows.length > 0 && <details className="chart-records"><summary>{chart.details || "Rincian angka"}</summary><Table paginate={false} headers={chart.headers} rows={chart.rows} render={chart.render || ((row) => [chart.onSelect ? <button type="button" className="text-link" onClick={() => chart.onSelect(row.id)}>{row.label}</button> : row.label, chart.format(row.value)])} /></details>}
        </>}
      </div>
    </div>
  </section>;
}

function AgedStockBreakdown({ stock, openPharmacy }) {
  const [groupBy, setGroupBy] = useState("product");
  const [selectedMonth, setSelectedMonth] = useState(null);
  const [sort, setSort] = useState("highest");
  const groupTabsRef = useRef(null);
  const groupName = useId();
  const defaultMonth = stock.cutoff >= "2026-06-01" ? "2026-06" : "";
  const deliveryMonth = selectedMonth ?? defaultMonth;
  const deliveryMonths = [...new Set([defaultMonth, deliveryMonth, ...stock.deliveryMonths].filter(Boolean))].sort();
  const groupIndicator = useSlidingIndicator(groupTabsRef, groupBy, deliveryMonths.length > 0);
  const groups = useMemo(() => groupAgedStock(stock.rows, groupBy, deliveryMonth, sort), [stock.rows, groupBy, deliveryMonth, sort]);
  const units = deliveryMonth ? groups.reduce((total, group) => total + group.units, 0) : stock.units;
  const purchaseValue = deliveryMonth ? groups.reduce((total, group) => total + group.purchaseValue, 0) : Number(stock.purchaseValue || 0);
  const sellingValue = deliveryMonth ? groups.reduce((total, group) => total + group.sellingValue, 0) : Number(stock.sellingValue || 0);
  const unpricedUnits = deliveryMonth ? groups.reduce((total, group) => total + group.unpricedUnits, 0) : Number(stock.unpricedUnits || 0);
  const totalStockUnits = Number(stock.totalStockUnits || 0);
  const totalStockPurchaseValue = Number(stock.totalStockPurchaseValue || 0);
  const useValueShare = unpricedUnits === 0 && totalStockPurchaseValue > 0;
  const stockShareRatio = useValueShare
    ? Math.min(1, purchaseValue / totalStockPurchaseValue)
    : totalStockUnits > 0 ? Math.min(1, units / totalStockUnits) : null;
  const potentialMargin = unpricedUnits === 0 && sellingValue > purchaseValue ? sellingValue - purchaseValue : 0;
  const byProduct = groupBy === "product";
  return <details className="panel dashboard-aged-stock" aria-labelledby="aged-stock-title">
    <summary className="dashboard-chart-summary">
      <div className="aged-stock-heading">
        <h3 id="aged-stock-title">Stok {stock.minimumMonths} bulan ke atas</h3>
        {deliveryMonth && <small key={deliveryMonth} className="muted">Kiriman {dashboardMonthLabel(deliveryMonth)}</small>}
      </div>
      <span className={`chart-period${units > 0 ? " aged-stock-total" : ""}`} aria-live="polite">
        {units > 0 ? <>
          <span className="aged-stock-total-part"><AnimatedValue value={`${numbers.format(units)} unit`} /></span>
          <span className="aged-stock-sep" aria-hidden="true">·</span>
          <span className="aged-stock-total-part"><AnimatedValue value={money.format(purchaseValue)} /></span>
        </> : <AnimatedValue value={`${numbers.format(units)} unit`} />}
      </span>
    </summary>
    <div className="dashboard-chart-body">
      <p className="muted chart-description">Per <time dateTime={stock.asOf}>{formatDisplayDate(stock.asOf)}</time> · Perkiraan dari catatan stok</p>
      {units > 0 && <dl className="aged-stock-valuation" aria-label="Evaluasi nilai stok lama">
        <div className="aged-stock-valuation-item tone-amber">
          <dt>Modal tertahan (harga beli)</dt>
          <dd><AnimatedValue value={money.format(purchaseValue)} /></dd>
          <small key={`modal-${unpricedUnits}`} className="muted text-swap">
            {unpricedUnits > 0 ? `${numbers.format(unpricedUnits)} unit belum memiliki harga beli` : "Berdasarkan harga beli per kiriman"}
          </small>
        </div>
        <div className="aged-stock-valuation-item">
          <dt>Nilai jual (potensi omzet)</dt>
          <dd><AnimatedValue value={money.format(sellingValue)} /></dd>
          <small key={`sell-${potentialMargin}-${unpricedUnits}`} className="muted text-swap">
            {potentialMargin > 0 ? `Potensi laba ${money.format(potentialMargin)}` : "Harga jual produk saat ini"}
          </small>
        </div>
        <div className="aged-stock-valuation-item">
          <dt key={useValueShare ? "val" : "unit"} className="text-swap">{useValueShare ? "Porsi modal stok" : "Porsi dari total stok"}</dt>
          <dd><AnimatedValue value={stockShareRatio == null ? "—" : percentOne.format(stockShareRatio)} /></dd>
          <small key={`share-${units}-${totalStockUnits}`} className="muted text-swap">
            {totalStockUnits > 0 ? `${numbers.format(units)} dari ${numbers.format(totalStockUnits)} unit tersisa` : "Dari seluruh stok aktif"}
          </small>
        </div>
      </dl>}
      {deliveryMonths.length > 0 && <div className="aged-stock-toolbar">
        <div ref={groupTabsRef} className="view-tabs" data-indicator={groupIndicator ? "ready" : undefined} role="group" aria-label="Kelompokkan stok lama">
          {groupIndicator && <span className="sliding-pill pill-primary" aria-hidden="true" style={{ transform: `translate3d(${groupIndicator.x}px, ${groupIndicator.y}px, 0)`, width: `${groupIndicator.width}px`, height: `${groupIndicator.height}px` }} />}
          <button type="button" className="secondary" aria-pressed={byProduct} onClick={() => setGroupBy("product")}>Per produk</button>
          <button type="button" className="secondary" aria-pressed={!byProduct} onClick={() => setGroupBy("pharmacy")}>Per apotek</button>
        </div>
        <div className="aged-stock-filters">
          <label>Bulan pengiriman<select value={deliveryMonth} onChange={(event) => setSelectedMonth(event.target.value)}>
            <option value="">Semua bulan</option>
            {deliveryMonths.map((month) => <option key={month} value={month}>{dashboardMonthLabel(month)}</option>)}
          </select></label>
          <label>Urutkan<select value={sort} onChange={(event) => setSort(event.target.value)}>
            <option value="highest">Unit terbanyak</option>
            <option value="lowest">Unit tersedikit</option>
            <option value="value_highest">Nilai tertinggi</option>
            <option value="value_lowest">Nilai terendah</option>
            <option value="name">Nama A–Z</option>
          </select></label>
        </div>
      </div>}
      {groups.length ? <div key={`${groupBy}:${deliveryMonth}:${sort}`} className="aged-stock-groups subtab-stage">
        {groups.map((group, idx) => <details className="aged-stock-group" style={{ "--i": Math.min(idx, 7) }} name={groupName} key={`${groupBy}:${deliveryMonth}:${group.id}`}>
          <summary className="dashboard-chart-summary">
            <strong>{group.label}</strong>
            <span className="aged-stock-row-meta">
              <span className="aged-stock-row-units">{numbers.format(group.units)} unit</span>
              <span className="aged-stock-row-values">
                <strong className="aged-stock-row-modal">{money.format(group.purchaseValue)}</strong>
                {group.sellingValue > 0 && <small className="aged-stock-row-selling">Jual {money.format(group.sellingValue)}</small>}
              </span>
            </span>
          </summary>
          <Table headers={[byProduct ? "Apotek" : "Produk", "Pengiriman tertua", "Sisa stok lama (unit)", "Nilai modal (Rp)", "Nilai jual (Rp)"]} rows={group.rows} render={(row) => [
            byProduct ? <button type="button" className="text-link" onClick={() => openPharmacy(row.pharmacy_id)}>{row.pharmacy}</button> : row.product,
            <time className="aged-stock-date" dateTime={row.oldestDelivery}>{formatDisplayDate(row.oldestDelivery)}</time>, row.units,
            money.format(row.purchaseValue), money.format(row.sellingValue),
          ]} />
          {!byProduct && <button type="button" className="text-link" onClick={() => openPharmacy(group.id)}>Detail apotek</button>}
        </details>)}
      </div> : <p className="empty-state">Tidak ada stok lama.</p>}
    </div>
  </details>;
}

function Products({ data, run, confirmAction, userId, businessId }) {
  const [query, setQuery] = useState("");
  const deferredQuery = React.useDeferredValue ? React.useDeferredValue(query) : query;
  const [edit, setEdit] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const rows = useMemo(() => data.products.filter((row) => includes(row, deferredQuery)).sort(byCode), [data.products, deferredQuery]);
  const searchOptions = useMemo(() => data.products.flatMap((row) => [row.name, row.supplier_name, row.code]), [data.products]);
  function closeForm() {
    setFormOpen(false);
    setEdit(null);
  }
  function openForm(row = null) {
    setEdit(row);
    setFormOpen(true);
  }
  return (
    <CrudPage
      actionLabel="Tambah produk"
      formTitle={edit ? "Ubah produk" : "Tambah produk"}
      formOpen={formOpen}
      onAdd={() => openForm()}
      closeForm={closeForm}
      search="Cari produk atau pemasok"
      query={query}
      setQuery={setQuery}
      searchOptions={searchOptions}
      form={<ProductForm data={data} edit={edit} clear={closeForm} onSave={(item) => run(() => saveMasterRecord("product", item, businessId), "Produk tersimpan.")} />}
      table={<Table headers={["Kode", "Produk", "Pemasok", "Harga beli (Rp/unit)", "Harga jual (Rp/unit)", "Catatan", "Tindakan"]} rows={rows} render={(row) => [
        row.code, row.name, row.supplier_name, money.format(row.purchase_price), money.format(row.selling_price), row.notes,
        <RowActions name={row.name || row.code || "catatan"} onEdit={() => openForm(row)} onDelete={() => removeMaster("product", row, run, confirmAction)} />,
      ]} />}
    />
  );
}

function ProductForm({ data, edit, clear, onSave }) {
  const [form, setForm, resetForm] = useFormDraft("product", () => edit ? { ...edit, request_id: newRequestId() } : blankProduct(data), edit?.id);
  function cancel() {
    resetForm();
    clear?.();
  }
  return <FormGrid onSubmit={async () => { const result = await onSave(form); if (result?.ok) cancel(); return result; }}>
    <Field label="Nama produk" value={form.name} set={(name) => setForm({ ...form, name })} required />
    <Field label="Pemasok" value={form.supplier_name} set={(supplier_name) => setForm({ ...form, supplier_name })} />
    <Field label="Harga beli (Rp/unit)" type="number" value={form.purchase_price} set={(purchase_price) => setForm({ ...form, purchase_price })} required />
    <Field label="Harga jual (Rp/unit)" type="number" value={form.selling_price} set={(selling_price) => setForm({ ...form, selling_price })} required />
    <Field label="Catatan" value={form.notes} set={(notes) => setForm({ ...form, notes })} wide textarea />
    <Actions editing={Boolean(edit)} clear={cancel} />
  </FormGrid>;
}

function Pharmacies({ data, run, confirmAction, userId, businessId, openPharmacy, canManage = true }) {
  const [query, setQuery] = useState("");
  const deferredQuery = React.useDeferredValue ? React.useDeferredValue(query) : query;
  const [edit, setEdit] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const rows = useMemo(() => data.pharmacies.filter((row) => includes(row, deferredQuery)).sort(byCode), [data.pharmacies, deferredQuery]);
  const searchOptions = useMemo(() => data.pharmacies.flatMap((row) => [row.name, row.contact_person, row.phone_number, row.code]), [data.pharmacies]);
  const currentDate = today();
  const { balances, stock, health } = useMemo(() => {
    const stockMap = new Map();
    const stockList = stockReportRows(data, {}, false);
    stockList.forEach((row) => stockMap.set(row.pharmacy_id, (stockMap.get(row.pharmacy_id) || 0) + row.remaining));
    return {
      balances: new Map(balanceReportRows(data).map((row) => [row.pharmacy_id, row])),
      stock: stockMap,
      health: typeof pharmacyHealthScores === "function" ? pharmacyHealthScores(data, { asOf: currentDate }) : new Map(),
    };
  }, [data, currentDate]);
  function closeForm() {
    setFormOpen(false);
    setEdit(null);
  }
  function openForm(row = null) {
    setEdit(row);
    setFormOpen(true);
  }
  const headers = canManage
    ? ["Kode", "Apotek", "Status", "Sisa stok (unit)", "Sisa tagihan (Rp)", "Tindakan"]
    : ["Kode", "Apotek", "Status", "Telepon", "Sisa stok (unit)", "Sisa tagihan (Rp)"];
  return (
    <CrudPage
      actionLabel="Tambah apotek"
      formTitle={edit ? "Ubah apotek" : "Tambah apotek"}
      formOpen={canManage && formOpen}
      onAdd={canManage ? () => openForm() : undefined}
      closeForm={closeForm}
      search="Cari apotek, kontak, atau telepon"
      query={query}
      setQuery={setQuery}
      searchOptions={searchOptions}
      form={canManage ? <PharmacyForm data={data} edit={edit} clear={closeForm} onSave={(item) => run(() => saveMasterRecord("pharmacy", item, businessId), "Apotek tersimpan.")} /> : null}
      table={<><p className="muted">Saldo negatif menunjukkan kredit pelanggan. Klik nama apotek untuk melihat detail, status kesehatan &amp; kontak.</p><Table headers={headers} rows={rows} render={(row) => {
        const nameCell = <button type="button" className="text-link" onClick={() => openPharmacy?.(row.id)}>{row.name}</button>;
        const score = health.get(row.id);
        const statusCell = score ? <div className="health-cell"><span className={`health-pill tier-${score.tier}`} title={score.reasons.join(" · ")}>{score.label}</span>{score.tier !== "healthy" && score.tier !== "new" && score.reasons[0] && <small className="health-cell-reason">{score.reasons[0]}</small>}</div> : "—";
        const stockCell = stock.get(row.id) || 0;
        const balanceCell = money.format(balances.get(row.id)?.balance || 0);
        if (!canManage) return [row.code, nameCell, statusCell, row.phone_number || "—", stockCell, balanceCell];
        return [row.code, nameCell, statusCell, stockCell, balanceCell, <RowActions name={row.name} onEdit={() => openForm(row)} onDelete={() => removeMaster("pharmacy", row, run, confirmAction)} />];
      }} /></>}
    />
  );
}

function PharmacyForm({ data, edit, clear, onSave }) {
  const [form, setForm, resetForm] = useFormDraft("pharmacy", () => edit ? { ...edit, request_id: newRequestId() } : blankPharmacy(data), edit?.id);
  function cancel() {
    resetForm();
    clear?.();
  }
  return <FormGrid onSubmit={async () => { const result = await onSave(form); if (result?.ok) cancel(); return result; }}>
    <Field label="Nama apotek" value={form.name} set={(name) => setForm({ ...form, name })} required />
    <Field label="Nama kontak" value={form.contact_person} set={(contact_person) => setForm({ ...form, contact_person })} />
    <Field label="Nomor telepon" type="tel" value={form.phone_number} set={(phone_number) => setForm({ ...form, phone_number })} />
    <Field label="Alamat" value={form.address} set={(address) => setForm({ ...form, address })} wide textarea />
    <Field label="Catatan" value={form.notes} set={(notes) => setForm({ ...form, notes })} wide textarea />
    <Actions editing={Boolean(edit)} clear={cancel} />
  </FormGrid>;
}

function Inventory({ data, openPharmacy, isOwner = false, initialQueryJump = null, onConsumeJump }) {
  const currentDate = today();
  const [query, setQuery] = useState("");
  const deferredQuery = React.useDeferredValue ? React.useDeferredValue(query) : query;
  const [pharmacyId, setPharmacyId] = useState("");
  const [status, setStatus] = useState("all");
  const [sort, setSort] = useState("lowest");
  const [reorderDays, setReorderDays] = useState(30);
  const reorderPillsRef = useRef(null);
  useEffect(() => {
    if (!initialQueryJump?.key) return;
    setQuery(initialQueryJump.query || "");
    setPharmacyId("");
    setStatus("all");
    onConsumeJump?.();
  }, [initialQueryJump?.key, initialQueryJump?.query]);
  const search = lookupText(deferredQuery);
  const stockStatus = (quantity) => quantity === 0 ? "empty" : quantity <= 5 ? "low" : "available";
  const statusLabel = (quantity) => inventoryStatusOptions.find((item) => item.id === stockStatus(quantity))?.name;
  const productOptions = useMemo(() => data.products.map((row) => row.name), [data.products]);
  const allStock = useMemo(() => typeof inventoryVelocityRows === "function"
    ? inventoryVelocityRows(data, { asOf: currentDate, targetDays: reorderDays })
    : stockReportRows(data, {}, false).filter((row) => row.remaining >= 0), [data, currentDate, reorderDays]);
  const reorder = useMemo(() => isOwner && typeof supplierReorderSummary === "function" ? supplierReorderSummary(data, { asOf: currentDate, targetDays: reorderDays }) : null, [data, isOwner, currentDate, reorderDays]);
  const reorderIndicator = useSlidingIndicator(reorderPillsRef, reorderDays, Boolean(isOwner && reorder));
  const rows = useMemo(() => allStock
    .filter((row) => !search || lookupText(row.product).includes(search))
    .filter((row) => !pharmacyId || row.pharmacy_id === pharmacyId)
    .filter((row) => !status || status === "all" || stockStatus(row.remaining) === status)
    .sort((a, b) => {
      if (sort === "fastest") return (a.daysLeft ?? Infinity) - (b.daysLeft ?? Infinity) || a.remaining - b.remaining || byText(a.product, b.product);
      return (sort === "highest" ? b.remaining - a.remaining : a.remaining - b.remaining) || byText(a.product, b.product);
    }), [allStock, search, pharmacyId, status, sort]);
  const totalInventory = useMemo(() => rows.reduce((total, row) => total + row.remaining, 0), [rows]);
  return <>
    {isOwner && reorder && <details className="panel supplier-reorder-panel">
      <summary className="dashboard-chart-summary">
        <div>
          <h3>Saran belanja ke pemasok</h3>
          <small key={reorderDays} className="muted text-swap">Target kecukupan {reorderDays} hari · berdasarkan penjualan 90 hari</small>
        </div>
        <span key={`${reorderDays}:${reorder.totalUnits}:${reorder.totalEstimatedCost}`} className={`chart-period text-swap${reorder.totalUnits > 0 ? " aged-stock-total" : ""}`}>
          {reorder.totalUnits > 0 ? `${numbers.format(reorder.totalUnits)} unit · ${money.format(reorder.totalEstimatedCost)}` : "Stok tercukupi"}
        </span>
      </summary>
      <div className="supplier-reorder-body">
        <div className="reorder-target-bar" role="group" aria-label="Target kecukupan stok">
          <span className="muted">Target stok aman:</span>
          <div ref={reorderPillsRef} className="target-days-pills" data-indicator={reorderIndicator ? "ready" : undefined}>
            {reorderIndicator && <span className="sliding-pill" aria-hidden="true" style={{ transform: `translate3d(${reorderIndicator.x}px, ${reorderIndicator.y}px, 0)`, width: `${reorderIndicator.width}px`, height: `${reorderIndicator.height}px` }} />}
            {(typeof RESTOCK_TARGET_OPTIONS !== "undefined" ? RESTOCK_TARGET_OPTIONS : [30, 45, 60]).map((days) => <button key={days} type="button" className={reorderDays === days ? "active" : "secondary"} aria-pressed={reorderDays === days} onClick={() => setReorderDays(days)}>{days} hr</button>)}
          </div>
        </div>
        {reorder.suppliers.length ? <div key={reorderDays} className="supplier-reorder-groups subtab-stage">
          {reorder.suppliers.map((group) => <section className="supplier-reorder-group" key={group.supplier}>
            <div className="supplier-reorder-group-head">
              <strong>{group.supplier}</strong>
              <span>{numbers.format(group.totalUnits)} unit · <b>{money.format(group.estimatedCost)}</b></span>
            </div>
            <ul className="supplier-reorder-list">
              {group.products.map((item) => <li key={item.product_id}>
                <div className="supplier-reorder-item-head">
                  <strong>{item.product}</strong>
                  <span>+{numbers.format(item.totalSuggestedQty)} unit · {money.format(item.estimatedCost)}</span>
                </div>
                <div className="supplier-reorder-pharmacies">
                  {item.pharmacies.map((entry) => <button key={entry.pharmacy_id} type="button" className="text-link reorder-pharmacy-chip" onClick={() => openPharmacy?.(entry.pharmacy_id)}>
                    {entry.pharmacy} (+{numbers.format(entry.suggestedQty)} · sisa {numbers.format(entry.remaining)})
                  </button>)}
                </div>
              </li>)}
            </ul>
          </section>)}
        </div> : <p className="empty-state">Semua produk yang laku sudah mencukupi untuk {reorderDays} hari ke depan.</p>}
      </div>
    </details>}
    <section className="inventory-controls panel">
      <div className="filters">
        <Field label="Cari produk" type="search" value={query} set={setQuery} options={productOptions} />
        <Lookup label="Apotek" value={pharmacyId} set={setPharmacyId} options={data.pharmacies} placeholder="Semua apotek" />
        <Lookup label="Status stok" value={status} set={setStatus} options={inventoryStatusOptions} clearable={false} preserveOrder />
        <Lookup label="Urutkan" value={sort} set={setSort} options={inventorySortOptions} clearable={false} preserveOrder />
      </div>
      <div className="inventory-summary"><span><strong><AnimatedValue value={numbers.format(rows.length)} /></strong> posisi stok</span><span><strong><AnimatedValue value={numbers.format(totalInventory)} /></strong> unit</span></div>
    </section>
    <Table className="inventory-table" resetKey={`${query}|${pharmacyId}|${status}|${sort}`} animateKey={`${pharmacyId}|${status}|${sort}`} headers={["Produk", "Apotek", "Status", "Sisa stok (unit)", "Perkiraan habis"]} rows={rows} render={(row) => [
      row.product,
      openPharmacy ? <button type="button" className="text-link" onClick={() => openPharmacy(row.pharmacy_id)}>{row.pharmacy}</button> : row.pharmacy,
      <span className={`stock-status ${stockStatus(row.remaining)}`}>{statusLabel(row.remaining)}</span>,
      row.remaining,
      <div className="velocity-cell"><span className={`velocity-badge urgency-${row.urgency || "idle"}`}>{typeof formatDaysLeft === "function" ? formatDaysLeft(row.daysLeft, row.remaining) : "—"}</span>{row.monthlyRate > 0 && typeof formatMonthlyRate === "function" && <small className="velocity-rate">{formatMonthlyRate(row.monthlyRate)}</small>}</div>,
    ]} />
  </>;
}

function InventoryMovements({ data, filters, setFilters, showCreator = false }) {
  const [type, setType] = useState("");
  const rows = inventoryMovementRows(data, filters).filter((row) => !type || row.type === type);
  const headers = showCreator ? ["Tanggal", "Jenis", "Referensi", "Apotek", "Produk", "Stok masuk (unit)", "Stok keluar (unit)", "Harga beli (Rp/unit)", "Nilai mutasi (harga beli, Rp)", "Dicatat oleh"] : ["Tanggal", "Jenis", "Referensi", "Apotek", "Produk", "Stok masuk (unit)", "Stok keluar (unit)", "Harga beli (Rp/unit)", "Nilai mutasi (harga beli, Rp)"];
  return <>
    <section className="filters">
      <MonthFilter filters={filters} setFilters={setFilters} />
      <Lookup label="Apotek" value={filters.pharmacyId} set={(pharmacyId) => setFilters({ ...filters, pharmacyId })} options={data.pharmacies} placeholder="Semua apotek" />
      <Lookup label="Produk" value={filters.productId} set={(productId) => setFilters({ ...filters, productId })} options={data.products} placeholder="Semua produk" />
      <Lookup label="Jenis" value={type || "all"} set={(next) => setType(next === "all" ? "" : next)} options={movementTypeOptions} placeholder="Semua mutasi" clearable={false} preserveOrder />
    </section>
    <Table className="movements-table" resetKey={`${filters.month}|${filters.pharmacyId}|${filters.productId}|${type}`} headers={headers} rows={rows} render={(row) => {
      const cells = [formatDisplayDate(row.date), displayName(row.type), row.ref, row.pharmacy, row.product, row.qty_in || "", row.qty_out || "", money.format(row.unit_cost), money.format(row.value)];
      if (showCreator) cells.push(creatorName(data, row.owner_id));
      return cells;
    }} />
  </>;
}

function Deliveries({ data, filters, setFilters, run, confirmAction, userId, businessId, defaultPharmacyId = "", quickActionKey = 0, quickEditId = "", quickRepair = null, canCreate = true, canManage = true, onChoosePharmacy, onQuickDone, onCloseForm, pharmacyJump = null, onConsumeJump }) {
  const pageVisible = React.useContext(PageVisibility);
  const [filter, setFilter] = useState("");
  const [edit, setEdit] = useState(null);
  const [repair, setRepair] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  useEffect(() => {
    if (!pharmacyJump?.key) return;
    setFilter(pharmacyJump.pharmacyId || "");
    onConsumeJump?.();
  }, [pharmacyJump?.key, pharmacyJump?.pharmacyId]);
  const rows = data.deliveryBatches
    .filter((row) => !filters.month || row.date?.startsWith(filters.month))
    .filter((row) => !filter || row.pharmacy_id === filter)
    .sort((a, b) => byText(b.date, a.date) || byText(b.created_at, a.created_at) || byCode(b, a));
  const headers = canManage ? ["Kode", "Tanggal", "Apotek", "Produk dikirim", "Dicatat oleh", "Catatan", "Tindakan"] : ["Kode", "Tanggal", "Apotek", "Produk dikirim", "Catatan"];
  function closeForm() {
    setFormOpen(false);
    setEdit(null);
    setRepair(null);
    onCloseForm?.();
  }
  function openForm(row = null, queued = null, fromQuick = false) {
    if (!fromQuick) onCloseForm?.();
    setEdit(row);
    setRepair(queued);
    setFormOpen(true);
  }
  useEffect(() => {
    if (edit && !canManage) { setEdit(null); setFormOpen(false); if (formOpen && pageVisible) returnToStart(); }
  }, [edit, canManage, formOpen, pageVisible]);
  useEffect(() => {
    if (!quickActionKey) return;
    if (quickEditId) { const record = canManage && data.deliveryBatches.find((row) => row.id === quickEditId); if (record) openForm(record, null, true); }
    else openForm(null, quickRepair, true);
  }, [quickActionKey]);
  return (
    <CrudPage
      actionLabel="Tambah pengiriman"
      formTitle={repair ? "Perbaiki pengiriman" : edit ? "Ubah pengiriman" : "Tambah pengiriman"}
      formOpen={formOpen && (!edit || canManage)}
      onAdd={canCreate ? () => openForm() : undefined}
      closeForm={closeForm}
      form={canCreate ? <DeliveryForm data={data} edit={edit} repair={repair} defaultPharmacyId={defaultPharmacyId} onChoosePharmacy={onChoosePharmacy} clear={closeForm} onSave={async (item) => {
        const result = await run(() => saveDelivery(item, businessId, Boolean(repair)), "Pengiriman tersimpan.", { pharmacyId: item.pharmacy_id, receiptKind: "delivery", requestId: item.request_id });
        if (result?.ok) onQuickDone?.();
        return result;
      }} /> : null}
      filter={<><MonthFilter filters={filters} setFilters={setFilters} /><Lookup label="Apotek" value={filter} set={setFilter} options={data.pharmacies} placeholder="Semua apotek" /></>}
      table={<Table className="delivery-table" resetKey={`${filters.month}|${filter}`} headers={headers} rows={rows} render={(row) => {
        const items = deliveryItemsForBatch(data, row.id);
        const itemList = <ItemList items={items.map((item) => `${productName(data, item.product_id)} · ${numbers.format(item.quantity_sent)} unit`)} />;
        const cells = [
          row.code,
          formatDisplayDate(row.date),
          pharmacyName(data, row.pharmacy_id),
          items.length > 1 ? <details className="record-details delivery-products"><summary>{numbers.format(items.length)} produk · {numbers.format(items.reduce((total, item) => total + item.quantity_sent, 0))} unit</summary>{itemList}</details> : itemList,
        ];
        if (canManage) cells.push(creatorName(data, row.owner_id));
        cells.push(row.notes);
        if (canManage) cells.push(<RowActions name={row.code || "pengiriman"} deleteLabel="Batalkan" onEdit={() => openForm(row)} onDelete={() => voidRecord("delivery", row, run, confirmAction)} />);
        return cells;
      }} />}
    />
  );
}

function DeliveryForm({ data, edit, repair, defaultPharmacyId = "", clear, onSave, onChoosePharmacy }) {
  const [form, setForm, resetForm, restoredDraft, choosePharmacy] = useTransactionDraft("delivery", () => edit ? deliveryForEdit(data, edit) : blankDelivery(data, defaultPharmacyId), { editId: edit?.id, defaultPharmacyId, onChoosePharmacy, repair });
  const [restockDays, setRestockDays] = useState(30);
  const [restockApplied, setRestockApplied] = useState(null);
  const restockPillsRef = useRef(null);
  useEffect(() => { setRestockApplied(null); }, [form.pharmacy_id, edit?.id, repair?.form?.request_id]);
  const template = !edit && !repair && lastDeliveryTemplate(data, form.pharmacy_id);
  const restockPlan = useMemo(() => !edit && !repair && form.pharmacy_id && typeof pharmacyVelocityAndRestock === "function"
    ? pharmacyVelocityAndRestock(data, form.pharmacy_id, { asOf: form.date || today(), targetDays: restockDays })
    : null, [data, edit, repair, form.pharmacy_id, form.date, restockDays]);
  const restockIndicator = useSlidingIndicator(restockPillsRef, restockDays, Boolean(restockPlan));
  const stock = useMemo(() => form.pharmacy_id && form.date ? pharmacyStock(data, form.pharmacy_id, form.date) : null, [data, form.pharmacy_id, form.date]);
  const totalUnits = form.items.reduce((sum, line) => sum + (Number(line.quantity_sent) || 0), 0);
  function hasUnsavedDraft() {
    return form.items.length !== 1 || form.items[0].product_id || Number(form.items[0].quantity_sent) !== 1 || form.notes || form.date !== today();
  }
  function repeatDelivery() {
    if (hasUnsavedDraft() && !confirm("Ganti isian dengan pengiriman terakhir? Isian saat ini akan diganti dan tanggal memakai hari ini.")) return;
    setRestockApplied(null);
    setForm({ ...blankDelivery(data, form.pharmacy_id), items: template.items });
  }
  function applySmartRestock() {
    if (!restockPlan?.suggestedItems?.length) return;
    if (hasUnsavedDraft() && !confirm(`Ganti isian dengan saran restok ${restockDays} hari (${restockPlan.suggestedItems.length} produk)? Isian saat ini akan diganti.`)) return;
    setForm({
      ...form,
      items: restockPlan.suggestedItems.map((item) => ({ product_id: item.product_id, quantity_sent: item.quantity_sent })),
    });
    setRestockApplied({ days: restockDays, items: restockPlan.suggestedItems });
  }
  function cancel() {
    setRestockApplied(null);
    resetForm();
    clear?.();
  }
  return <FormGrid onSubmit={async () => { const result = await onSave(form); if (result?.ok) cancel(); return result; }}>
    {restoredDraft && <div className="wide form-note" role="status"><span>Draf dipulihkan.</span><button type="button" className="secondary" onClick={() => { setRestockApplied(null); resetForm(); }}>Mulai baru</button></div>}
    <Lookup className="wide" label="Apotek" value={form.pharmacy_id} set={choosePharmacy} options={data.pharmacies} placeholder="Cari apotek" wrapSelected required />
    {(template || restockPlan) && <div className="wide delivery-presets">
      {template && <button type="button" className="secondary" title={`Produk dari ${template.code || "pengiriman"} · ${template.date}`} onClick={repeatDelivery}><Copy aria-hidden="true" />Ulangi pengiriman terakhir</button>}
      {restockPlan && <div className="restock-preset-group">
        <button type="button" className="secondary restock-suggest-btn" disabled={!restockPlan.suggestedItems.length} title={restockPlan.suggestedItems.length ? `Isi otomatis berdasarkan penjualan 90 hari untuk stok ${restockDays} hari` : "Belum ada produk yang perlu direstok untuk target ini"} onClick={applySmartRestock}>
          <Sparkles aria-hidden="true" />
          <span key={restockPlan.suggestedItems.length ? `${restockDays}:${restockPlan.suggestedItems.length}` : "none"} className="text-swap">{restockPlan.suggestedItems.length ? `Saran restok (${restockPlan.suggestedItems.length} produk)` : "Saran restok"}</span>
        </button>
        <div ref={restockPillsRef} className="target-days-pills" data-indicator={restockIndicator ? "ready" : undefined} role="group" aria-label="Target hari restok">
          {restockIndicator && <span className="sliding-pill" aria-hidden="true" style={{ transform: `translate3d(${restockIndicator.x}px, ${restockIndicator.y}px, 0)`, width: `${restockIndicator.width}px`, height: `${restockIndicator.height}px` }} />}
          {(typeof RESTOCK_TARGET_OPTIONS !== "undefined" ? RESTOCK_TARGET_OPTIONS : [30, 45, 60]).map((days) => <button key={days} type="button" className={restockDays === days ? "active" : "secondary"} aria-pressed={restockDays === days} onClick={() => setRestockDays(days)}>{days} hr</button>)}
        </div>
      </div>}
      {restockPlan && restockPlan.hasSalesHistory && !restockPlan.suggestedItems.length && <small className="muted restock-status-note">Stok apotek ini sudah mencukupi target {restockDays} hari.</small>}
      {restockPlan && !restockPlan.hasSalesHistory && <small className="muted restock-status-note">Belum ada riwayat penjualan 90 hari untuk saran restok otomatis.</small>}
    </div>}
    {!edit && !repair && restockApplied && <div className="wide restock-applied-note" role="status">
      <div>
        <strong>Saran restok target {restockApplied.days} hari diterapkan</strong>
        <small>{restockApplied.items.slice(0, 4).map((item) => `${item.product} (${typeof formatMonthlyRate === "function" ? formatMonthlyRate(item.monthlyRate) : `${Math.round(item.monthlyRate || 0)}/bln`}, sisa ${numbers.format(item.remaining)} → +${numbers.format(item.quantity_sent)})`).join(" · ")}{restockApplied.items.length > 4 ? ` · +${restockApplied.items.length - 4} lainnya` : ""}</small>
      </div>
      <button type="button" className="secondary" onClick={() => setRestockApplied(null)}>Tutup</button>
    </div>}
    <Lines label="Produk" rows={form.items} products={data.products} qtyKey="quantity_sent" stock={stock} showLots set={(items) => setForm({ ...form, items })} />
    <details className="wide transaction-extra" open={Boolean(edit || repair || restoredDraft)} onInvalidCapture={(event) => { event.currentTarget.open = true; }}><summary>Tanggal & catatan <span>{formatDisplayDate(form.date)}</span></summary><div>
      <Field label="Tanggal" type="date" value={form.date} set={(date) => setForm({ ...form, date })} required />
      <Field label="Catatan" value={form.notes} set={(notes) => setForm({ ...form, notes })} wide textarea />
    </div></details>
    <div className="wide delivery-summary"><output aria-live="polite">Jumlah dikirim <strong><AnimatedValue value={`${numbers.format(totalUnits)} unit`} /></strong></output><Actions editing={Boolean(edit)} clear={cancel} back={clear} actionLabel={edit ? "Perbarui pengiriman" : "Simpan pengiriman"} /></div>
  </FormGrid>;
}

function Sales({ data, filters, setFilters, run, confirmAction, userId, businessId, defaultPharmacyId = "", quickActionKey = 0, quickEditId = "", quickRepair = null, canDelete = true, pendingEntries = [], onChoosePharmacy, onQuickDone, onCloseForm, pharmacyJump = null, onConsumeJump }) {
  const pageVisible = React.useContext(PageVisibility);
  const [filter, setFilter] = useState("");
  const [edit, setEdit] = useState(null);
  const [repair, setRepair] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  useEffect(() => {
    if (!pharmacyJump?.key) return;
    setFilter(pharmacyJump.pharmacyId || "");
    onConsumeJump?.();
  }, [pharmacyJump?.key, pharmacyJump?.pharmacyId]);
  const saleRows = useMemo(() => {
    const reportCodes = new Map(data.salesReports.map((row) => [row.id, row.code || ""]));
    const productNames = new Map(data.products.map((row) => [row.id, row.name || ""]));
    return sales(data)
      .filter((row) => !filters.month || row.date?.startsWith(filters.month))
      .filter((row) => !filter || row.pharmacy_id === filter)
      .sort((a, b) => byText(b.date, a.date) || byText(b.created_at, a.created_at) || byText(reportCodes.get(b.report_id) || "", reportCodes.get(a.report_id) || "") || byText(productNames.get(a.product_id) || "", productNames.get(b.product_id) || ""));
  }, [data, filters.month, filter]);
  const headers = ["Apotek", "Produk", "Terjual (unit)", "Nilai penjualan (Rp)", "Rincian"];
  function closeForm() {
    setFormOpen(false);
    setEdit(null);
    setRepair(null);
    onCloseForm?.();
  }
  function openForm(row = null, queued = null, fromQuick = false) {
    if (!fromQuick) onCloseForm?.();
    setEdit(row);
    setRepair(queued);
    setFormOpen(true);
  }
  useEffect(() => {
    if (edit && !canDelete) { setEdit(null); setFormOpen(false); if (formOpen && pageVisible) returnToStart(); }
  }, [edit, canDelete, formOpen, pageVisible]);
  useEffect(() => {
    if (!quickActionKey) return;
    if (quickEditId) { const record = canDelete && data.salesReports.find((row) => row.id === quickEditId); if (record) openForm({ ...record, report_id: record.id }, null, true); }
    else openForm(null, quickRepair, true);
  }, [quickActionKey]);
  return (
    <CrudPage
      actionLabel="Tambah penjualan"
      formTitle={repair ? "Perbaiki penjualan" : edit ? "Ubah penjualan" : "Tambah penjualan"}
      formOpen={formOpen && (!edit || canDelete)}
      onAdd={() => openForm()}
      closeForm={closeForm}
      form={<SaleForm data={data} edit={edit} repair={repair} defaultPharmacyId={defaultPharmacyId} onChoosePharmacy={onChoosePharmacy} clear={closeForm} formOpen={formOpen} pendingEntries={pendingEntries} onSave={async (item) => {
        const result = await run(() => saveSale(item, businessId, Boolean(repair)), "Laporan penjualan tersimpan.", { pharmacyId: item.pharmacy_id, receiptKind: "sale", requestId: item.request_id });
        if (result?.ok) onQuickDone?.();
        return result;
      }} />}
      filter={<><MonthFilter filters={filters} setFilters={setFilters} /><Lookup label="Apotek" value={filter} set={setFilter} options={data.pharmacies} placeholder="Semua apotek" /></>}
      table={<Table className="sales-table" resetKey={`${filters.month}|${filter}`} headers={headers} rows={saleRows} render={(row) => {
        const cells = [
          pharmacyName(data, row.pharmacy_id),
          productName(data, row.product_id),
          row.quantity_sold,
          money.format(saleOmzet(data, row)),
          <details className="record-details"><summary>{formatDisplayDate(row.date)} · Rincian</summary><dl><div><dt>Kode</dt><dd>{saleCode(data, row)}</dd></div>{canDelete && <div><dt>Dicatat oleh</dt><dd>{creatorName(data, row.owner_id)}</dd></div>}{canDelete && <div><dt>Laba penjualan</dt><dd>{money.format(saleProfit(data, row))}</dd></div>}<div><dt>Catatan</dt><dd>{row.notes || "—"}</dd></div></dl>{canDelete && <RowActions name={saleCode(data, row) || "penjualan"} deleteLabel="Batalkan" onEdit={() => openForm(row)} onDelete={() => voidRecord("sale", { ...row, id: row.report_id }, run, confirmAction)} />}</details>,
        ];
        return cells;
      }} />}
    />
  );
}

function SaleForm({ data, edit, repair, defaultPharmacyId = "", clear, onSave, pendingEntries = [], onChoosePharmacy, formOpen = true }) {
  const [form, setForm, resetForm, restoredDraft, choosePharmacy] = useTransactionDraft("sale", () => edit ? saleForEdit(data, edit) : blankSale(data, defaultPharmacyId), { editId: edit?.report_id, defaultPharmacyId, onChoosePharmacy, repair });
  const shelfCounts = form._shelfCounts && typeof form._shelfCounts === "object" ? form._shelfCounts : {};
  const hasLegacySoldDraft = !form._countMode && Object.keys(shelfCounts).length === 0 && (form.items || []).some((line) => line.product_id && Number(line.quantity_sold) > 0);
  const countMode = edit || repair ? "sold" : form._countMode === "sold" || hasLegacySoldDraft ? "sold" : "shelf";
  const stock = useMemo(() => form.pharmacy_id && form.date ? pharmacyStock(data, form.pharmacy_id, form.date) : null, [data, form.pharmacy_id, form.date]);
  const sellable = useMemo(() => {
    if (!stock) return null;
    const units = new Map(stock);
    const add = (product, quantity) => units.set(product, (units.get(product) || 0) + quantity);
    if (edit && edit.pharmacy_id === form.pharmacy_id && edit.date <= form.date) {
      for (const item of data.salesItems) if (item.report_id === edit.report_id) add(item.product_id, Number(item.quantity_sold));
    }
    for (const entry of pendingEntries) {
      const document = entry.args.p_document;
      if (entry.status === "failed" || entry.id === form.request_id || document.pharmacy_id !== form.pharmacy_id || document.date > form.date) continue;
      if (entry.name === "save_sale") {
        for (const item of document.items) add(item.product_id, -Number(item.quantity));
      } else if (entry.name === "save_inventory_return") {
        add(document.product_id, -Number(document.quantity));
      }
    }
    return units;
  }, [stock, data.salesItems, edit, pendingEntries, form.pharmacy_id, form.date, form.request_id]);
  const hasSellableStock = useMemo(() => Boolean(sellable) && [...sellable.values()].some((qty) => qty > 0), [sellable]);
  const products = useMemo(() => sellable ? data.products.filter((product) => sellable.get(product.id) > 0 || form.items.some((line) => line.product_id === product.id)) : data.products, [sellable, data.products, form.items]);
  const shelfMode = !edit && !repair && hasSellableStock && countMode === "shelf";
  function startFresh() {
    resetForm();
  }
  function cancel() {
    startFresh();
    clear?.();
  }
  function stockLimit(line, index) {
    if (!sellable) return undefined;
    if (shelfMode) return Math.max(0, sellable.get(line.product_id) || 0);
    const elsewhere = form.items.reduce((sum, item, i) => sum + (i !== index && item.product_id === line.product_id ? Number(item.quantity_sold || 0) : 0), 0);
    return Math.max(0, (sellable.get(line.product_id) || 0) - elsewhere);
  }
  const effectiveItems = useMemo(() => {
    if (!shelfMode) return form.items;
    return form.items.map((line, index) => {
      if (!line.product_id) return { ...line, quantity_sold: 0 };
      const limit = Math.max(0, sellable?.get(line.product_id) || 0);
      const calc = shelfCountSold(limit, shelfCounts[index]);
      return { ...line, quantity_sold: calc.valid ? calc.sold : 0 };
    });
  }, [shelfMode, form.items, sellable, shelfCounts]);
  function switchMode(nextMode) {
    if (nextMode === "sold" && shelfMode) {
      const soldRows = effectiveItems.filter((line) => line.product_id && Number(line.quantity_sold) > 0);
      const nextItems = soldRows.length
        ? soldRows
        : effectiveItems.map((line) => ({ ...line, quantity_sold: Number(line.quantity_sold) > 0 ? line.quantity_sold : "" }));
      setForm({ ...form, _countMode: "sold", _shelfCounts: {}, items: nextItems });
      return;
    }
    if (nextMode === "shelf" && sellable) {
      const nextShelf = {};
      form.items.forEach((line, index) => {
        if (!line.product_id) return;
        const limit = Math.max(0, sellable.get(line.product_id) || 0);
        const sold = Number(line.quantity_sold || 0);
        if (sold > 0 && sold <= limit) nextShelf[index] = String(limit - sold);
      });
      setForm({ ...form, _countMode: "shelf", _shelfCounts: nextShelf });
      return;
    }
    setForm({ ...form, _countMode: nextMode });
  }
  function updateShelfCount(index, rawValue, limit) {
    const nextShelf = { ...shelfCounts, [index]: rawValue };
    const calc = shelfCountSold(limit, rawValue);
    const nextSold = calc.valid ? calc.sold : 0;
    setForm({ ...form, _countMode: "shelf", _shelfCounts: nextShelf, items: form.items.map((row, i) => i === index ? { ...row, quantity_sold: nextSold } : row) });
  }
  function updateLines(nextItems) {
    if (shelfMode) {
      const nextShelf = {};
      const cleaned = nextItems.map((row, idx) => {
        const prev = form.items[idx];
        const unchanged = prev && prev.product_id === row.product_id;
        if (unchanged && idx in shelfCounts) nextShelf[idx] = shelfCounts[idx];
        return unchanged ? row : { ...row, quantity_sold: 0 };
      });
      setForm({ ...form, _countMode: "shelf", _shelfCounts: nextShelf, items: cleaned });
      return;
    }
    const enteredProduct = nextItems.some((line) => line.product_id);
    setForm({ ...form, ...(!edit && !repair && !form._countMode && enteredProduct ? { _countMode: "sold" } : {}), items: nextItems });
  }
  function removeLine(removeIndex) {
    let nextShelf = shelfCounts;
    if (shelfMode) {
      nextShelf = {};
      Object.entries(shelfCounts).forEach(([key, val]) => {
        const idx = Number(key);
        if (idx < removeIndex) nextShelf[idx] = val;
        else if (idx > removeIndex) nextShelf[idx - 1] = val;
      });
    }
    setForm({ ...form, ...(shelfMode ? { _shelfCounts: nextShelf } : {}), items: form.items.filter((_row, i) => i !== removeIndex) });
  }
  const total = mergeLines(effectiveItems, "quantity_sold").reduce((sum, line) => sum + saleOmzet(data, line), 0);
  const modeSwitchRef = useRef(null);
  const modeIndicator = useSlidingIndicator(modeSwitchRef, countMode, Boolean(!edit && !repair && hasSellableStock));
  return <FormGrid onSubmit={async () => {
    const { _countMode, _shelfCounts, ...cleanForm } = form;
    if (shelfMode) {
      const seenProducts = new Set();
      for (const line of form.items) {
        if (!line.product_id) continue;
        if (seenProducts.has(line.product_id)) return { ok: false, error: new Error("Satu produk cukup dicatat satu baris pada mode hitung sisa di rak.") };
        seenProducts.add(line.product_id);
      }
      const hasOverflow = form.items.some((line, index) => {
        const limit = stockLimit(line, index);
        return line.product_id && shelfCountSold(limit, shelfCounts[index]).overflow;
      });
      if (hasOverflow) return { ok: false, error: new Error("Sisa di rak tidak boleh melebihi stok tercatat. Gunakan Periksa stok untuk selisih fisik.") };
      const soldLines = effectiveItems.filter((line) => line.product_id && Number(line.quantity_sold) > 0);
      if (!soldLines.length) return { ok: false, error: new Error("Belum ada unit terjual. Isi sisa di rak yang lebih kecil dari stok tercatat.") };
      const result = await onSave({ ...cleanForm, items: soldLines });
      if (result?.ok) cancel();
      return result;
    }
    const result = await onSave(cleanForm);
    if (result?.ok) cancel();
    return result;
  }}>
    {restoredDraft && <div className="wide form-note" role="status"><span>Draf dipulihkan.</span><button type="button" className="secondary" onClick={startFresh}>Mulai baru</button></div>}
    <Lookup className="wide" label="Apotek" value={form.pharmacy_id} set={choosePharmacy} options={data.pharmacies} placeholder="Cari apotek" wrapSelected required />
    {!edit && !repair && hasSellableStock && <div ref={modeSwitchRef} className="wide sale-mode-switch" data-indicator={modeIndicator ? "ready" : undefined} role="group" aria-label="Cara menghitung penjualan">
      {modeIndicator && <span className="sliding-pill" aria-hidden="true" style={{ transform: `translate3d(${modeIndicator.x}px, ${modeIndicator.y}px, 0)`, width: `${modeIndicator.width}px`, height: `${modeIndicator.height}px` }} />}
      <button type="button" className={countMode === "shelf" ? "active" : "secondary"} aria-pressed={countMode === "shelf"} onClick={() => switchMode("shelf")}>Hitung dari sisa di rak</button>
      <button type="button" className={countMode === "sold" ? "active" : "secondary"} aria-pressed={countMode === "sold"} onClick={() => switchMode("sold")}>Jumlah terjual</button>
    </div>}
    {shelfMode && <p key="shelf-hint" className="wide form-hint sale-mode-hint text-swap">Masukkan jumlah fisik yang masih ada di rak apotek — unit terjual dan nilai penjualan dihitung otomatis.</p>}
    <Lines label="Produk" rows={form.items} products={products} qtyKey="quantity_sold" stock={stock} stockLimit={stockLimit} shelfMode={shelfMode} shelfCounts={shelfCounts} onShelfChange={updateShelfCount} onRemove={removeLine} set={updateLines} />
    <details className="wide transaction-extra" open={Boolean(edit || repair || restoredDraft)} onInvalidCapture={(event) => { event.currentTarget.open = true; }}><summary>Tanggal & catatan <span>{formatDisplayDate(form.date)}</span></summary><div>
      <Field label="Tanggal" type="date" value={form.date} set={(date) => setForm({ ...form, date })} required />
      <Field label="Catatan" value={form.notes} set={(notes) => setForm({ ...form, notes })} wide textarea />
    </div></details>
    <div className="wide sale-summary"><output aria-live="polite">Pendapatan penjualan (Rp) <strong><AnimatedValue value={money.format(total)} /></strong></output><Actions editing={Boolean(edit)} clear={cancel} back={clear} actionLabel={edit ? "Perbarui penjualan" : "Simpan penjualan"} /></div>
  </FormGrid>;
}

function InventoryReturns({ data, filters, setFilters, run, confirmAction, userId, businessId, defaultPharmacyId = "", quickActionKey = 0, quickRepair = null, canDelete = true, pendingEntries = [], onChoosePharmacy, onQuickDone, onCloseForm, pharmacyJump = null, onConsumeJump }) {
  const [filter, setFilter] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [repair, setRepair] = useState(null);
  useEffect(() => {
    if (!pharmacyJump?.key) return;
    setFilter(pharmacyJump.pharmacyId || "");
    onConsumeJump?.();
  }, [pharmacyJump?.key, pharmacyJump?.pharmacyId]);
  const rows = data.inventoryReturns
    .filter((row) => !filters.month || row.date?.startsWith(filters.month))
    .filter((row) => !filter || row.pharmacy_id === filter)
    .sort((a, b) => byText(b.date, a.date) || byCode(a, b));
  const headers = canDelete ? ["Kode", "Tanggal", "Apotek", "Produk", "Jumlah (unit)", "Alasan", "Dicatat oleh", "Catatan", "Tindakan"] : ["Kode", "Tanggal", "Apotek", "Produk", "Jumlah (unit)", "Alasan", "Catatan"];
  function closeForm() {
    setFormOpen(false);
    setRepair(null);
    onCloseForm?.();
  }
  function openForm(queued = null, fromQuick = false) {
    if (!fromQuick) onCloseForm?.();
    setRepair(queued);
    setFormOpen(true);
  }
  useEffect(() => {
    if (quickActionKey) openForm(quickRepair, true);
  }, [quickActionKey]);
  return <CrudPage
    actionLabel="Tambah retur"
    formTitle={repair ? "Perbaiki retur stok" : "Catat retur stok"}
    formOpen={formOpen}
    onAdd={() => openForm()}
    closeForm={closeForm}
    form={<InventoryReturnForm data={data} repair={repair} defaultPharmacyId={defaultPharmacyId} onChoosePharmacy={onChoosePharmacy} clear={closeForm} pendingEntries={pendingEntries} onSave={async (item) => {
      const result = await run(() => saveInventoryReturn(item, businessId, Boolean(repair)), "Retur stok tercatat.", { pharmacyId: item.pharmacy_id });
      if (result.ok) onQuickDone?.();
      return result;
    }} />}
    filter={<><MonthFilter filters={filters} setFilters={setFilters} /><Lookup label="Apotek" value={filter} set={setFilter} options={data.pharmacies} placeholder="Semua apotek" /></>}
    table={<Table resetKey={`${filters.month}|${filter}`} headers={headers} rows={rows} render={(row) => {
      const cells = [row.code, formatDisplayDate(row.date), pharmacyName(data, row.pharmacy_id), productName(data, row.product_id), row.quantity_returned, displayName(row.reason)];
      if (canDelete) cells.push(creatorName(data, row.owner_id));
      cells.push(row.notes);
      if (canDelete) cells.push(<DeleteButton label={`Batalkan retur ${row.code}`} onClick={() => voidRecord("return", row, run, confirmAction)} />);
      return cells;
    }} />}
  />;
}

function InventoryReturnForm({ data, repair, defaultPharmacyId = "", clear, pendingEntries = [], onChoosePharmacy, onSave }) {
  const [form, setForm, resetForm, restoredDraft, choosePharmacy] = useTransactionDraft("return", () => blankInventoryReturn(data, defaultPharmacyId), { defaultPharmacyId, onChoosePharmacy, repair });
  const stock = useMemo(() => {
    if (!form.pharmacy_id || !form.date) return null;
    const units = new Map(pharmacyStock(data, form.pharmacy_id, form.date));
    const pending = pendingPharmacyDelta(data, pendingEntries, form.pharmacy_id, form.date, form.request_id);
    for (const [productId, outgoing] of pending.outgoingStockDelta.entries()) {
      units.set(productId, (units.get(productId) || 0) - outgoing);
    }
    return units;
  }, [data, pendingEntries, form.pharmacy_id, form.date, form.request_id]);
  const products = stock ? data.products.filter((product) => stock.get(product.id) > 0 || product.id === form.product_id) : [];
  const available = stock && form.product_id ? Math.max(0, stock.get(form.product_id) || 0) : undefined;
  const stockText = stock ? (product) => `Sisa stok ${numbers.format(Math.max(0, stock.get(product.id) || 0))} unit` : undefined;
  function cancel() {
    resetForm();
    clear?.();
  }
  return <FormGrid onSubmit={async () => { const result = await onSave(form); if (result?.ok) cancel(); return result; }}>
    {restoredDraft && <div className="wide form-note" role="status"><span>Draf dipulihkan.</span><button type="button" className="secondary" onClick={resetForm}>Mulai baru</button></div>}
    <Lookup className="wide" label="Apotek" value={form.pharmacy_id} set={(pharmacy_id) => choosePharmacy(pharmacy_id, { product_id: "" })} options={data.pharmacies} placeholder="Cari apotek" wrapSelected required />
    <Lookup label="Produk" value={form.product_id} set={(product_id) => setForm({ ...form, product_id })} options={products} optionDetail={stockText} placeholder={form.pharmacy_id ? "Pilih produk yang tersedia" : "Pilih apotek terlebih dahulu"} required />
    <Lookup label="Alasan" value={form.reason} set={(reason) => setForm({ ...form, reason })} options={inventoryReturnReasonOptions} placeholder="Pilih alasan" required />
    <Field className="wide" label="Jumlah (unit)" hint={available != null ? `Sisa stok ${numbers.format(available)} unit` : undefined} type="number" value={form.quantity_returned} set={(quantity_returned) => setForm({ ...form, quantity_returned })} min="1" max={available} stepper wide required />
    <details className="wide transaction-extra" open={Boolean(repair || restoredDraft)} onInvalidCapture={(event) => { event.currentTarget.open = true; }}><summary>Tanggal & catatan <span>{formatDisplayDate(form.date)}</span></summary><div>
      <Field label="Tanggal" type="date" value={form.date} set={(date) => setForm({ ...form, date })} required />
      <Field label="Catatan" value={form.notes} set={(notes) => setForm({ ...form, notes })} wide textarea />
    </div></details>
    <Actions clear={cancel} back={clear} actionLabel="Simpan retur" />
  </FormGrid>;
}

function Payments({ data, filters, setFilters, run, confirmAction, userId, businessId, defaultPharmacyId = "", quickActionKey = 0, quickEditId = "", quickRepair = null, canDelete = true, onChoosePharmacy, onQuickDone, onCloseForm, pendingEntries = [], pharmacyJump = null, onConsumeJump }) {
  const pageVisible = React.useContext(PageVisibility);
  const [edit, setEdit] = useState(null);
  const [repair, setRepair] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [pharmacyFilter, setPharmacyFilter] = useState("");
  useEffect(() => {
    if (!pharmacyJump?.key) return;
    setPharmacyFilter(pharmacyJump.pharmacyId || "");
    onConsumeJump?.();
  }, [pharmacyJump?.key, pharmacyJump?.pharmacyId]);
  const rows = data.payments
    .filter((row) => !filters.month || row.date?.startsWith(filters.month))
    .filter((row) => !pharmacyFilter || row.pharmacy_id === pharmacyFilter)
    .sort((a, b) => byText(b.date, a.date) || byText(b.created_at, a.created_at) || byCode(b, a));
  const headers = ["Apotek", "Pembayaran diterima (Rp)", "Rincian"];
  function closeForm() {
    setFormOpen(false);
    setEdit(null);
    setRepair(null);
    onCloseForm?.();
  }
  function openForm(row = null, queued = null, fromQuick = false) {
    if (!fromQuick) onCloseForm?.();
    setEdit(row);
    setRepair(queued);
    setFormOpen(true);
  }
  useEffect(() => {
    if (edit && !canDelete) { setEdit(null); setFormOpen(false); if (formOpen && pageVisible) returnToStart(); }
  }, [edit, canDelete, formOpen, pageVisible]);
  useEffect(() => {
    if (!quickActionKey) return;
    if (quickEditId) { const record = canDelete && data.payments.find((row) => row.id === quickEditId); if (record) openForm(record, null, true); }
    else openForm(null, quickRepair, true);
  }, [quickActionKey]);
  return <CrudPage actionLabel="Tambah pembayaran" formTitle={repair ? "Perbaiki pembayaran" : edit ? "Ubah pembayaran" : "Tambah pembayaran"} formOpen={formOpen && (!edit || canDelete)} onAdd={() => openForm()} closeForm={closeForm} form={<PaymentForm data={data} edit={edit} repair={repair} defaultPharmacyId={defaultPharmacyId} onChoosePharmacy={onChoosePharmacy} pendingEntries={pendingEntries} clear={closeForm} onSave={async (item) => {
    const result = await run(() => saveMoneyRecord("payment", item, businessId, Boolean(repair)), "Pembayaran tersimpan.", { pharmacyId: item.pharmacy_id, receiptKind: "payment", requestId: item.request_id });
    if (result?.ok) onQuickDone?.();
    return result;
  }} />} filter={<><MonthFilter filters={filters} setFilters={setFilters} /><Lookup label="Apotek" value={pharmacyFilter} set={setPharmacyFilter} options={data.pharmacies} placeholder="Semua apotek" /></>} table={<Table className="payments-table" resetKey={`${filters.month}|${pharmacyFilter}`} headers={headers} rows={rows} render={(row) => {
    const cells = [pharmacyName(data, row.pharmacy_id), money.format(row.amount_paid), <details className="record-details"><summary>{formatDisplayDate(row.date)} · Rincian</summary><dl><div><dt>Kode</dt><dd>{row.code}</dd></div>{canDelete && <div><dt>Dicatat oleh</dt><dd>{creatorName(data, row.owner_id)}</dd></div>}<div><dt>Catatan</dt><dd>{row.notes || "—"}</dd></div></dl>{canDelete && <RowActions name={row.code || "pembayaran"} deleteLabel="Batalkan" onEdit={() => openForm(row)} onDelete={() => voidRecord("payment", row, run, confirmAction)} />}</details>];
    return cells;
  }} />} />;
}

function PaymentForm({ data, edit, repair, defaultPharmacyId = "", clear, onSave, onChoosePharmacy, pendingEntries = [] }) {
  const balances = useMemo(() => balanceReportRows(data, {}, false), [data]);
  const pharmacies = useMemo(() => {
    const balanceMap = new Map(balances.map((row) => [row.pharmacy_id, row.balance || 0]));
    return [...data.pharmacies].sort((a, b) => (balanceMap.get(b.id) || 0) - (balanceMap.get(a.id) || 0) || a.name.localeCompare(b.name));
  }, [data.pharmacies, balances]);
  const eligibleDefaultPharmacyId = pharmacies.some((pharmacy) => pharmacy.id === defaultPharmacyId) ? defaultPharmacyId : "";
  const [form, setForm, resetForm, restoredDraft, choosePharmacy] = useTransactionDraft("payment", () => edit ? { ...edit, request_id: newRequestId() } : blankPayment(data, eligibleDefaultPharmacyId), { editId: edit?.id, defaultPharmacyId: eligibleDefaultPharmacyId, onChoosePharmacy, repair });
  const [lunasFlash, setLunasFlash] = useState("");
  const lunasFlashTimer = useRef(null);
  useEffect(() => () => { if (typeof clearTimeout === "function") clearTimeout(lunasFlashTimer.current); }, []);
  const pending = useMemo(() => pendingPharmacyDelta(data, pendingEntries, form.pharmacy_id, "", form.request_id), [data, pendingEntries, form.pharmacy_id, form.request_id]);
  const balance = (balances.find((row) => row.pharmacy_id === form.pharmacy_id)?.balance || 0) + pending.balanceDelta;
  const proposed = Number(form.amount_paid || 0);
  const originalPayment = edit?.pharmacy_id === form.pharmacy_id ? edit.amount_paid : 0;
  const billBalance = paymentResultingBalance(balance, 0, originalPayment);
  const due = Math.max(0, billBalance);
  const pendingPayment = pendingEntries.some((entry) => entry.id !== form.request_id && entry.status !== "failed" && entry.name === "save_money_record" && entry.args.p_kind === "payment" && entry.args.p_document.pharmacy_id === form.pharmacy_id);
  const resultingBalance = paymentResultingBalance(billBalance, proposed);
  function cancel() {
    resetForm();
    clear?.();
  }
  return <FormGrid onSubmit={async () => { const result = await onSave(form); if (result?.ok) cancel(); return result; }}>
    {restoredDraft && <div className="wide form-note" role="status"><span>Draf dipulihkan.</span><button type="button" className="secondary" onClick={resetForm}>Mulai baru</button></div>}
    <div className="wide payment-context"><Lookup label="Apotek" value={form.pharmacy_id} set={choosePharmacy} options={pharmacies} placeholder="Cari nama atau kode apotek" wrapSelected preserveOrder required />
      {form.pharmacy_id && <div className="payment-balance"><span key={billBalance < 0 ? "credit" : "due"} className="text-swap">{billBalance < 0 ? "Kelebihan pembayaran" : edit ? "Tagihan sebelum catatan ini" : "Sisa tagihan"}{pending.balancePendingCount > 0 && <small className="pending-inline-badge"> · +antrean</small>}</span><strong><AnimatedValue value={money.format(Math.abs(billBalance))} /></strong></div>}
    </div>
    <div className="wide payment-amount">
      <Field label="Pembayaran diterima (Rp)" type="number" min="1" prefix="Rp" flash={lunasFlash} value={form.amount_paid} set={(amount_paid) => setForm({ ...form, amount_paid })} required />
      <div className="full-payment-action"><button type="button" className="secondary" disabled={!form.pharmacy_id || !due || pendingPayment} onClick={() => {
        if (typeof clearTimeout === "function") clearTimeout(lunasFlashTimer.current);
        setLunasFlash((prev) => prev === "a" ? "b" : "a");
        if (typeof setTimeout === "function") lunasFlashTimer.current = setTimeout(() => setLunasFlash(""), 500);
        setForm({ ...form, amount_paid: String(due) });
      }}>Bayar lunas</button></div>
      {pendingPayment && <small className="wide stock-hint">Ada pembayaran di antrean.</small>}
    </div>
    {form.pharmacy_id && proposed > 0 && <div className={`wide payment-preview${resultingBalance < 0 ? " warning" : ""}`} role="status"><span key={resultingBalance < 0 ? "credit" : "due"} className="text-swap">{resultingBalance < 0 ? "Kredit pelanggan setelah disimpan" : "Sisa tagihan setelah disimpan"}</span><strong><AnimatedValue value={money.format(Math.abs(resultingBalance))} /></strong></div>}
    <details className="wide transaction-extra" open={Boolean(edit || repair || restoredDraft)} onInvalidCapture={(event) => { event.currentTarget.open = true; }}><summary>Tanggal & catatan <span>{formatDisplayDate(form.date)}</span></summary><div>
      <Field label="Tanggal" type="date" value={form.date} set={(date) => setForm({ ...form, date })} required />
      <Field label="Catatan" value={form.notes} set={(notes) => setForm({ ...form, notes })} wide textarea />
    </div></details>
    <div className="wide payment-summary"><Actions editing={Boolean(edit)} clear={cancel} back={clear} actionLabel={edit ? "Perbarui pembayaran" : "Simpan pembayaran"} /></div>
  </FormGrid>;
}

function SupplierPayments({ data, filters, setFilters, run, confirmAction, businessId }) {
  const [edit, setEdit] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const rows = data.supplierPayments.filter((row) => !filters.month || row.date?.startsWith(filters.month)).sort((a, b) => byText(b.date, a.date) || byCode(b, a));
  const closeForm = () => { setFormOpen(false); setEdit(null); };
  const openForm = (row = null) => { setEdit(row); setFormOpen(true); };
  return <CrudPage title="Pembayaran pemasok" actionLabel="Tambah pembayaran pemasok" formTitle={edit ? "Ubah pembayaran pemasok" : "Tambah pembayaran pemasok"} formOpen={formOpen} onAdd={() => openForm()} closeForm={closeForm} form={<SupplierPaymentForm data={data} edit={edit} clear={closeForm} onSave={(item) => run(() => saveMoneyRecord("supplier_payment", item, businessId), "Pembayaran pemasok tersimpan.")} />} filter={<MonthFilter filters={filters} setFilters={setFilters} />} table={<Table resetKey={filters.month || "all"} headers={["Kode", "Tanggal", "Pemasok", "Referensi", "Jumlah dibayar (Rp)", "Catatan", "Tindakan"]} rows={rows} render={(row) => [row.code, formatDisplayDate(row.date), row.supplier, row.reference, money.format(row.amount), row.notes, <RowActions name={row.code || "pembayaran pemasok"} deleteLabel="Batalkan" onEdit={() => openForm(row)} onDelete={() => voidRecord("supplier_payment", row, run, confirmAction)} />]} />} />;
}

function SupplierPaymentForm({ data, edit, clear, onSave }) {
  const [form, setForm, resetForm] = useFormDraft("supplier-payment", () => edit ? { ...edit, request_id: newRequestId() } : blankSupplierPayment(data), edit?.id);
  const suppliers = useMemo(() => [...new Set([
    ...(data.products || []).map((row) => row.supplier_name),
    ...(data.supplierPayments || []).map((row) => row.supplier),
  ].map((name) => String(name || "").trim()).filter(Boolean))].sort(byText), [data.products, data.supplierPayments]);
  function cancel() {
    resetForm();
    clear?.();
  }
  return <FormGrid onSubmit={async () => { const result = await onSave(form); if (result?.ok) cancel(); return result; }}>
    <Field label="Tanggal" type="date" value={form.date} set={(date) => setForm({ ...form, date })} required />
    <Field label="Pemasok" value={form.supplier} set={(supplier) => setForm({ ...form, supplier })} options={suppliers} required />
    <Field label="Jumlah dibayar (Rp)" type="number" min="1" value={form.amount} set={(amount) => setForm({ ...form, amount })} required />
    <Field label="Referensi" spellCheck={false} value={form.reference} set={(reference) => setForm({ ...form, reference })} />
    <Field label="Catatan" value={form.notes} set={(notes) => setForm({ ...form, notes })} wide textarea />
    <Actions editing={Boolean(edit)} clear={cancel} />
  </FormGrid>;
}

function Expenses({ data, filters, setFilters, run, confirmAction, userId, businessId }) {
  const [formOpen, setFormOpen] = useState(false);
  const rows = data.expenses.filter((row) => !filters.month || row.date?.startsWith(filters.month)).sort((a, b) => byText(b.date, a.date) || byCode(b, a));
  return <CrudPage actionLabel="Tambah pengeluaran" formTitle="Tambah pengeluaran" formOpen={formOpen} onAdd={() => setFormOpen(true)} closeForm={() => setFormOpen(false)} form={<ExpenseForm data={data} onSave={async (item) => {
    const result = await run(() => saveMoneyRecord("expense", item, businessId), "Pengeluaran tersimpan.");
    if (result.ok) setFormOpen(false);
    return result;
  }} />} filter={<MonthFilter filters={filters} setFilters={setFilters} />} table={<Table resetKey={filters.month || "all"} headers={["Kode", "Tanggal", "Kategori", "Jumlah pengeluaran (Rp)", "Catatan", "Tindakan"]} rows={rows} render={(row) => [row.code, formatDisplayDate(row.date), displayName(row.category), money.format(row.amount), row.notes, <DeleteButton label={`Batalkan pengeluaran ${row.code}`} onClick={() => voidRecord("expense", row, run, confirmAction)} />]} />} />;
}

function ExpenseForm({ data, onSave }) {
  const [form, setForm, resetForm] = useFormDraft("expense", () => blankExpense(data));
  return <FormGrid onSubmit={async () => { const result = await onSave(form); if (result?.ok) resetForm(); return result; }}>
    <Field label="Tanggal" type="date" value={form.date} set={(date) => setForm({ ...form, date })} required />
    <Lookup label="Kategori" value={form.category} set={(category) => setForm({ ...form, category })} options={expenseCategoryOptions} placeholder="Pilih kategori" required />
    <Field label="Jumlah pengeluaran (Rp)" type="number" min="1" value={form.amount} set={(amount) => setForm({ ...form, amount })} required />
    <Field label="Catatan" value={form.notes} set={(notes) => setForm({ ...form, notes })} wide textarea />
    <Actions />
  </FormGrid>;
}

function Team({ data, run, confirmAction, onRenameMember, userId, userEmail, businessId, business = null, onSaveBusinessName }) {
  const members = data.businessMembers.slice().sort((a, b) => byText(a.role, b.role) || byText(memberName(a), memberName(b)) || byText(a.user_id, b.user_id));
  const invites = data.businessInvites.slice().sort((a, b) => byText(a.email, b.email));
  const canRenameBusiness = Boolean(business?.id && business.owner_id === userId && onSaveBusinessName);
  return <>
    {business?.id && <BusinessProfileCard business={business} editable={canRenameBusiness} onSave={onSaveBusinessName} />}
    <CrudPage
      title="Undang anggota"
      form={<TeamForm onSave={(item) => run(() => {
        return saveTeamInvite({ ...item, business_id: businessId, invited_by: userId });
      }, "Undangan tersimpan.")} />}
      table={<>
        <h3>Undangan</h3>
        <Table headers={["Nama", "Email", "Peran", "Diundang", "Tindakan"]} rows={invites} render={(row) => [
          row.display_name,
          row.email,
          displayName(row.role),
          row.created_at ? formatDisplayDate(row.created_at.slice(0, 10)) : "",
          <DeleteButton label={`Hapus undangan ${row.email}`} onClick={() => remove("business_invites", row.id, "invite", run, confirmAction)} />,
        ]} />
        <h3>Anggota tim</h3>
        <Table headers={["Nama", "Email", "Peran", "Bergabung", "Tindakan"]} rows={members} render={(row) => [
          memberName(row),
          memberEmail(row, userId, userEmail),
          displayName(row.role),
          row.created_at ? formatDisplayDate(row.created_at.slice(0, 10)) : "",
          <div className="row-actions">
            <button type="button" className="secondary icon-button edit-action-btn" aria-label="Ubah nama anggota" title="Ubah nama anggota" onClick={() => onRenameMember?.(row)}><Pencil aria-hidden="true" /></button>
            {row.user_id === userId || (business?.owner_id && row.user_id === business.owner_id)
              ? <span className="muted">{business?.owner_id && row.user_id === business.owner_id ? "Pemilik utama" : "Pemilik"}</span>
              : <DeleteButton label={`Hapus anggota ${memberName(row)}`} onClick={() => removeTeamMember(row, userId, run, confirmAction)} />}
          </div>,
        ]} />
      </>}
    />
  </>;
}

function BusinessProfileCard({ business, editable, onSave }) {
  const [name, setName] = useState(business?.name || "");
  useEffect(() => { setName(business?.name || ""); }, [business?.id, business?.name]);
  return <section className="panel business-profile-card" aria-label="Profil usaha">
    <h3>Profil usaha</h3>
    {editable ? <FormGrid onSubmit={() => onSave(name)}>
      <Field label="Nama usaha" hint="Ditampilkan pada ringkasan tagihan, cetakan PDF, dan pesan WhatsApp." value={name} set={setName} wide required />
      <Actions actionLabel="Simpan nama usaha" />
    </FormGrid> : <p className="muted">Nama usaha: <strong>{business?.name || "FIFA Herbal"}</strong></p>}
  </section>;
}

function TeamForm({ onSave }) {
  const [form, setForm, resetForm] = useFormDraft("team", () => ({ display_name: "", email: "", role: "salesperson" }));
  return <FormGrid onSubmit={async () => { const result = await onSave(form); if (result?.ok) resetForm(); return result; }}>
    <Field label="Nama" value={form.display_name} set={(display_name) => setForm({ ...form, display_name })} />
    <Field label="Email" type="email" value={form.email} set={(email) => setForm({ ...form, email })} required />
    <Lookup label="Peran" value={form.role} set={(role) => setForm({ ...form, role })} options={teamRoleOptions} preserveOrder required />
    <Actions actionLabel="Simpan undangan" />
  </FormGrid>;
}

function Audit({ data }) {
  const [date, setDate] = useState(today());
  const summary = dailySummaryRows(data, date);
  const logs = data.auditLogs.slice().sort((a, b) => byText(b.created_at, a.created_at)).slice(0, 100);
  return <>
    <section className="panel toolbar-panel">
      <div className="section-head">
        <div>
          <h3>Ringkasan harian staf</h3>
        </div>
        <Field label="Tanggal" type="date" value={date} set={setDate} />
      </div>
    </section>
    <Table resetKey={date} headers={["Nama", "Jumlah pengiriman", "Laporan penjualan", "Terjual (unit)", "Jumlah pembayaran", "Pembayaran diterima (Rp)"]} rows={summary} render={(row) => [
      row.name,
      row.deliveries,
      row.sales,
      row.sold,
      row.payment_count,
      money.format(row.payments),
    ]} />
    <h3>Riwayat aktivitas</h3>
    <Table headers={["Waktu", "Staf", "Tindakan", "Catatan", "Rincian"]} rows={logs} render={(row) => [
      row.created_at ? new Date(row.created_at).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" }) : "",
      creatorName(data, row.actor_id),
      `${displayName(row.action)} ${displayName(row.entity)}`,
      row.record_code || "",
      auditDetails(row.details, data),
    ]} />
  </>;
}

function Finance({ data, filters, setFilters, scope, stockHistoryReady = true }) {
  const t = useMemo(() => totals(data, filters), [data, filters]);
  const cashbook = useMemo(() => financeCashbookRows(data, filters), [data, filters]);
  const cashIn = cashbook.reduce((total, row) => total + row.cash_in, 0);
  const operatingOut = cashbook.filter((row) => row.type === "Expense").reduce((total, row) => total + row.cash_out, 0);
  const supplierOut = cashbook.filter((row) => row.type === "Supplier payment").reduce((total, row) => total + row.cash_out, 0);
  const cashOut = operatingOut + supplierOut;
  const netCash = cashIn - cashOut;
  return <>
    <div className="finance-toolbar">
      <StockSpendingLimit key={scope} data={data} scope={scope} ready={stockHistoryReady} AnimatedValue={AnimatedValue} />
      <section className="filters" aria-label="Filter keuangan">
        <MonthFilter filters={filters} setFilters={setFilters} />
        <Lookup label="Apotek" value={filters.pharmacyId} set={(pharmacyId) => setFilters({ ...filters, pharmacyId })} options={data.pharmacies} placeholder="Semua apotek" />
      </section>
    </div>
    {filters.month && <p className="muted dashboard-period-note">Stok dan tagihan per akhir bulan</p>}
    {filters.pharmacyId && <p className="dashboard-scope-note">Arus kas mencakup pembayaran apotek ini serta pembayaran pemasok dan pengeluaran seluruh usaha.</p>}
    <MetricNotes filters={filters} ledger><li>Nilai stok dikirim bukan bukti uang dibayarkan. Arus kas berasal dari transaksi tercatat.</li></MetricNotes>
    <section className="ledger-totals" aria-label="Ringkasan keuangan">
      <Metric label="Pembayaran diterima" value={money.format(cashIn)} />
      <Metric label="Pembayaran pemasok tercatat" value={money.format(supplierOut)} />
      <Metric label="Pengeluaran usaha tercatat" value={money.format(operatingOut)} />
      <Metric label="Arus kas tercatat bersih" value={money.format(netCash)} tone={netCash < 0 ? "red" : "neutral"} />
      <Metric label="Stok dikirim (harga beli)" value={money.format(t.modal_delivered)} />
      <Metric label="Tagihan belum dibayar" value={money.format(t.outstanding)} tone={t.outstanding > 0 ? "amber" : "neutral"} />
      <Metric label="Kredit pelanggan" value={money.format(t.credits)} />
      <Metric label={filters.pharmacyId ? "Laba apotek sebelum biaya bersama" : "Laba setelah kerugian dan pengeluaran"} value={money.format(t.profit)} tone={t.profit < 0 ? "red" : "neutral"} />
      <Metric label="Sisa stok (harga jual)" value={money.format(t.inventory_value)} />
    </section>
    <h3>Arus kas</h3>
    <Table mobileCards={false} resetKey={`${filters.month}|${filters.pharmacyId}`} headers={["Tanggal", "Jenis", "Referensi", "Pihak", "Cakupan", "Kas masuk (Rp)", "Kas keluar (Rp)", "Arus bersih (Rp)", "Catatan"]} rows={cashbook} render={(row) => [formatDisplayDate(row.date), displayName(row.type), row.ref, displayName(row.party), row.pharmacy_id ? "Apotek pilihan" : "Bersama (tidak dialokasikan)", money.format(row.cash_in), money.format(row.cash_out), money.format(row.cash_in - row.cash_out), row.notes]} />
  </>;
}

function Reports({ data, filters, setFilters }) {
  const invalidRange = Boolean(filters.startDate && filters.endDate && filters.startDate > filters.endDate);
  const { stockRows, balanceRows, t } = useMemo(() => ({
    stockRows: stockReportRows(data, filters),
    balanceRows: balanceReportRows(data, filters),
    t: totals(data, filters),
  }), [data, filters]);
  const pharmacyRevenueLabel = filters.month ? "Pendapatan penjualan hingga akhir bulan (Rp)" : "Pendapatan penjualan periode ini (Rp)";
  const summary = [
    ["Pendapatan penjualan periode ini (Rp)", money.format(t.omzet)],
    ["Pembayaran diterima (Rp)", money.format(t.paid)],
    ...(filters.startDate && !filters.month
      ? [[balanceLabel(filters), money.format(t.unpaid)]]
      : [["Tagihan belum dibayar (Rp)", money.format(t.outstanding)], ["Kredit pelanggan (Rp)", money.format(t.credits)]]),
    ["Nilai stok sebelum penjualan & retur (Rp)", money.format(t.modal)],
    ["Nilai stok dikirim (harga beli, Rp)", money.format(t.modal_delivered)],
    ["Diretur (unit)", t.returned],
    ["Kerugian stok rusak/kedaluwarsa (Rp)", money.format(t.stock_loss)],
    ["Laba penjualan (Rp)", money.format(t.gross_profit)],
    [filters.pharmacyId ? "Pengeluaran dialokasikan ke apotek (Rp)" : "Pengeluaran usaha tercatat (Rp)", money.format(t.expenses)],
    ...(filters.pharmacyId ? [["Pengeluaran bersama tidak dialokasikan (Rp)", money.format(t.unallocated_expenses)]] : []),
    [filters.pharmacyId ? "Pembayaran pemasok seluruh usaha, tidak dialokasikan (Rp)" : "Pembayaran pemasok tercatat (Rp)", money.format(t.supplier_payments)],
    ["Laba setelah kerugian & pengeluaran (Rp)", money.format(t.profit)],
    ["Pembayaran dikurangi HPP & pengeluaran (Rp)", money.format(t.cash_earned)],
  ];
  const moneyRows = pharmacyMoneyRows(balanceRows, stockRows);
  return (
    <>
      <section className="panel report-toolbar">
        <div className="inline" aria-label="Ekspor laporan">
            <button type="button" disabled={invalidRange} onClick={() => exportMonthlyReport(filters, summary, stockRows, moneyRows)}>CSV ringkasan</button>
            <button type="button" className="secondary" disabled={invalidRange} onClick={() => exportCsv("stock-report", stockRows, ["pharmacy", "product", "last_stock", "sent", "sold", "returned", "remaining", "inventory_value", "omzet", "modal", "modal_delivered", "modal_sold", "modal_remaining", "stock_loss", "profit"], filters)}>CSV stok</button>
            <button type="button" className="secondary" disabled={invalidRange} onClick={() => exportCsv("balance-report", balanceRows, ["pharmacy", "inventory_value", "omzet", "modal", "modal_delivered", "modal_sold", "modal_remaining", "paid", "balance"], filters)}>CSV tagihan</button>
        </div>
        <div className="filters">
          <MonthFilter filters={filters} setFilters={setFilters} />
          <Lookup label="Apotek" value={filters.pharmacyId} set={(pharmacyId) => setFilters({ ...filters, pharmacyId })} options={data.pharmacies} placeholder="Semua apotek" />
          <Field label="Dari tanggal" type="date" value={filters.startDate} set={(startDate) => setFilters({ ...filters, month: "", startDate })} />
          <Field label="Sampai tanggal" type="date" value={filters.endDate} set={(endDate) => setFilters({ ...filters, month: "", endDate })} />
          <button type="button" className="secondary" onClick={() => setFilters({ month: "", pharmacyId: "", startDate: "", endDate: "" })}>Reset filter</button>
        </div>
      </section>
      {invalidRange && <div className="error-panel" role="alert"><strong>Rentang tanggal tidak valid.</strong><span>Tanggal mulai harus sama dengan atau sebelum tanggal akhir.</span></div>}
      {filters.month && <p className="muted dashboard-period-note">Stok dan tagihan per akhir bulan</p>}
      {!invalidRange && !filters.month && filters.startDate && <p className="dashboard-scope-note">Stok dan tagihan menunjukkan perubahan selama periode pilihan.</p>}
      <MetricNotes filters={filters} />
      <section className="ledger-totals report-totals" aria-label="Angka laporan">{summary.map(([label, value]) => <Metric key={label} label={label} value={value} />)}</section>
      <h3>Laporan stok</h3>
      <Table mobileCards={false} resetKey={`${filters.month}|${filters.pharmacyId}|${filters.startDate}|${filters.endDate}`} headers={["Apotek", "Produk", "Stok awal (unit)", "Dikirim (unit)", "Terjual (unit)", "Diretur (unit)", "Sisa stok (unit)", "Kerugian stok rusak/kedaluwarsa (Rp)"]} rows={stockRows} render={(row) => [row.pharmacy, row.product, row.last_stock, row.sent, row.sold, row.returned, row.remaining, money.format(row.stock_loss)]} />
      <h3>Penjualan &amp; pembayaran apotek</h3>
      <Table mobileCards={false} resetKey={`${filters.month}|${filters.pharmacyId}|${filters.startDate}|${filters.endDate}`} headers={["Apotek", pharmacyRevenueLabel, "Pembayaran diterima (Rp)", balanceLabel(filters), "Nilai stok sebelum penjualan & retur (Rp)", "Nilai stok dikirim (harga beli, Rp)", "Laba penjualan (Rp)", "Pembayaran dikurangi HPP (Rp)"]} rows={moneyRows} render={(row) => [row.pharmacy, money.format(row.omzet), money.format(row.paid), money.format(row.balance), money.format(row.modal), money.format(row.modal_delivered), money.format(row.profit), money.format(row.cash_earned)]} />
    </>
  );
}

function pharmacyMoneyRows(balanceRows, stockRows) {
  return balanceRows.map((row) => {
    const products = stockRows.filter((item) => item.pharmacy_id === row.pharmacy_id);
    return {
      ...row,
      profit: products.reduce((total, item) => total + Number(item.profit || 0), 0),
      cash_earned: row.paid - products.reduce((total, item) => total + Number(item.modal_sold || 0), 0),
    };
  });
}

function AuthScreen({ theme, toggleTheme }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState("");
  const submitting = useRef(false);
  async function submit(mode) {
    if (submitting.current) return;
    if (!email.trim()) return setMessage("Masukkan email terlebih dahulu.");
    submitting.current = true; setPending(mode); setMessage("");
    try {
      const credentials = { email: email.trim(), password };
      const { error } = mode === "resend"
        ? await supabase.auth.resend({ type: "signup", email: credentials.email, options: { emailRedirectTo: window.location.origin } })
        : mode === "signup"
          ? await supabase.auth.signUp({ ...credentials, options: { emailRedirectTo: window.location.origin } })
          : await supabase.auth.signInWithPassword(credentials);
      if (error) throw error;
      setMessage(mode === "resend" ? "Email konfirmasi baru telah dikirim." : mode === "signup" ? "Periksa email Anda untuk konfirmasi akun." : "");
    } catch (error) { setMessage(friendlySupabaseError(error)); }
    finally { submitting.current = false; setPending(""); }
  }
  return <ShellMessage split formHeading="Masuk ke akun" title="FIFA Herbal" text="Pencatatan konsinyasi, stok, dan setoran apotek dalam satu buku kerja." theme={theme} toggleTheme={toggleTheme} footer={`Versi ${APP_VERSION}`}>
    <form className="auth-card" aria-busy={Boolean(pending)} onSubmit={(event) => { event.preventDefault(); return submit(event.nativeEvent.submitter?.value || "signin"); }}>
      <label>Email<input name="email" type="email" autoComplete="username" spellCheck={false} placeholder="nama@email.com…" required disabled={Boolean(pending)} value={email} onChange={(event) => setEmail(event.target.value)} /></label>
      <label>Kata sandi<input name="password" type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder="Masukkan kata sandi…" required disabled={Boolean(pending)} value={password} onChange={(event) => setPassword(event.target.value)} /></label>
      <label className="auth-show-password"><input type="checkbox" checked={showPassword} disabled={Boolean(pending)} onChange={(event) => setShowPassword(event.target.checked)} />Tampilkan kata sandi</label>
      <div className="auth-actions">
        <button type="submit" value="signin" data-loading={pending === "signin" ? "true" : undefined} disabled={Boolean(pending)}><span key={pending === "signin" ? "busy" : "idle"} className="text-swap">{pending === "signin" ? "Masuk…" : "Masuk"}</span></button>
        <div className="auth-secondary-actions">
          <button type="submit" value="signup" className="secondary" data-loading={pending === "signup" ? "true" : undefined} disabled={Boolean(pending)}><span key={pending === "signup" ? "busy" : "idle"} className="text-swap">{pending === "signup" ? "Membuat akun…" : "Buat akun"}</span></button>
          <button type="button" className="text-link" disabled={Boolean(pending)} onClick={() => submit("resend")}><span key={pending === "resend" ? "busy" : "idle"} className="text-swap">{pending === "resend" ? "Mengirim…" : "Kirim ulang konfirmasi"}</span></button>
        </div>
      </div>
      {message && <p key={message} className="muted text-swap" role="status" aria-live="polite">{message}</p>}
    </form>
  </ShellMessage>;
}

function SetupMissing({ theme, toggleTheme }) {
  return <ShellMessage title="Konfigurasi Supabase diperlukan" text="Tambahkan VITE_SUPABASE_URL dan VITE_SUPABASE_PUBLISHABLE_KEY pada .env lokal serta variabel lingkungan Vercel." theme={theme} toggleTheme={toggleTheme} />;
}

function ShellMessage({ title, text, footer, children, theme, toggleTheme, split = false, formHeading = "", loading = false }) {
  const screenKey = split ? "split" : loading ? "loading" : "message";
  if (split) {
    return <div className="center-screen">
      <section key={screenKey} className="panel shell-card shell-split">
        <div className="shell-brand-panel">
          <div className="shell-brand-top">
            <div className="brand-mark" aria-hidden="true"><Leaf aria-hidden="true" /></div>
            <h1>{title}</h1>
            <span className="shell-brand-rule" aria-hidden="true" />
            {text && <p>{text}</p>}
          </div>
          <span className="shell-brand-meta">Buku Kerja Konsinyasi</span>
        </div>
        <div className="shell-form-panel">
          <div className="shell-form-head">
            {formHeading && <h2>{formHeading}</h2>}
            <ThemeToggle theme={theme} toggleTheme={toggleTheme} />
          </div>
          {children}
        </div>
      </section>
      {footer && <p key={screenKey} className="auth-footer">{footer}</p>}
    </div>;
  }
  return <div className="center-screen">
    <section key={screenKey} className={`panel narrow shell-card${loading ? " is-loading" : ""}`}>
      <div className="shell-actions"><ThemeToggle theme={theme} toggleTheme={toggleTheme} /></div>
      <div className="brand-block shell-brand">
        <div className="brand-mark" aria-hidden="true"><Leaf aria-hidden="true" /></div>
        <div>
          <h1>{title}</h1>
          {text && <p className="muted">{text}</p>}
        </div>
      </div>
      {children}
    </section>
    {footer && <p key={screenKey} className="auth-footer">{footer}</p>}
  </div>;
}

function CrudPage({ title, form, table, search, query, setQuery, searchOptions = [], filter, actionLabel = "Tambah", formTitle = title, formOpen = false, onAdd, closeForm }) {
  const controls = (search || filter) && <div className="filters">{search && <Field label={search} type="search" value={query} set={setQuery} options={searchOptions} />}{filter}</div>;
  return <>
    {onAdd ? <>
      <div className="crud-toolbar">
        {controls}
        <button type="button" onClick={onAdd}><Plus aria-hidden="true" /> <span>{actionLabel}</span></button>
      </div>
      <Dialog title={formTitle} open={formOpen} onClose={() => { closeForm?.(); returnToStart(); }} onHide={closeForm} dismissOnBack>{formOpen ? form : null}</Dialog>
    </> : <>
      {form && <section className="panel">{title && <h3>{title}</h3>}{form}</section>}
      {controls}
    </>}
    {table}
  </>;
}

function Dialog({ title, open, onClose, onHide, compact = false, restoreFocus = true, dismissOnBack = false, children }) {
  const pageVisible = React.useContext(PageVisibility);
  const shown = Boolean(open && pageVisible);
  const headingId = typeof useId === "function" ? useId() : undefined;
  const dialogRef = useRef(null);
  const triggerRef = useRef(null);
  const prevVisibleRef = useRef(pageVisible);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (shown && !dialog.open) {
      triggerRef.current = document.activeElement;
      dialog.showModal();
      const preferred = dialog.querySelector?.("[data-autofocus]");
      if (preferred && typeof preferred.focus === "function") preferred.focus({ preventScroll: true });
      window.dispatchEvent(new Event("herbal-dialog-open"));
      document.body.classList.add("dialog-open");
    } else if (!shown && dialog.open) {
      dialog.close();
      const hasOtherOpenDialog = Boolean(document.querySelector?.("dialog[open]"));
      if (!hasOtherOpenDialog) {
        document.body.classList.remove("dialog-open");
        if (restoreFocus && pageVisible && triggerRef.current?.isConnected) triggerRef.current.focus({ preventScroll: true });
      }
    }
    return () => {
      if (!document.querySelector?.("dialog[open]")) document.body.classList.remove("dialog-open");
    };
  }, [shown, restoreFocus, pageVisible]);
  useEffect(() => {
    const wasVisible = prevVisibleRef.current;
    prevVisibleRef.current = pageVisible;
    if (wasVisible && !pageVisible && open && !dialogRef.current?.querySelector?.('form[aria-busy="true"]')) {
      (onHide || onClose)?.();
    }
  }, [pageVisible, open, onHide, onClose]);
  useEffect(() => {
    if (!dismissOnBack || !shown || typeof window === "undefined") return;
    const onPop = () => {
      if (dialogRef.current?.querySelector?.('form[aria-busy="true"]')) return;
      (onHide || onClose)?.();
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [dismissOnBack, shown, onHide, onClose]);
  function close() {
    if (dialogRef.current?.querySelector('form[aria-busy="true"]')) return;
    onClose?.();
  }
  function containFocus(event) {
    if (event.key !== "Tab") return;
    const controls = [...dialogRef.current.querySelectorAll('button, a[href], input, select, textarea, summary, [tabindex="0"]')]
      .filter((element) => !element.matches(":disabled") && element.tabIndex >= 0 && element.getClientRects().length);
    const first = controls[0];
    const last = controls.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }
  const hasChildren = Array.isArray(children) ? children.some((child) => child != null && child !== false) : (children != null && children !== false);
  return createPortal(<dialog ref={dialogRef} data-empty-exit={!shown && !hasChildren ? "true" : undefined} className={compact ? "dialog-panel dialog-compact" : "dialog-panel"} aria-labelledby={headingId} aria-label={headingId ? undefined : title} onKeyDown={containFocus} onCancel={(event) => { event.preventDefault(); close(); }}>
    <div className="dialog-head">
      <h3 id={headingId}>{title}</h3>
      <button type="button" className="secondary icon-button dialog-close-btn" aria-label="Tutup dialog" onClick={close}><X aria-hidden="true" /></button>
    </div>
    {children}
  </dialog>, document.body);
}

function ConfirmDialog({ state, onClose }) {
  const [busy, setBusy] = useState(false);
  const lastStateRef = useRef(state);
  if (state) lastStateRef.current = state;
  const display = state || lastStateRef.current;
  useEffect(() => {
    if (!state || typeof window === "undefined") return;
    const onPop = () => { if (!busy) onClose?.(); };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [state, busy, onClose]);
  async function handleConfirm() {
    if (!state?.onConfirm || busy) return;
    setBusy(true);
    try { await state.onConfirm(); }
    finally { setBusy(false); onClose?.(); }
  }
  return <Dialog title={display?.title || "Konfirmasi"} open={Boolean(state)} onClose={busy ? undefined : onClose} compact>
    <p className="confirm-dialog-message">{display?.message}</p>
    <div className="confirm-dialog-actions">
      <button type="button" className="secondary" data-autofocus="" disabled={busy} onClick={onClose}>Batal</button>
      <button type="button" className={display?.danger === false ? undefined : "danger-solid"} data-loading={busy ? "true" : undefined} disabled={busy} onClick={handleConfirm}>{busy ? "Memproses…" : (display?.confirmLabel || "Lanjutkan")}</button>
    </div>
  </Dialog>;
}

function RenameMemberDialog({ member, onClose, onSave }) {
  const [name, setName] = useState("");
  useEffect(() => { setName(member?.display_name || ""); }, [member?.user_id, member?.display_name]);
  useEffect(() => {
    if (!member || typeof window === "undefined") return;
    const onPop = () => {
      if (document.querySelector?.('.dialog-panel form[aria-busy="true"]')) return;
      onClose?.();
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [member, onClose]);
  return <Dialog title="Ubah nama anggota" open={Boolean(member)} onClose={onClose} compact>
    {member && <FormGrid onSubmit={async () => { const result = await onSave(name); if (result?.ok) onClose?.(); return result; }}>
      <Field label="Nama staf penjualan" value={name} set={setName} wide />
      <Actions clear={onClose} actionLabel="Simpan nama" />
    </FormGrid>}
  </Dialog>;
}

const dirtyDraftIds = new Set();
function onBeforeUnloadDirty(event) {
  if (!dirtyDraftIds.size) return;
  event.preventDefault();
  event.returnValue = "";
}
function syncBeforeUnloadGuard() {
  if (typeof window === "undefined" || typeof window.addEventListener !== "function") return;
  if (dirtyDraftIds.size > 0) window.addEventListener("beforeunload", onBeforeUnloadDirty);
  else window.removeEventListener("beforeunload", onBeforeUnloadDirty);
}

function useFormDraft(kind, initial, recordId = "new") {
  const scope = React.useContext(FormDraftScope);
  const instanceRef = useRef(null);
  if (!instanceRef.current) instanceRef.current = Symbol("draft");
  const instanceId = instanceRef.current;
  const key = `herbal_draft:v1:${scope}:${kind}:${recordId}`;
  function load() {
    const value = initial();
    try {
      let saved = JSON.parse(sessionStorage.getItem(key));
      if (!saved && String(recordId).startsWith("new:")) { const legacy = JSON.parse(sessionStorage.getItem(`herbal_draft:v1:${scope}:${kind}:new`)); if (legacy?.pharmacy_id === String(recordId).slice(4)) saved = legacy; }
      const valid = saved && typeof saved === "object" && !Array.isArray(saved) && Object.keys(value).every((field) => field in saved);
      const validItems = !value.items || (Array.isArray(saved?.items) && saved.items.length && saved.items.every((item) => item && typeof item === "object" && Object.keys(value.items[0] || {}).every((field) => field in item || ["lot_number", "expires_on"].includes(field))));
      if (valid && validItems) return { key, value: String(recordId).startsWith("new:") && !saved.pharmacy_id ? { ...saved, pharmacy_id: String(recordId).slice(4) } : saved, restored: true };
    } catch {
      // A corrupt draft or unavailable storage must not block data entry.
    }
    return { key, value, restored: false };
  }
  const [state, setState] = useState(load);
  const current = state.key === key ? state : load();
  if (state.key !== key) setState(current);
  const isDirty = Boolean(current.changed);
  useEffect(() => {
    if (isDirty) dirtyDraftIds.add(instanceId);
    else dirtyDraftIds.delete(instanceId);
    syncBeforeUnloadGuard();
    return () => {
      dirtyDraftIds.delete(instanceId);
      syncBeforeUnloadGuard();
    };
  }, [instanceId, isDirty]);
  function setForm(value) {
    setState({ key, value, restored: current.restored, changed: true });
    try {
      sessionStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Keep the form usable when browser storage is blocked or full.
    }
  }
  function moveDraft(value, nextRecordId) {
    if (!current.changed && !current.restored) return true;
    const nextKey = `herbal_draft:v1:${scope}:${kind}:${nextRecordId}`;
    try {
      if (sessionStorage.getItem(nextKey)) return false;
      sessionStorage.setItem(nextKey, JSON.stringify(value));
    } catch {
      return false;
    }
    setState({ ...current, key: nextKey, value });
    try { sessionStorage.removeItem(key); } catch { /* The destination already holds the draft. */ }
    return true;
  }
  function resetForm() {
    setState({ key, value: initial() });
    try {
      sessionStorage.removeItem(key);
      if (String(recordId).startsWith("new:")) {
        const legacyKey = `herbal_draft:v1:${scope}:${kind}:new`;
        const legacy = JSON.parse(sessionStorage.getItem(legacyKey));
        if (legacy?.request_id && legacy.request_id === current.value.request_id) sessionStorage.removeItem(legacyKey);
      }
    } catch {
      // Storage may be unavailable in private browsing.
    }
  }
  return [current.value, setForm, resetForm, current.restored, moveDraft];
}

function useTransactionDraft(kind, initial, { editId, repair, defaultPharmacyId, onChoosePharmacy }) {
  const recordId = repair ? `repair:${repair.form.request_id}` : editId || (defaultPharmacyId ? `new:${defaultPharmacyId}` : "new");
  const [form, setForm, resetForm, restoredDraft, moveDraft] = useFormDraft(kind, () => repair?.form || initial(), recordId);
  function choosePharmacy(pharmacy_id, extraPatch = null) {
    const pharmacyChanged = pharmacy_id !== form.pharmacy_id;
    const next = { ...form, ...(pharmacyChanged && extraPatch ? extraPatch : {}), pharmacy_id, ...(pharmacyChanged && ("_countMode" in form || "_shelfCounts" in form) ? { _shelfCounts: {} } : {}) };
    if (!editId && !repair && onChoosePharmacy && pharmacy_id && pharmacy_id !== defaultPharmacyId) {
      if (defaultPharmacyId || moveDraft(next, `new:${pharmacy_id}`)) {
        onChoosePharmacy(pharmacy_id);
        return;
      }
    }
    setForm(next);
  }
  return [form, setForm, resetForm, restoredDraft, choosePharmacy];
}

function FormGrid({ children, onSubmit }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  async function save(event) {
    event.preventDefault();
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await onSubmit();
      if (result?.ok === false) setError(friendlySupabaseError(result.error));
    } catch (failure) {
      setError(friendlySupabaseError(failure));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return <form className="form-grid" aria-busy={busy} onSubmit={save}>
    {busy && <p className="form-hint form-saving-status" role="status">Menyimpan…</p>}
    <fieldset disabled={busy}>{children}</fieldset>
    {error && <div key={error} className="error-panel" role="alert"><strong>Gagal menyimpan</strong><span>{error}</span></div>}
  </form>;
}

function Field({ label, value, set, type = "text", required = false, wide = false, textarea = false, options = [], min, max, hint, prefix, flash = "", stepper = false, stepperLabel = label, spellCheck }) {
  const Tag = textarea ? "textarea" : "input";
  const numeric = type === "number";
  const digits = numeric ? digitsOnly(value) : "";
  const listId = useId();
  const inputRef = useRef(null);
  const pendingCaretRef = useRef(null);
  const stepPulseTimer = useRef(null);
  const [caretTick, setCaretTick] = useState(0);
  const [stepPulse, setStepPulse] = useState("");
  useEffect(() => () => { if (typeof clearTimeout === "function") clearTimeout(stepPulseTimer.current); }, []);
  const useCaretEffect = typeof document !== "undefined" && React.useLayoutEffect ? React.useLayoutEffect : useEffect;
  useEffect(() => {
    const amount = Number(digits);
    inputRef.current?.setCustomValidity(numeric && digits && min != null && amount < Number(min) ? `${label} minimal ${min}.` : numeric && digits && max != null && amount > Number(max) ? `${label} maksimal ${max}.` : "");
  }, [digits, numeric, min, max, label]);
  useCaretEffect(() => {
    if (!numeric || pendingCaretRef.current == null) return;
    const caret = pendingCaretRef.current;
    pendingCaretRef.current = null;
    if (typeof document !== "undefined" && document.activeElement !== inputRef.current) return;
    if (typeof inputRef.current?.setSelectionRange === "function") {
      try { inputRef.current.setSelectionRange(caret, caret); } catch {}
    }
  }, [numeric, digits, caretTick]);
  const choices = [...new Set(options.filter(Boolean).map(String))].sort(byText);
  if (!textarea && (type === "search" || type === "text") && choices.length) {
    return <Lookup label={label} value={value || ""} set={set} options={choices.map((name) => ({ id: name, name: displayName(name) }))} placeholder={type === "search" ? "Cari" : `Pilih atau ketik ${label.toLowerCase()}`} freeform required={required} className={wide ? "wide" : ""} />;
  }
  const caption = <span>{label}{required && <span aria-hidden="true"> *</span>}</span>;
  const formattedNumeric = numeric ? (typeof formatDigits === "function" ? formatDigits(digits) : (digits ? numbers.format(Number(digits)) : "")) : "";
  function handleChange(event) {
    if (!numeric) { set(event.target.value); return; }
    if (typeof editFormattedNumber === "function") {
      const next = editFormattedNumber(event.target.value, event.target.selectionEnd, digits, event.nativeEvent?.inputType || "");
      pendingCaretRef.current = next.caret;
      setCaretTick((tick) => tick + 1);
      set(next.digits);
      return;
    }
    set(digitsOnly(event.target.value));
  }
  const input = <Tag id={listId} ref={inputRef} aria-describedby={hint ? `${listId}-hint` : undefined} type={numeric ? "text" : type} inputMode={numeric ? "numeric" : type === "tel" ? "tel" : undefined} autoComplete={type === "email" ? "email" : type === "tel" ? "tel" : "off"} spellCheck={spellCheck ?? (type === "email" ? false : undefined)} value={numeric ? formattedNumeric : value || ""} min={min} max={max} onChange={handleChange} required={required} />;
  const help = hint && <small key={hint} id={`${listId}-hint`} className="stock-hint text-swap">{hint}</small>;
  if (numeric && stepper) {
    const minimum = Number(min ?? 1), maximum = Number(max ?? Infinity), amount = Number(digits || 0);
    const triggerStep = (delta) => {
      const next = stepQuantity(digits, delta, minimum, maximum);
      if (typeof clearTimeout === "function") clearTimeout(stepPulseTimer.current);
      setStepPulse((prev) => delta > 0 ? (prev === "up-a" ? "up-b" : "up-a") : (prev === "down-a" ? "down-b" : "down-a"));
      if (typeof setTimeout === "function") stepPulseTimer.current = setTimeout(() => setStepPulse(""), 220);
      set(next);
    };
    return <div className={`quantity-field${wide ? " wide" : ""}`}><label htmlFor={listId}>{caption}</label><div className="quantity-control" data-step={stepPulse || undefined}><button type="button" className="secondary stepper-btn" aria-label={`Kurangi ${stepperLabel}`} disabled={amount <= minimum || maximum < minimum} onClick={() => triggerStep(-1)}>−</button>{input}<button type="button" className="secondary stepper-btn" aria-label={`Tambah ${stepperLabel}`} disabled={amount >= maximum || maximum < minimum} onClick={() => triggerStep(1)}>+</button></div>{help}</div>;
  }
  if (prefix) {
    return <label className={wide ? "wide" : ""}>{caption}<div className="currency-input-wrap" data-flash={flash || undefined}><span className="currency-prefix" aria-hidden="true">{prefix}</span>{input}</div>{help}</label>;
  }
  return <label className={wide ? "wide" : ""}>{caption}{input}{help}</label>;
}

function Lookup({ label, value, set, options, placeholder = "Pilih", required = false, clearable = !required, showLabel = true, className = "", freeform = false, optionDetail, wrapSelected = false, preserveOrder = false, triggerLabel, children }) {
  const inputId = useId();
  const lookupRef = useRef(null);
  const [portalContainer, setPortalContainer] = useState(null);
  const sorted = useMemo(() => {
    const normalized = options.map((row) => typeof row === "string" ? { id: row, name: row } : row).filter((row) => row?.id && row?.name);
    return preserveOrder ? normalized : normalized.sort(byName);
  }, [options, preserveOrder]);
  const items = useMemo(() => Combobox.createItems(sorted, { getValue: (row) => row.id, getLabel: (row) => row.name }), [sorted]);
  const selection = !freeform ? sorted.find((row) => row.id === value)?.name : undefined;
  useEffect(() => setPortalContainer(lookupRef.current?.closest("dialog") || document.body), []);
  if (freeform) {
    const canClear = Boolean(clearable && !required && value);
    return <div ref={lookupRef} className={`lookup${className ? ` ${className}` : ""}`}>
      {showLabel && <label htmlFor={inputId}>{label}{required && <span aria-hidden="true"> *</span>}</label>}
      <Autocomplete.Root items={sorted} value={value || ""} onValueChange={(next) => set(next || "")} itemToStringValue={(row) => row.name} filter={matchesLookup} openOnInputClick autoHighlight={false}>
        <div className={canClear ? "lookup-control has-clear" : "lookup-control"}>
          <Autocomplete.Input id={inputId} aria-label={label} placeholder={placeholder} className="lookup-input" type="text" required={required} />
          {canClear && <Autocomplete.Clear className="lookup-clear" aria-label={`Hapus ${label}`}><X aria-hidden="true" /></Autocomplete.Clear>}
        </div>
        <Autocomplete.Portal container={portalContainer}>
          <Autocomplete.Positioner className="lookup-positioner" sideOffset={4} align="start">
            <Autocomplete.Popup className="lookup-options">
              <Autocomplete.List className="lookup-list" aria-label={label}>
                {(row) => <Autocomplete.Item className="lookup-option" key={row.id} value={row}>
                  <span>{row.name}</span>{(row.code || optionDetail) && <small>{[row.code, optionDetail?.(row)].filter(Boolean).join(" · ")}</small>}
                </Autocomplete.Item>}
              </Autocomplete.List>
            </Autocomplete.Popup>
          </Autocomplete.Positioner>
        </Autocomplete.Portal>
      </Autocomplete.Root>
    </div>;
  }
  const canClear = Boolean(clearable && !required && !triggerLabel && value);
  const input = <Combobox.InputGroup className={[wrapSelected && selection ? "lookup-control has-selection" : "lookup-control", canClear ? "has-clear" : ""].filter(Boolean).join(" ")}>
    <Combobox.Input id={inputId} aria-label={label} placeholder={placeholder} className="lookup-input" type="text" title={selection} />
    {wrapSelected && selection && <span key={selection} className="lookup-selection" aria-hidden="true">{selection}</span>}
    {canClear && <Combobox.Clear className="lookup-clear" aria-label={`Hapus ${label}`}><X aria-hidden="true" /></Combobox.Clear>}
  </Combobox.InputGroup>;
  return <div ref={lookupRef} className={`lookup${className ? ` ${className}` : ""}`}>
    {showLabel && (triggerLabel ? <span>{label}{required && <span aria-hidden="true"> *</span>}</span> : <label htmlFor={inputId}>{label}{required && <span aria-hidden="true"> *</span>}</label>)}
    <Combobox.Root items={items} value={value || null} onValueChange={(next) => set(next || "")} filter={matchesLookup} required={required} autoHighlight>
      {triggerLabel ? <Combobox.Trigger type="button" className="product-picker-trigger" aria-label={triggerLabel}>{children}</Combobox.Trigger> : input}
      <Combobox.Portal container={portalContainer}>
        <Combobox.Positioner className="lookup-positioner" sideOffset={4} align="start">
          <Combobox.Popup className={triggerLabel ? "lookup-options lookup-options-search" : "lookup-options"} aria-label={triggerLabel ? "Daftar produk" : undefined}>
            {triggerLabel && input}
            <Combobox.Empty className="lookup-empty">Tidak ada pilihan yang sesuai.</Combobox.Empty>
            <Combobox.List className="lookup-list" aria-label={label}>
              {(row) => <Combobox.Item className="lookup-option" key={row.id} value={row.id}>
                <span>{row.name}</span>{(row.code || optionDetail) && <small>{[row.code, optionDetail?.(row)].filter(Boolean).join(" · ")}</small>}
              </Combobox.Item>}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
      </Combobox.Root>
  </div>;
}

function lookupText(text) {
  return String(text || "").trim().toLowerCase();
}

function lookupLabel(row) {
  return row.code ? `${row.code} ${row.name}` : row.name;
}

function matchesLookup(row, text) {
  const typed = lookupText(text);
  return !typed || [row.name, row.code, lookupLabel(row)].some((value) => lookupText(value).includes(typed));
}

function Lines({ label, rows, products, qtyKey, set, stock, stockLimit, showLots = false, shelfMode = false, shelfCounts = {}, onShelfChange, onRemove }) {
  function update(index, patch) {
    set(rows.map((row, i) => i === index ? { ...row, ...patch } : row));
  }
  const stockText = stock ? (product) => `Sisa stok ${numbers.format(Math.max(0, stock.get(product.id) || 0))} unit` : undefined;
  return <div className="wide line-box" role="group" aria-label={label}>{rows.map((row, index) => {
    const product = products.find((item) => item.id === row.product_id);
    const limit = stockLimit && row.product_id ? stockLimit(row, index) : undefined;
    const detail = stockText && product ? stockText(product) : "";
    const shelfRaw = shelfCounts[index] ?? "";
    const shelfCalc = shelfMode && limit != null ? shelfCountSold(limit, shelfRaw) : null;
    const shelfHint = shelfCalc?.overflow
      ? "Melebihi stok tercatat"
      : shelfCalc?.valid
        ? `Terjual: ${numbers.format(shelfCalc.sold)} unit`
        : limit != null
          ? `Stok tercatat ${numbers.format(limit)} unit`
          : undefined;
    return <div className="line" key={index}>
      <Lookup className="product-picker" label="Produk" showLabel={!product} value={row.product_id} set={(product_id) => update(index, product_id === row.product_id ? { product_id } : { product_id, purchase_price: undefined, selling_price: undefined })} options={products} optionDetail={stockText} placeholder="Cari produk" required
        triggerLabel={product ? `Ganti produk ${product.name}${detail ? `, ${detail}` : ""}` : undefined}>
        {product && <><span key={product.id} className="product-picker-name text-swap"><strong>{product.name}</strong>{(detail || (qtyKey === "quantity_sold" && product.selling_price)) && <small>{[detail, qtyKey === "quantity_sold" && product.selling_price ? `${money.format(product.selling_price)}/unit` : ""].filter(Boolean).join(" · ")}</small>}</span><span>Ganti</span></>}
      </Lookup>
      {shelfMode
        ? <Field label="Sisa di rak (unit)" type="number" min="0" max={limit} hint={shelfHint} value={shelfRaw} set={(value) => onShelfChange?.(index, value, limit ?? 0)} stepper stepperLabel={`sisa di rak ${product?.name || `baris ${index + 1}`}`} required />
        : <Field label="Jumlah (unit)" type="number" min="1" max={limit} hint={limit != null && (!stock || limit !== Math.max(0, stock.get(row.product_id) || 0)) ? `Bisa dicatat ${numbers.format(limit)} unit` : undefined} value={row[qtyKey]} set={(value) => update(index, { [qtyKey]: value })} stepper stepperLabel={`jumlah ${product?.name || `baris ${index + 1}`}`} required />}
      <button className="secondary icon-button line-remove-btn" type="button" aria-label={`Hapus ${product?.name || `baris ${index + 1}`}`} title="Hapus produk" disabled={rows.length === 1} onClick={() => onRemove ? onRemove(index) : set(rows.filter((_row, i) => i !== index))}><X aria-hidden="true" /></button>
      {showLots && <details className="wide lot-fields"><summary>Batch &amp; kedaluwarsa</summary><div className="summary-grid"><Field label="Nomor batch" spellCheck={false} value={row.lot_number || ""} set={(lot_number) => update(index, { lot_number })} /><Field label="Tanggal kedaluwarsa" type="date" value={row.expires_on || ""} set={(expires_on) => update(index, { expires_on })} /></div><p className="form-hint">Satu batch per produk.</p></details>}
    </div>;
  })}<button className="secondary" type="button" onClick={() => set([...rows, { product_id: "", [qtyKey]: shelfMode ? 0 : 1 }])}><Plus aria-hidden="true" />Tambah produk</button></div>;
}

function Actions({ editing, clear, actionLabel, back }) {
  function leave(action) { action?.(); returnToStart(); }
  return <div className="wide form-actions"><button type="submit">{actionLabel || (editing ? "Perbarui" : "Simpan")}</button>{editing && <button type="button" className="secondary" onClick={() => leave(clear)}>Batal ubah</button>}{!editing && back && <button type="button" className="secondary" title="Draf tetap tersimpan" onClick={() => leave(back)}>Kembali</button>}</div>;
}

function RowActions({ onEdit, onDelete, name = "catatan", deleteLabel = "Hapus" }) {
  return <div className="row-actions">
    <button type="button" className="secondary icon-button edit-action-btn" aria-label={`Ubah ${name}`} title={`Ubah ${name}`} onClick={onEdit}><Pencil aria-hidden="true" /></button>
    <DeleteButton onClick={onDelete} label={`${deleteLabel} ${name}`} />
  </div>;
}

function DeleteButton({ onClick, label = "Hapus" }) {
  return <button type="button" className="danger icon-button delete-action-btn" aria-label={label} title={label} onClick={onClick}><Trash2 aria-hidden="true" /></button>;
}

function Table({ headers, rows, render, className = "", mobileCards = true, resetKey = "", animateKey = resetKey, paginate = true }) {
  const [page, setPage] = useState(0);
  const pageSize = 25;
  const signature = resetKey + rows.map((row) => row.id || `${row.pharmacy_id}-${row.product_id}`).join("|");
  const [previousSignature, setPreviousSignature] = useState(signature);
  if (signature !== previousSignature) {
    setPreviousSignature(signature);
    setPage(0);
  }
  const lastPage = Math.max(0, Math.ceil(rows.length / pageSize) - 1);
  const currentPage = paginate ? Math.min(page, lastPage) : 0;
  const start = currentPage * pageSize;
  const classes = ["table-wrap", mobileCards && "mobile-cards", className].filter(Boolean).join(" ");
  const numericHeader = (header) => /\((?:[^()]*Rp(?:\/unit)?|unit)\)$/.test(header) || /^(Jumlah pengiriman|Laporan penjualan|Jumlah pembayaran)$/.test(header);
  return <>
    {paginate && rows.length > pageSize && <div className="list-pagination" role="group" aria-label="Navigasi halaman tabel"><span key={`${currentPage}:${rows.length}`} className="text-swap" role="status">{start + 1}–{Math.min(start + pageSize, rows.length)} dari {numbers.format(rows.length)} catatan</span><div><button type="button" className="secondary" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Sebelumnya</button><button type="button" className="secondary" disabled={currentPage === lastPage} onClick={() => setPage(currentPage + 1)}>Berikutnya</button></div></div>}
    <div className={classes} role="region" aria-label={`${headers.slice(0, 3).join(", ")} catatan`} tabIndex={0}><table role="table"><thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">#</th>{headers.map((header) => <th scope="col" role="columnheader" className={numericHeader(header) ? "numeric" : ""} key={header}>{header}</th>)}</tr></thead><tbody key={`${animateKey}:${currentPage}`} role="rowgroup">{rows.length ? (paginate ? rows.slice(start, start + pageSize) : rows).map((row, index) => <tr role="row" key={row.id || `${row.pharmacy_id}-${row.product_id}-${index}`}><td role="cell" data-label="#">{numbers.format(start + index + 1)}</td>{render(row).map((cell, cellIndex) => <td role="cell" className={numericHeader(headers[cellIndex]) ? "numeric" : ""} key={cellIndex} data-label={headers[cellIndex]}>{typeof cell === "number" ? numbers.format(cell) : cell}</td>)}</tr>) : <tr role="row"><td role="cell" colSpan={headers.length + 1} className="empty">Tidak ada catatan</td></tr>}</tbody></table></div>
  </>;
}

function Metric({ label, value, isStatus = false, icon: Icon, tone = "neutral", featured = false, caption, captionKey: explicitCaptionKey, delta = null, details = [], className = "", compact = false, disclosure }) {
  const detailContent = details.length > 0 && <div className="metric-details">{details.map((detail, idx) => <div className={`metric-detail tone-${detail.tone || "neutral"}`} style={{ "--i": Math.min(idx, 7) }} key={detail.label}><span>{detail.label}</span><strong><AnimatedValue value={detail.value} /></strong></div>)}</div>;
  const canExpand = Boolean(disclosure || (compact && detailContent));
  const formattedValue = typeof value === "number" ? numbers.format(value) : value;
  const captionKey = explicitCaptionKey ?? (typeof caption === "string" ? caption : undefined);
  const headline = <>
    <span className="metric-head">
      <span key={label} className="text-swap">{label}</span>
      {canExpand ? <ChevronDown aria-hidden="true" /> : Icon && <Icon aria-hidden="true" />}
    </span>
    {isStatus ? <span key={String(formattedValue)} className="metric-status">{formattedValue}</span> : <strong><AnimatedValue value={formattedValue} /></strong>}
    {delta && <span key={delta.text} className={`metric-delta tone-${delta.tone || "neutral"}`}>{delta.text}</span>}
    {caption && <small key={captionKey} className={typeof caption === "string" ? "metric-caption text-swap" : "metric-caption"}>{caption}</small>}
    {disclosure && <small key={disclosure.label} className="metric-caption text-swap">{disclosure.label}</small>}
  </>;
  return <article className={`metric tone-${tone}${featured ? " featured" : ""}${details.length ? " grouped" : ""}${className ? ` ${className}` : ""}`}>
    {canExpand ? <details className="metric-breakdown">
      <summary>{headline}</summary>
      {disclosure?.content}{detailContent}
    </details> : <>{headline}{detailContent}</>}
  </article>;
}

function MonthFilter({ filters, setFilters, allowAll = true }) {
  const inputId = useId();
  const activeMonth = filters.month || "";
  const prevMonthRef = useRef(activeMonth);
  const dirRef = useRef("");
  if (prevMonthRef.current !== activeMonth) {
    dirRef.current = typeof computeMonthDirection === "function"
      ? computeMonthDirection(prevMonthRef.current, activeMonth)
      : (!activeMonth ? "reset" : !prevMonthRef.current || activeMonth > prevMonthRef.current ? "next" : "prev");
    prevMonthRef.current = activeMonth;
  }
  const dir = dirRef.current;
  const labelText = activeMonth ? dashboardMonthLabel(activeMonth) : "Semua bulan";
  const shortLabelText = activeMonth ? dashboardMonthLabel(activeMonth, "medium") : "Semua";
  const stepMonth = (delta) => {
    const base = activeMonth || today().slice(0, 7);
    const next = shiftMonth(base, delta);
    if (next) setFilters({ ...filters, month: next, startDate: "", endDate: "" });
  };
  return <div className="month-filter">
    <div className="month-filter-head">
      <label htmlFor={inputId}>Bulan</label>
      {allowAll && activeMonth && <button type="button" className="text-link month-clear-btn" aria-label="Tampilkan semua bulan" onClick={() => setFilters({ ...filters, month: "", startDate: "", endDate: "" })}>Semua</button>}
    </div>
    <div className="month-stepper">
      <button type="button" className="month-stepper-btn" data-step-dir="prev" aria-label="Bulan sebelumnya" onClick={() => stepMonth(-1)}><ChevronLeft aria-hidden="true" /></button>
      <div className="month-picker-display">
        <span key={`full:${activeMonth}`} data-dir={dir || undefined} className="month-picker-label month-picker-label-full" aria-hidden="true">{labelText}</span>
        <span key={`short:${activeMonth}`} data-dir={dir || undefined} className="month-picker-label month-picker-label-short" aria-hidden="true">{shortLabelText}</span>
        <input id={inputId} name="month" className="month-picker-native" aria-label="Bulan" type="month" value={activeMonth} onClick={(event) => { try { event.currentTarget.showPicker?.(); } catch {} }} onChange={(event) => setFilters({ ...filters, month: event.target.value, startDate: "", endDate: "" })} />
      </div>
      <button type="button" className="month-stepper-btn" data-step-dir="next" aria-label="Bulan berikutnya" onClick={() => stepMonth(1)}><ChevronRight aria-hidden="true" /></button>
    </div>
  </div>;
}

function ItemList({ items }) {
  return <div className="item-list">{items.map((item, index) => <span key={`${index}-${item}`}><b>{index + 1}</b>{item}</span>)}</div>;
}

function deliveryItemsForBatch(data, batchId) {
  return data.deliveryItems
    .filter((item) => item.batch_id === batchId)
    .sort((a, b) => productName(data, a.product_id).localeCompare(productName(data, b.product_id)));
}

async function loadBusinessContext(user, businessId = "") {
  try {
    let memberships = await loadMemberships(user.id, businessId);
    if (!memberships?.length) {
      const claimedInvites = await acceptBusinessInvites(user, businessId);
      if (claimedInvites) {
        await sleep(250);
        memberships = await loadMemberships(user.id, businessId);
        if (!memberships?.length) {
          await sleep(750);
          memberships = await loadMemberships(user.id, businessId);
        }
      }
    }

    const membership = memberships?.[0];
    if (!membership) throw Object.assign(new Error("Minta pemilik usaha memeriksa akses Anda."), { code: "business_access_required" });

    const joined = Array.isArray(membership.businesses) ? membership.businesses[0] : membership.businesses;
    if (joined && joined.id === membership.business_id) {
      return { business: joined, role: membership.role };
    }

    const { data: business, error: businessError } = await supabase
      .from("businesses")
      .select("*")
      .eq("id", membership.business_id)
      .single();
    if (businessError) throw businessError;
    return { business, role: membership.role };
  } catch (error) {
    if (missingTeamSchema(error)) return { business: null, role: "owner" };
    throw error;
  }
}

async function createBusinessContext(user) {
  const { data: existing, error: lookupError } = await supabase.from("businesses").select("*").eq("owner_id", user.id).maybeSingle();
  if (lookupError) throw lookupError;
  let business = existing;
  if (!business) {
    const { data, error } = await supabase.from("businesses").upsert({ owner_id: user.id, name: "Usaha saya" }, { onConflict: "owner_id" }).select().single();
    if (error) throw error;
    business = data;
  }
  const { data: membership, error } = await supabase.from("business_members").upsert({ business_id: business.id, user_id: user.id, email: user.email || "", role: "owner" }, { onConflict: "business_id,user_id" }).select().single();
  if (error) throw error;
  return { business, role: membership.role };
}

async function loadMemberships(userId, businessId = "") {
  const runQuery = (columns) => {
    let query = supabase
      .from("business_members")
      .select(columns)
      .eq("user_id", userId);
    if (businessId) query = query.eq("business_id", businessId);
    return query.order("created_at", { ascending: false }).limit(1);
  };
  let { data, error } = await runQuery("*, businesses(*)");
  if (error && /relationship|foreign key|schema cache|does not exist/i.test(error.message || "")) {
    ({ data, error } = await runQuery("*"));
  }
  if (error) throw error;
  return data || [];
}

async function loadCurrentData(context, userId) {
  const businessId = context.business?.id;
  function currentRole(data) {
    if (!businessId) return context.role;
    const role = data.businessMembers.find((member) => member.business_id === businessId && member.user_id === userId)?.role;
    if (!["owner", "salesperson"].includes(role)) throw Object.assign(new Error("Minta pemilik usaha memeriksa akses Anda."), { code: "business_access_required" });
    return role;
  }
  let data = normalizeData(await loadAll(businessId, context.role));
  let role = currentRole(data);
  if (role === "owner" && context.role !== "owner") {
    data = normalizeData(await loadAll(businessId, "owner"));
    role = currentRole(data);
  }
  return { context: { ...context, role }, data: role === "owner" ? data : offlineDataForRole(data, role, userId) };
}

async function loadAll(businessId, role) {
  const ownerOnly = role === "owner";
  const [products, pharmacies, deliveryBatches, deliveryItems, salesReports, salesItems, inventoryReturns, payments, supplierPayments, expenses, businessMembers, stockCounts, monthlyReviews, pharmacyFollowups] = await Promise.all([
    select("products", businessId),
    select("pharmacies", businessId),
    select("delivery_batches", businessId),
    select("delivery_items", businessId),
    select("sales_reports", businessId),
    select("sales_items", businessId),
    select("inventory_returns", businessId),
    select("payments", businessId),
    ownerOnly ? select("supplier_payments", businessId) : Promise.resolve([]),
    ownerOnly ? select("expenses", businessId) : Promise.resolve([]),
    select("business_members", businessId),
    ownerOnly ? select("stock_counts", businessId) : Promise.resolve([]),
    ownerOnly ? select("monthly_reviews", businessId) : Promise.resolve([]),
    select("pharmacy_followups", businessId),
  ]);
  return {
    products,
    pharmacies,
    deliveryBatches,
    deliveryItems,
    salesReports,
    salesItems,
    inventoryReturns,
    payments,
    supplierPayments,
    expenses,
    businessMembers,
    businessInvites: [],
    auditLogs: [],
    stockCounts,
    monthlyReviews,
    pharmacyFollowups,
  };
}

async function loadTeamActivity(businessId) {
  const loadRecentAuditLogs = async () => {
    try {
      let query = supabase.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(100);
      if (businessId) query = query.eq("business_id", businessId);
      const { data, error } = await query;
      if (error) {
        if (missingAuditSchema(error)) return [];
        throw error;
      }
      return Array.isArray(data) ? data : [];
    } catch (error) {
      if (missingAuditSchema(error)) return [];
      throw error;
    }
  };
  const [businessInvites, auditLogs] = await Promise.all([
    selectOptional("business_invites", businessId, missingInviteSchema),
    loadRecentAuditLogs(),
  ]);
  return { businessInvites, auditLogs };
}

async function acceptBusinessInvites(user, onlyBusinessId = "") {
  const email = user.email?.trim().toLowerCase();
  if (!email) return 0;
  let query = supabase.from("business_invites").select("*").eq("email", email);
  if (onlyBusinessId) query = query.eq("business_id", onlyBusinessId);
  const { data: invites, error } = await query;
  if (error) {
    if (missingInviteSchema(error)) return 0;
    throw error;
  }
  let accepted = 0;
  for (const invite of invites || []) {
    if (typeof supabase.rpc === "function") {
      const { error: rpcError } = await supabase.rpc("accept_business_invite", { p_invite_id: invite.id });
      if (!rpcError) {
        accepted += 1;
        continue;
      }
      const rpcMissing = ["42883", "PGRST202"].includes(rpcError.code) || /could not find the function|does not exist/i.test(rpcError.message || "");
      if (!rpcMissing) throw rpcError;
    }
    let { error: memberError } = await supabase
      .from("business_members")
      .upsert({ business_id: invite.business_id, user_id: user.id, email, role: invite.role, display_name: invite.display_name || "" }, { onConflict: "business_id,user_id" });
    if (missingEmailSchema(memberError)) {
      ({ error: memberError } = await supabase
        .from("business_members")
        .upsert({ business_id: invite.business_id, user_id: user.id, role: invite.role, display_name: invite.display_name || "" }, { onConflict: "business_id,user_id" }));
    }
    if (missingNameSchema(memberError)) {
      ({ error: memberError } = await supabase
        .from("business_members")
        .upsert({ business_id: invite.business_id, user_id: user.id, role: invite.role }, { onConflict: "business_id,user_id" }));
    }
    if (memberError) throw new Error("Undangan ditemukan, tetapi akses tim belum dapat dibuat. Jalankan supabase/schema.sql terbaru, lalu masuk kembali.");
    accepted += 1;
    const { error: deleteError } = await supabase.from("business_invites").delete().eq("id", invite.id);
    if (deleteError && !missingInviteSchema(deleteError)) throw deleteError;
  }
  return accepted;
}

const TABLE_ORDER_COLUMNS = {
  stock_counts: "id",
  monthly_reviews: "id",
  pharmacy_followups: "id",
  products: "id",
  pharmacies: "id",
  delivery_batches: "id",
  delivery_items: "id",
  sales_reports: "id",
  sales_items: "id",
  inventory_returns: "id",
  payments: "id",
  supplier_payments: "id",
  expenses: "id",
  business_members: "user_id",
  business_invites: "id",
  audit_logs: "id",
};

async function select(table, businessId) {
  const rows = [];
  const seen = new Set();
  const pageSize = 1000;
  const idColumn = TABLE_ORDER_COLUMNS[table];
  let total = null;
  if (!idColumn) throw new Error(`Urutan halaman untuk ${table} belum tersedia.`);
  for (let from = 0; ;) {
    let query = supabase.from(table).select("*", from === 0 ? { count: "exact" } : undefined).order("created_at").order(idColumn).range(from, from + pageSize - 1);
    if (businessId) query = query.eq("business_id", businessId);
    const { data, error, count } = await query;
    if (error) throw error;
    if (!Array.isArray(data)) throw new Error("Data yang diterima tidak lengkap. Perbarui lalu coba lagi.");
    if (from === 0 && Number.isSafeInteger(count) && count >= 0) total = count;
    if (!data.length) {
      if (total !== null && rows.length < total) throw new Error("Data belum lengkap. Perbarui lalu coba lagi.");
      return rows;
    }
    for (const row of data) {
      const id = row?.[idColumn];
      if (!id) throw new Error("Data yang diterima tidak lengkap. Perbarui lalu coba lagi.");
      const key = table === "business_members" ? `${row.business_id}:${id}` : id;
      if (seen.has(key)) throw new Error("Data halaman berulang. Perbarui lalu coba lagi.");
      seen.add(key);
    }
    rows.push(...data);
    if (total !== null && rows.length >= total && data.length < pageSize) return rows;
    from += data.length;
  }
}

async function selectOptional(table, businessId, isMissing) {
  try {
    return await select(table, businessId);
  } catch (error) {
    if (isMissing(error)) return [];
    throw error;
  }
}

async function saveTeamInvite(item) {
  if (!item.business_id) throw new Error("Konfigurasi tim belum siap. Jalankan supabase/schema.sql terbaru terlebih dahulu.");
  const email = item.email.trim().toLowerCase();
  if (!email) throw new Error("Email wajib diisi.");
  const { error } = await supabase
    .from("business_invites")
    .upsert({ business_id: item.business_id, email, role: item.role, display_name: item.display_name.trim(), invited_by: item.invited_by }, { onConflict: "business_id,email" });
  if (error) {
    if (missingInviteSchema(error)) throw new Error("Konfigurasi undangan belum tersedia. Jalankan supabase/schema.sql terbaru di SQL Editor Supabase, lalu muat ulang.");
    if (missingNameSchema(error)) throw new Error("Konfigurasi nama belum tersedia. Jalankan supabase/schema.sql terbaru di SQL Editor Supabase, lalu muat ulang.");
    throw error;
  }
}

async function saveTeamMemberName(member, display_name) {
  const { data: updated, error } = await supabase
    .from("business_members")
    .update({ display_name: display_name.trim() })
    .eq("business_id", member.business_id)
    .eq("user_id", member.user_id)
    .select("user_id");
  if (error) {
    if (missingNameSchema(error)) throw new Error("Konfigurasi nama belum tersedia. Jalankan supabase/schema.sql terbaru di SQL Editor Supabase, lalu muat ulang.");
    throw error;
  }
  if (!updated?.length) throw new Error("Nama anggota tidak dapat diperbarui. Periksa izin Anda lalu muat ulang.");
}

function mergeLines(lines, qtyKey) {
  const rows = new Map();
  for (const line of lines) {
    if (!line.product_id) continue;
    rows.set(line.product_id, {
      product_id: line.product_id,
      purchase_price: rows.get(line.product_id)?.purchase_price ?? line.purchase_price,
      selling_price: rows.get(line.product_id)?.selling_price ?? line.selling_price,
      [qtyKey]: Number(rows.get(line.product_id)?.[qtyKey] || 0) + Number(line[qtyKey] || 0),
    });
  }
  return [...rows.values()].filter((row) => row[qtyKey] > 0);
}

function remove(table, id, label = "record", run, confirmAction) {
  const execute = () => run(async () => {
    const { data: deleted, error } = await supabase.from(table).delete().eq("id", id).select("id");
    if (error) throw error;
    if (!deleted?.length) throw new Error("Catatan tidak ditemukan atau Anda tidak memiliki izin untuk menghapusnya.");
  }, `${displayName(label)} dihapus.`);
  if (confirmAction) return confirmAction({ title: `Hapus ${displayName(label)}`, message: `Hapus ${displayName(label)} ini?`, confirmLabel: "Hapus", onConfirm: execute });
  if (!confirm(`Hapus ${displayName(label)} ini?`)) return;
  return execute();
}

function removeTeamMember(member, currentUserId, run, confirmAction) {
  if (member.user_id === currentUserId) return;
  const execute = () => run(async () => {
    const { data: deleted, error } = await supabase
      .from("business_members")
      .delete()
      .eq("business_id", member.business_id)
      .eq("user_id", member.user_id)
      .select("user_id");
    if (error) throw error;
    if (!deleted?.length) throw new Error("Anggota tim tidak dapat dihapus. Pemilik utama tidak dapat dihapus atau Anda tidak memiliki izin.");
    const memberMail = member.email?.trim().toLowerCase();
    if (memberMail) {
      await supabase.from("business_invites").delete().eq("business_id", member.business_id).eq("email", memberMail).catch?.(() => {});
    }
  }, "Anggota tim dihapus.");
  if (confirmAction) return confirmAction({ title: "Hapus anggota tim", message: `Hapus ${memberName(member)} dari tim usaha ini?`, confirmLabel: "Hapus", onConfirm: execute });
  if (!confirm("Hapus anggota tim ini?")) return;
  return execute();
}

function voidRecord(kind, row, run, confirmAction) {
  const label = displayName(kind.replace("_", " "));
  const message = `Batalkan ${label} ${row.code || "ini"}? Catatan lama tetap tersimpan di riwayat.`;
  const execute = () => run(() => voidDocument(kind, row), "Catatan dibatalkan.");
  if (confirmAction) return confirmAction({ title: `Batalkan ${label}`, message, confirmLabel: "Batalkan catatan", onConfirm: execute });
  if (!confirm(message)) return;
  return execute();
}

function removeMaster(kind, row, run, confirmAction) {
  const label = displayName(kind);
  const execute = () => run(() => deleteMasterRecord(kind, row), `${label} dihapus.`);
  if (confirmAction) return confirmAction({ title: `Hapus ${label}`, message: `Hapus ${label} ${row.name}?`, confirmLabel: "Hapus", onConfirm: execute });
  if (!confirm(`Hapus ${label} ${row.name}?`)) return;
  return execute();
}

function blankProduct(data) {
  return { request_id: newRequestId(), code: makeCode("P", data.products), name: "", supplier_name: "", purchase_price: "", selling_price: "", notes: "" };
}

function blankPharmacy(data) {
  return { request_id: newRequestId(), code: makeCode("PH", data.pharmacies), name: "", address: "", contact_person: "", phone_number: "", notes: "" };
}

function blankDelivery(data, pharmacy_id = "") {
  return { request_id: newRequestId(), code: makeCode("DB", data.deliveryBatches), date: today(), pharmacy_id, notes: "", items: [{ product_id: "", quantity_sent: 1 }] };
}

function blankSale(data, pharmacy_id = "") {
  return { request_id: newRequestId(), code: makeCode("S", data.salesReports), date: today(), pharmacy_id, notes: "", items: [{ product_id: "", quantity_sold: 1 }] };
}

function blankInventoryReturn(data, pharmacy_id = "") {
  return { request_id: newRequestId(), code: makeCode("R", data.inventoryReturns), date: today(), pharmacy_id, product_id: "", quantity_returned: 1, reason: "", notes: "" };
}

function blankPayment(data, pharmacy_id = "") {
  return { request_id: newRequestId(), code: makeCode("PAY", data.payments), date: today(), pharmacy_id, amount_paid: "", notes: "" };
}

function blankExpense(data) {
  return { request_id: newRequestId(), code: makeCode("E", data.expenses), date: today(), category: "", amount: "", notes: "" };
}

function blankSupplierPayment(data) {
  return { request_id: newRequestId(), code: makeCode("SPAY", data.supplierPayments), date: today(), amount: "", supplier: "", reference: "", notes: "" };
}

function deliveryForEdit(data, batch) {
  return { ...batch, request_id: newRequestId(), items: deliveryItemsForBatch(data, batch.id).map((item) => ({ product_id: item.product_id, quantity_sent: item.quantity_sent, purchase_price: item.purchase_price, ...(item.lot_number != null || item.expires_on != null ? { lot_number: item.lot_number || "", expires_on: item.expires_on || "" } : {}) })) };
}

function saleForEdit(data, sale) {
  const report = data.salesReports.find((row) => row.id === sale.report_id) || {};
  return { ...report, request_id: newRequestId(), items: data.salesItems.filter((item) => item.report_id === sale.report_id).map((item) => ({ product_id: item.product_id, quantity_sold: item.quantity_sold, purchase_price: item.purchase_price, selling_price: item.selling_price })) };
}

function includes(row, query) {
  return !query || Object.values(row).join(" ").toLowerCase().includes(query.toLowerCase());
}

function byCode(a, b) {
  return byText(a.code, b.code);
}

function byName(a, b) {
  return byText(a.name, b.name);
}

function byText(a, b) {
  return String(a || "").localeCompare(String(b || ""), undefined, { numeric: true, sensitivity: "base" });
}

function creatorName(data, userId) {
  const member = data.businessMembers.find((row) => row.user_id === userId);
  return member ? memberName(member) : "Staf";
}

function dailySummaryRows(data, date) {
  const rows = new Map();
  const get = (userId) => {
    if (!rows.has(userId)) {
      const member = data.businessMembers.find((row) => row.user_id === userId) || {};
      rows.set(userId, { user_id: userId, role: member.role || "salesperson", name: memberName(member), deliveries: 0, sales: 0, sold: 0, payment_count: 0, payments: 0 });
    }
    return rows.get(userId);
  };
  data.businessMembers.filter((member) => member.role === "salesperson").forEach((member) => get(member.user_id));
  data.deliveryBatches.filter((row) => row.date === date).forEach((row) => get(row.owner_id).deliveries += 1);
  data.salesReports.filter((row) => row.date === date).forEach((report) => {
    const row = get(report.owner_id);
    row.sales += 1;
    row.sold += data.salesItems.filter((item) => item.report_id === report.id).reduce((total, item) => total + item.quantity_sold, 0);
  });
  data.payments.filter((row) => row.date === date).forEach((payment) => {
    const row = get(payment.owner_id);
    row.payment_count += 1;
    row.payments += Number(payment.amount_paid || 0);
  });
  return [...rows.values()].filter((row) => row.role === "salesperson").sort((a, b) => byText(a.name, b.name));
}

function memberName(member) {
  return member.display_name || (member.role === "owner" ? "Pemilik" : "Staf penjualan");
}

function memberEmail(member, currentUserId, currentUserEmail) {
  if (member.email) return member.email;
  if (member.user_id === currentUserId) return currentUserEmail || "Email belum tersimpan";
  return "Email belum tersimpan";
}

function saleCode(data, row) {
  return data.salesReports.find((report) => report.id === row.report_id)?.code || "";
}

function exportCsv(name, rows, keys, filters) {
  const headings = keys.map((key) => exportHeading(key, filters, name === "balance-report"));
  downloadFile(`${name}-${today()}.csv`, serializeCsv([headings, ...rows.map((row) => keys.map((key) => row[key] ?? ""))]), "text/csv;charset=utf-8");
}

function exportMonthlyReport(filters, summary, stockRows, moneyRows) {
  const month = reportPeriod(filters);
  const lines = [
    ["Laporan periode", month],
    ["Apotek", filters.pharmacyId ? moneyRows[0]?.pharmacy || "Apotek pilihan" : "Semua apotek"],
    ["Definisi", metricNotes(filters)],
    ["Ringkasan apotek", "Pendapatan penjualan mengikuti periode tagihan; pembayaran mengikuti periode pilihan; laba penjualan mengikuti periode aktivitas. Pembayaran dikurangi HPP belum dikurangi pengeluaran dan kerugian stok."],
    [],
    ["Ringkasan"],
    ["Metrik", "Nilai"],
    ...summary,
    [],
    ["Stok"],
    ["Apotek", "Produk", "Stok awal (unit)", "Dikirim (unit)", "Terjual (unit)", "Diretur (unit)", "Sisa stok (unit)", "Kerugian stok rusak/kedaluwarsa (Rp)"],
    ...stockRows.map((row) => [row.pharmacy, row.product, row.last_stock, row.sent, row.sold, row.returned, row.remaining, row.stock_loss]),
    [],
    ["Keuangan apotek"],
    ["Apotek", exportHeading("omzet", filters, true), "Pembayaran diterima (Rp)", balanceLabel(filters), "Nilai stok sebelum penjualan & retur (Rp)", "Nilai stok dikirim (harga beli, Rp)", "Laba penjualan (Rp)", "Pembayaran dikurangi HPP (Rp)"],
    ...moneyRows.map((row) => [row.pharmacy, row.omzet, row.paid, row.balance, row.modal, row.modal_delivered, row.profit, row.cash_earned]),
  ];
  downloadFile(`period-report-${filters.month || today()}.csv`, serializeCsv(lines), "text/csv;charset=utf-8");
}

function auditDetails(details, data = null) {
  if (!details || typeof details !== "object" || Array.isArray(details)) return "";
  const isPlain = (obj) => Boolean(obj && typeof obj === "object" && !Array.isArray(obj));
  const source = isPlain(details.after) ? details.after : isPlain(details.before) ? details.before : details;
  const ignored = new Set(["id", "business_id", "owner_id", "request_id", "document_id", "created_at", "updated_at", "voided_at", "voided_by", "checks", "summary", "source_hash"]);
  const moneyKeys = new Set(["amount", "amount_paid", "purchase_price", "selling_price"]);
  const parts = [];
  for (const [key, value] of Object.entries(source)) {
    if (ignored.has(key) || value == null) continue;
    if (typeof value === "string" && value.trim() === "") continue;
    if (key === "items" && Array.isArray(value)) {
      parts.push(`Jumlah jenis produk: ${numbers.format(value.length)}`);
      continue;
    }
    if (typeof value === "object") continue;
    let formatted = value;
    if (key === "pharmacy_id" && data) formatted = pharmacyName(data, value);
    else if (key === "product_id" && data) formatted = productName(data, value);
    else if (moneyKeys.has(key) && String(value).trim() !== "" && Number.isFinite(Number(value))) formatted = money.format(Number(value));
    else if (["date", "next_followup", "due_date"].includes(key)) formatted = formatDisplayDate(value);
    else if (["reason", "role", "category"].includes(key)) formatted = displayName(value);
    parts.push(`${displayName(key)}: ${formatted}`);
  }
  return parts.join(" · ");
}

function downloadFile(filename, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

const toastTimers = new WeakMap();
let toastSeq = 0;

function toast(setMessage, text) {
  if (typeof clearTimeout === "function") clearTimeout(toastTimers.get(setMessage));
  const id = ++toastSeq;
  setMessage({ id, text });
  if (typeof setTimeout === "function") {
    toastTimers.set(setMessage, setTimeout(() => {
      toastTimers.delete(setMessage);
      setMessage((current) => (typeof current === "object" && current !== null && current.id === id) ? "" : current);
    }, 3500));
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function friendlySupabaseError(error) {
  const text = error?.message || String(error);
  const messages = {
    invalid_credentials: "Email atau kata sandi tidak sesuai.",
    email_not_confirmed: "Email belum dikonfirmasi. Periksa kotak masuk Anda.",
    user_already_exists: "Email ini sudah terdaftar. Silakan masuk.",
    weak_password: "Kata sandi terlalu lemah. Gunakan kata sandi yang lebih kuat.",
    over_request_rate_limit: "Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.",
    over_email_send_rate_limit: "Email terlalu sering diminta. Tunggu sebentar lalu coba lagi.",
  };
  if (messages[error?.code]) return messages[error.code];
  if (/invalid login credentials/i.test(text)) return messages.invalid_credentials;
  if (/email not confirmed/i.test(text)) return messages.email_not_confirmed;
  if (/failed to fetch|networkerror|network request failed/i.test(text)) return "Koneksi gagal. Periksa jaringan lalu coba lagi.";
  if (/batch number or expiry date is invalid/i.test(text)) return "Nomor batch terlalu panjang atau tanggal kedaluwarsa tidak valid.";
  if (/separate delivery for different batches/i.test(text)) return "Satu produk dengan batch berbeda perlu dicatat pada pengiriman terpisah.";
  if (/confirm costs, expenses and stock/i.test(text)) return "Konfirmasikan pemeriksaan harga beli, pengeluaran, dan stok dahulu.";
  if (/review a completed calendar month/i.test(text)) return "Review hanya dapat dilakukan untuk bulan yang sudah selesai.";
  if (/nonnegative whole-number count/i.test(text)) return "Isi tanggal hitung yang sudah terjadi dan jumlah fisik berupa bilangan bulat nol atau lebih.";
  if (/does not belong to this business/i.test(text)) return "Produk atau apotek tidak termasuk dalam usaha ini.";
  if (/stock would become negative on the transaction date/i.test(text)) return "Transaksi membuat stok negatif pada tanggal tersebut. Periksa tanggal dan jumlah.";
  if (/owner access required|do not have access to this business|not permitted for this business|authentication required/i.test(text)) return "Anda tidak memiliki izin untuk tindakan ini.";
  if (/request identifier.*different payload|request identifier.*different operation/i.test(text)) return "Permintaan ini sudah digunakan untuk data yang berbeda. Muat ulang lalu coba lagi.";
  if (/product is already used and cannot be deleted/i.test(text)) return "Produk sudah dipakai dalam transaksi dan tidak dapat dihapus.";
  if (/pharmacy is already used and cannot be deleted/i.test(text)) return "Apotek sudah memiliki riwayat transaksi dan tidak dapat dihapus.";
  if (error?.code === "23503" || /violates foreign key constraint/i.test(text)) return "Data ini masih dipakai oleh catatan lain (seperti pemeriksaan stok atau jadwal penagihan) dan tidak dapat dihapus.";
  if (/amount must be greater than zero/i.test(text)) return "Nominal harus lebih dari nol.";
  if (/every product line needs a positive whole-number quantity/i.test(text)) return "Setiap baris produk harus memiliki jumlah bilangan bulat lebih dari nol.";
  if (/date and product lines are required/i.test(text)) return "Tanggal dan minimal satu baris produk wajib diisi.";
  if (/return quantity must be a positive whole number/i.test(text)) return "Jumlah retur harus berupa bilangan bulat lebih dari nol.";
  if (/return reason is invalid/i.test(text)) return "Alasan retur tidak valid. Pilih Rusak atau Kedaluwarsa.";
  if (/return date is required|record date is required/i.test(text)) return "Tanggal transaksi wajib diisi.";
  if (/expense category is required/i.test(text)) return "Kategori pengeluaran wajib dipilih.";
  if (/supplier is required/i.test(text)) return "Nama pemasok wajib diisi.";
  if (/prices must be valid non-negative values/i.test(text)) return "Harga beli dan harga jual harus berupa angka nol atau lebih.";
  if (/master record is invalid/i.test(text)) return "Nama data wajib diisi.";
  if (/voided documents cannot be edited/i.test(text)) return "Catatan yang sudah dibatalkan tidak dapat diubah.";
  if (/primary business owner cannot be/i.test(text)) return "Pemilik utama usaha tidak dapat dihapus atau diturunkan perannya.";
  if (/invite not found|invite does not match/i.test(text)) return "Undangan tidak ditemukan atau tidak cocok dengan akun Anda.";
  if (/(delivery|sale|money record|master record|document) was not found/i.test(text)) return "Catatan tidak ditemukan atau sudah dihapus. Muat ulang halaman.";
  const returnLimit = text.match(/^Only ([\d.-]+) item\(s\) are available to return\./);
  if (returnLimit) return `Hanya ${returnLimit[1]} unit yang tersedia untuk diretur.`;
  if (/not found|does not exist|Could not find/i.test(text)) {
    return `Konfigurasi data belum tersedia. Jalankan supabase/schema.sql di SQL Editor Supabase, lalu muat ulang. Rincian: ${text}`;
  }
  return text;
}

function isMissingSchemaError(error, pattern) {
  if (!error) return false;
  const code = String(error?.code || "");
  const text = String(error?.message || error || "");
  const missingCode = ["42P01", "42703", "PGRST204", "PGRST205", "PGRST200"].includes(code);
  const missingMessage = /does not exist|could not find|schema cache/i.test(text);
  return (missingCode || missingMessage) && pattern.test(text);
}

function missingTeamSchema(error) {
  return isMissingSchemaError(error, /businesses|business_members|business_id/i);
}

function missingInviteSchema(error) {
  return isMissingSchemaError(error, /business_invites/i);
}

function missingNameSchema(error) {
  return isMissingSchemaError(error, /display_name/i);
}

function missingEmailSchema(error) {
  return isMissingSchemaError(error, /\bemail\b/i);
}

function missingAuditSchema(error) {
  return isMissingSchemaError(error, /audit_logs/i);
}

createRoot(document.getElementById("root")).render(<App />);
if (import.meta.env?.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => { navigator.serviceWorker.register("/sw.js").catch(() => { /* Online entry and form drafts remain available if app-shell caching is blocked. */ }); });
}
