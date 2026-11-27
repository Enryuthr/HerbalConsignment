import { displayName } from "./locale.js";
import { reportPeriod, metricPeriod, metricNotes, metricNoteItems, exportHeading, balanceLabel } from "./metricLabels.js";
import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { Combobox } from "@base-ui/react/combobox";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import {
  BarChart3,
  Building2,
  CircleDollarSign,
  ClipboardList,
  Copy,
  LayoutDashboard,
  Leaf,
  LogOut,
  Menu,
  Moon,
  Package,
  Pencil,
  Plus,
  ReceiptText,
  Save,
  Sun,
  Trash2,
  Truck,
  Users,
  WalletCards,
  X,
} from "lucide-react";
import { hasSupabaseConfig, supabase } from "./supabase.js";
import { deleteMasterRecord, pendingWrites, setWriteContext, saveDelivery, saveInventoryReturn, saveMasterRecord, saveMoneyRecord, saveSale, voidDocument } from "./data.js";
import { queuedDraft } from "./outbox.js";
import { clearOfflineSnapshot, loadOfflineSnapshot, offlineDataForRole, saveOfflineSnapshot } from "./offlineSnapshot.js";
import { DailyHome, OwnerControls, CollectionsPage, SaveConfirmation } from "./BusinessTools.jsx";
import { recentPharmacies, rememberPharmacy, stepQuantity, receiptReference, confirmedReceipt, lastDeliveryTemplate } from "./dailyWorkflow.js";
import { createAppNavigation, returnToStart } from "./navigation.js";
import { serializeCsv } from "./csv.js";
import {
  pharmacyStock,
  balanceReportRows,
  dashboardOverview,
  deliveries,
  emptyData,
  financeCashbookRows,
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
import PharmacyDetail from "./PharmacyDetail.jsx";
import { DashboardTrend, DashboardRanking, dashboardMonthLabel } from "./DashboardCharts.jsx";

const THEME_KEY = "herbal_theme";
const FormDraftScope = React.createContext("");
const PageVisibility = React.createContext(true);
const digitsOnly = (value) => String(value ?? "").replace(/\D/g, "");
const newRequestId = () => globalThis.crypto?.randomUUID?.() || "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
  const value = Math.random() * 16 | 0;
  return (char === "x" ? value : (value & 3) | 8).toString(16);
});
const APP_VERSION = "2026-11-27.1";
const money = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
const numbers = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });
const ownerTabs = ["Start", "Dashboard", "Products", "Pharmacies", "Inventory", "Movements", "Deliveries", "Sales", "Returns", "Payments", "Collections", "SupplierPayments", "Expenses", "Finance", "Reports", "Controls", "Team", "Audit"];
const salespersonTabs = ["Start", "Inventory", "Movements", "Deliveries", "Sales", "Returns", "Payments", "Collections"];
const primaryTabs = ["Start", "Deliveries", "Sales", "Payments"];
const primaryTabLabel = (tab) => ({ Start: "Mulai", Deliveries: "Pengiriman", Sales: "Penjualan", Payments: "Pembayaran", Inventory: "Stok" }[tab] || displayName(tab));
const mobileTabLabels = { Deliveries: "Kirim", Sales: "Jual", Payments: "Bayar" };
const navGroups = [
  { label: "Ringkasan", tabs: ["Start", "Dashboard"] },
  { label: "Data utama", tabs: ["Products", "Pharmacies"] },
  { label: "Transaksi", tabs: ["Inventory", "Movements", "Deliveries", "Sales", "Returns"] },
  { label: "Finance", tabs: ["Payments", "Collections", "SupplierPayments", "Expenses", "Finance", "Reports"] },
  { label: "Administrasi", tabs: ["Controls", "Team", "Audit"] },
];
const tabIcons = {
  Start: Building2,
  Collections: WalletCards,
  Controls: ClipboardList,
  Dashboard: LayoutDashboard,
  Products: Package,
  Pharmacies: Building2,
  Inventory: Package,
  Movements: ClipboardList,
  Deliveries: Truck,
  Sales: CircleDollarSign,
  Returns: Package,
  Payments: WalletCards,
  SupplierPayments: WalletCards,
  Expenses: ReceiptText,
  Finance: WalletCards,
  Reports: BarChart3,
  Team: Users,
  Audit: ClipboardList,
};
const movementTypeOptions = [{ id: "all", name: "Semua mutasi" }, ...["Delivery", "Sale", "Return"].map((name) => ({ id: name, name: displayName(name) }))];
const inventoryReturnReasonOptions = [{ id: "damaged", name: "Rusak" }, { id: "expired", name: "Kedaluwarsa" }];
const inventoryStatusOptions = [{ id: "all", name: "Semua status" }, { id: "empty", name: "Habis" }, { id: "low", name: "Menipis" }, { id: "available", name: "Tersedia" }];
const inventorySortOptions = [{ id: "lowest", name: "Jumlah terendah" }, { id: "highest", name: "Jumlah tertinggi" }];
const expenseCategoryOptions = ["Gasoline", "Hospitality", "Food & Drink"].map((name) => ({ id: name, name: displayName(name) }));
const teamRoleOptions = [{ id: "salesperson", name: "Staf penjualan" }, { id: "owner", name: "Pemilik" }];
const sharedUi = { Table, Lookup, Field, FormGrid, Actions, useFormDraft, newRequestId, downloadFile };

function App() {
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [theme, setTheme] = useState(initialTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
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

  const toggleTheme = () => setTheme((value) => value === "dark" ? "light" : "dark");

  if (!hasSupabaseConfig) return <SetupMissing theme={theme} toggleTheme={toggleTheme} />;
  if (!authReady) return <ShellMessage title="Memuat" text="Memeriksa akun..." theme={theme} toggleTheme={toggleTheme} />;
  if (!session) return <AuthScreen theme={theme} toggleTheme={toggleTheme} />;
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
  const activeTab = route.get("page") || "Start";
  const detailPharmacyId = route.get("pharmacy") || "";
  function navigate(tab, pharmacyId = "") {
    const next = new URLSearchParams({ page: tab });
    if (pharmacyId) next.set("pharmacy", pharmacyId);
    navigation.current.go(next);
    setRoute(next);
  }
  const setActiveTab = (tab) => navigate(tab);
  const openPharmacy = (id) => navigate(role === "salesperson" ? activeTab : "Pharmacies", id);
  useEffect(() => {
    const syncRoute = () => setRoute(navigation.current.read());
    const goHome = () => navigate("Start");
    const openDialog = () => navigation.current.openDialog();
    window.addEventListener("hashchange", syncRoute);
    window.addEventListener("popstate", syncRoute);
    window.addEventListener("herbal-go-home", goHome);
    window.addEventListener("herbal-dialog-open", openDialog);
    return () => { window.removeEventListener("hashchange", syncRoute); window.removeEventListener("popstate", syncRoute); window.removeEventListener("herbal-go-home", goHome); window.removeEventListener("herbal-dialog-open", openDialog); };
  }, []);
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
  const [reportFilters, setReportFilters] = useState(() => ({ month: today().slice(0, 7), pharmacyId: "", startDate: "", endDate: "" }));
  const [quickPharmacyId, setQuickPharmacyId] = useState("");
  const [recentPharmacyIds, setRecentPharmacyIds] = useState([]);
  const [quickAction, setQuickAction] = useState({ tab: "", key: 0 });
  const [connectionOnline, setConnectionOnline] = useState(() => navigator.onLine !== false);
  const [cachedAt, setCachedAt] = useState(0);
  const [dataReady, setDataReady] = useState(false);
  const [writeNotice, setWriteNotice] = useState(null);
  const [pendingEntries, setPendingEntries] = useState([]);
  const [pendingError, setPendingError] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [pharmacyPreferenceScope, setPharmacyPreferenceScope] = useState("");
  const loadedData = useRef(false);
  const contextRef = useRef(null);
  const refreshSerial = useRef(0);
  const refreshing = useRef(false);
  const ownerVisibleTabs = business?.id ? ownerTabs : ownerTabs.filter((tab) => tab !== "Team");
  const visibleTabs = role ? (role === "salesperson" ? salespersonTabs : ownerVisibleTabs) : [];
  const isOwner = role === "owner";
  const writeScope = business?.id ? `${user.id}:${business.id}` : "";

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
      contextRef.current = checkedContext;
      setBusiness(checkedContext.business);
      setRole(checkedContext.role);
      setData(nextData);
      setWriteNotice((current) => current?.awaitingRefresh && Date.parse(current.receipt?.savedAt) <= startedAt ? { ...current, awaitingRefresh: false } : current);
      setWriteContext(user.id, checkedContext.business?.id);
      setCachedAt(0);
      loadedData.current = true;
      setDataReady(true);
      setLoadError("");
      setMessage("");
      if (cachedContext?.role === "owner" && checkedContext.role === "salesperson") toast(setMessage, "Akses berubah. Hanya pemilik yang dapat mengubah catatan.");
      void saveOfflineSnapshot(user.id, checkedContext, nextData);
      return nextData;
    } catch (error) {
      if (serial !== refreshSerial.current) return;
      if (error?.code === "business_access_required") {
        contextRef.current = { ...contextRef.current, accessDenied: true };
        setAccessRequired(true); setDataReady(false); loadedData.current = false;
        setBusiness(null); setRole(""); setData(emptyData()); setCachedAt(0); setWriteNotice(null);
        setQuickAction({ tab: "", key: 0 }); setQuickPharmacyId(""); setRecentPharmacyIds([]); setPharmacyPreferenceScope("");
        setFilters((current) => ({ ...current, pharmacyId: "", productId: "" }));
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
    setData(emptyData());
    setBusiness(null);
    setRole("");
    setQuickPharmacyId(""); setRecentPharmacyIds([]); setPharmacyPreferenceScope(""); setWriteNotice(null);
    setWriteContext("", "");
    loadedData.current = false; setDataReady(false); setCachedAt(0);
    contextRef.current = null;
    refresh();
    const sync = () => refresh({ quiet: true });
    window.addEventListener("focus", sync);
    const timer = setInterval(() => {
      if (!document.hidden) sync();
    }, 30000);
    return () => {
      refreshSerial.current++;
      setWriteContext("", "");
      window.removeEventListener("focus", sync);
      clearInterval(timer);
    };
  }, [user.id]);

  useEffect(() => {
    setWriteNotice(null);
    if (!writeScope || !dataReady) return;
    try {
      const saved = localStorage.getItem(`herbal_last_pharmacy:${writeScope}`);
      setQuickPharmacyId(saved && data.pharmacies.some((row) => row.id === saved) ? saved : "");
      setRecentPharmacyIds(recentPharmacies(localStorage.getItem(`herbal_recent_pharmacies:${writeScope}`), saved, data.pharmacies));
    } catch { /* Remembering the pharmacy is optional when storage is blocked. */ }
    setPharmacyPreferenceScope(writeScope);
  }, [writeScope, dataReady]);

  useEffect(() => {
    if (writeScope && pharmacyPreferenceScope === writeScope && quickPharmacyId && data.pharmacies.some((row) => row.id === quickPharmacyId)) { try { localStorage.setItem(`herbal_last_pharmacy:${writeScope}`, quickPharmacyId); } catch {} }
  }, [writeScope, pharmacyPreferenceScope, quickPharmacyId]);

  useEffect(() => {
    let active = true;
    function update() {
      try { const rows = pendingWrites.entries(writeScope); if (active) { setPendingEntries(rows); setPendingError(""); } }
      catch (error) { if (active) { setPendingEntries([]); setPendingError(error.message); } }
    }
    async function reconnect() {
      setConnectionOnline(navigator.onLine !== false);
      if (!writeScope || navigator.onLine === false) return;
      setSyncing(true);
      try { const saved = await pendingWrites.flush(writeScope); if (active && saved) { setWriteNotice({ state: "saved", text: `${saved} catatan antrean tersimpan di server.`, receipt: confirmedReceipt(pendingWrites.lastConfirmed(writeScope)), awaitingRefresh: true }); await refresh({ quiet: true }); } }
      catch (error) { if (active) setPendingError(error.message); }
      finally { if (active) { setSyncing(false); update(); } }
    }
    update(); void reconnect();
    window.addEventListener("herbal-pending-change", update);
    window.addEventListener("storage", update);
    window.addEventListener("online", reconnect);
    window.addEventListener("offline", reconnect);
    window.addEventListener("focus", reconnect);
    const timer = setInterval(reconnect, 30000);
    return () => { active = false; clearInterval(timer); window.removeEventListener("herbal-pending-change", update); window.removeEventListener("storage", update); window.removeEventListener("online", reconnect); window.removeEventListener("offline", reconnect); window.removeEventListener("focus", reconnect); };
  }, [writeScope]);

  useEffect(() => {
    if (visibleTabs.length && !visibleTabs.includes(activeTab)) setActiveTab(visibleTabs[0]);
  }, [activeTab, visibleTabs.join("|")]);

  const hasData = Object.entries(data).some(([key, rows]) => key !== "businessMembers" && rows.length);

  async function run(action, success = "Tersimpan.", context = {}) {
    setWriteNotice(null);
    setMessage("");
    try {
      const value = await action();
      if (value?.queued) {
        setWriteNotice({ state: "pending", text: "Tersimpan di HP. Menunggu koneksi; belum masuk laporan." });
        return { ok: true, queued: true, value };
      }
      const refreshed = await refresh();
      setWriteNotice({ state: "saved", text: `${success} ${value?.code || ""}`, pharmacyId: context.pharmacyId, receipt: receiptReference(context.receiptKind, value, { requestId: context.requestId, businessId: business?.id }), awaitingRefresh: !refreshed });
      toast(setMessage, success);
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

  function openQuick(tab, pharmacyId = quickPharmacyId, repair = null) {
    choosePharmacy(pharmacyId);
    setActiveTab(tab);
    setQuickAction({ tab, key: Date.now(), repair });
  }

  function editReceipt(receipt) {
    if (!isOwner) return;
    const tab = receipt.kind === "delivery" ? "Deliveries" : receipt.kind === "sale" ? "Sales" : "Payments";
    choosePharmacy(receipt.pharmacyId);
    setActiveTab(tab);
    setQuickAction({ tab, key: Date.now(), editId: receipt.id });
  }

  async function retryPending() {
    setSyncing(true);
    try { const saved = await pendingWrites.flush(writeScope, { retryFailed: true }); if (saved) { setWriteNotice({ state: "saved", text: `${saved} catatan antrean tersimpan di server.`, receipt: confirmedReceipt(pendingWrites.lastConfirmed(writeScope)), awaitingRefresh: true }); await refresh({ quiet: true }); } }
    catch (error) { setPendingError(error.message); }
    finally { setSyncing(false); }
  }

  function repairPending(entry) {
    try {
      const draft = queuedDraft(entry);
      openQuick(draft.tab, draft.form.pharmacy_id, draft);
    } catch (error) { setPendingError(error.message); }
  }

  return (
    <FormDraftScope.Provider value={`${user.id}:${business?.id || "personal"}`}><div className="app">
      <a className="skip-link" href="#workspace" onClick={(event) => { event.preventDefault(); document.getElementById("workspace")?.focus(); }}>Langsung ke area kerja</a>
      <AppSidebar user={user} tabs={visibleTabs} activeTab={activeTab} setActiveTab={setActiveTab} />
      <main className="content" id="workspace" tabIndex={-1}>
        <Topbar activeTab={activeTab} loading={loading} loadError={loadError} hasData={hasData} message={message} theme={theme} toggleTheme={toggleTheme} offline={!connectionOnline} />
        {(!connectionOnline || cachedAt > 0) && <section className="connection-banner" role="status"><strong>{connectionOnline ? "Menampilkan salinan terakhir di HP" : "Tidak terhubung ke internet"}</strong><span>{cachedAt ? `Salinan dari ${new Date(cachedAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })}. ` : ""}Pengiriman, penjualan, dan pembayaran baru dapat masuk antrean. Angka stok dan laporan belum memasukkan antrean.</span></section>}
        {writeNotice && <SaveConfirmation notice={writeNotice} data={data} canEdit={isOwner && connectionOnline && !loading && !loadError && !cachedAt} onEdit={editReceipt} onClose={() => setWriteNotice(null)} />}
        {(pendingEntries.length > 0 || pendingError) && <section className="panel pending-panel" aria-label="Antrean penyimpanan"><div className="section-head"><h3>Antrean: {pendingError ? "perlu diperiksa" : `${pendingEntries.length} catatan`}</h3><button type="button" className="secondary" disabled={syncing || !connectionOnline} onClick={retryPending}>{syncing ? "Sedang mengirim…" : "Kirim ulang dengan aman"}</button></div><p>Catatan di sini belum dikonfirmasi tersimpan di server. Harga dan stok akhir diperiksa saat dikirim. Jangan catat ulang transaksi yang sama.</p>{pendingError && <p role="alert">{pendingError}</p>}<ul>{pendingEntries.map((entry) => <li key={entry.id}><span><strong>{entry.name === "save_sale" ? "Penjualan" : entry.name === "save_money_record" ? "Pembayaran" : entry.name === "save_delivery" ? "Pengiriman" : "Retur"} · {entry.args.p_document.date}</strong><small>{pharmacyName(data, entry.args.p_document.pharmacy_id)} · {entry.status === "failed" ? "Perlu diperbaiki" : "Menunggu konfirmasi"}{entry.error ? `: ${friendlySupabaseError({ message: entry.error })}` : ""}</small></span>{entry.status === "failed" && <button type="button" className="secondary" disabled={syncing} onClick={() => repairPending(entry)}>Buka untuk perbaiki</button>}</li>)}</ul></section>}
        {loadError && (connectionOnline || !dataReady) && <section className={`error-panel${accessRequired ? " access-required" : ""}`} role="alert"><strong>{accessRequired ? "Akses usaha belum tersedia." : "Data belum berhasil diperbarui."}</strong><span>{loadError}</span><button className="secondary" disabled={creatingBusiness || loading} onClick={() => refresh()}>Coba lagi</button>{accessRequired && <button disabled={creatingBusiness || loading || !connectionOnline} onClick={createOwnBusiness}>{creatingBusiness ? "Menyiapkan usaha…" : "Buat usaha sendiri"}</button>}</section>}
        {loading && !role && <section className="panel" role="status">Memuat area kerja…</section>}
        {role && <TabPage active={activeTab === "Start"}><DailyHome data={data} pharmacyId={quickPharmacyId} setPharmacyId={choosePharmacy} recentIds={recentPharmacyIds} openQuick={openQuick} openPharmacy={openPharmacy} navigate={setActiveTab} ui={sharedUi} loading={!dataReady} /></TabPage>}
        {role === "salesperson" && detailPharmacyId && <Dialog title="Detail apotek" open onClose={() => navigate(activeTab)}><PharmacyDetail data={data} pharmacyId={detailPharmacyId} openQuick={openQuick} Table={Table} Metric={Metric} /></Dialog>}
        {role && <TabPage active={activeTab === "Collections"}>{activeTab === "Collections" && <CollectionsPage data={data} businessId={business?.id} run={run} ui={sharedUi} openQuick={openQuick} businessName={business?.name} fresh={!loadError && !loading && !cachedAt} />}</TabPage>}
        {isOwner && <TabPage active={activeTab === "Controls"}>{activeTab === "Controls" && <OwnerControls data={data} businessId={business?.id} run={run} ui={sharedUi} fresh={!loadError && !loading && !cachedAt} openPharmacy={openPharmacy} />}</TabPage>}
        {isOwner && <TabPage active={activeTab === "Dashboard"}><Dashboard data={data} filters={filters} setFilters={setFilters} loading={loading && !dataReady} loadError={dataReady ? "" : loadError} openQuick={openQuick} openPharmacy={openPharmacy} /></TabPage>}
        {isOwner && <TabPage active={activeTab === "Products"}><Products data={data} run={run} userId={user.id} businessId={business?.id} /></TabPage>}
        {isOwner && <TabPage active={activeTab === "Pharmacies"}><Pharmacies data={data} run={run} userId={user.id} businessId={business?.id} openPharmacy={openPharmacy} />{detailPharmacyId && <Dialog title="Detail apotek" open={activeTab === "Pharmacies"} onClose={() => navigate("Pharmacies")}><PharmacyDetail data={data} pharmacyId={detailPharmacyId} openQuick={openQuick} Table={Table} Metric={Metric} /></Dialog>}</TabPage>}
        {dataReady && <TabPage active={activeTab === "Inventory"}><Inventory data={data} /></TabPage>}
        {dataReady && <TabPage active={activeTab === "Movements"}><InventoryMovements data={data} filters={filters} setFilters={setFilters} showCreator={isOwner} /></TabPage>}
        {dataReady && <TabPage canEdit={isOwner} active={activeTab === "Deliveries"}><Deliveries data={data} filters={filters} setFilters={setFilters} run={run} userId={user.id} businessId={business?.id} defaultPharmacyId={quickPharmacyId} quickActionKey={quickAction.tab === "Deliveries" ? quickAction.key : 0} quickEditId={quickAction.tab === "Deliveries" ? quickAction.editId : ""} quickRepair={quickAction.tab === "Deliveries" ? quickAction.repair : null} onChoosePharmacy={choosePharmacy} canCreate canManage={isOwner} /></TabPage>}
        {dataReady && <TabPage canEdit={isOwner} active={activeTab === "Sales"}><Sales data={data} filters={filters} setFilters={setFilters} run={run} userId={user.id} businessId={business?.id} defaultPharmacyId={quickPharmacyId} quickActionKey={quickAction.tab === "Sales" ? quickAction.key : 0} quickEditId={quickAction.tab === "Sales" ? quickAction.editId : ""} quickRepair={quickAction.tab === "Sales" ? quickAction.repair : null} onChoosePharmacy={choosePharmacy} canDelete={isOwner} pendingEntries={pendingEntries} /></TabPage>}
        {dataReady && <TabPage active={activeTab === "Returns"}><InventoryReturns data={data} filters={filters} setFilters={setFilters} run={run} userId={user.id} businessId={business?.id} defaultPharmacyId={quickPharmacyId} quickActionKey={quickAction.tab === "Returns" ? quickAction.key : 0} quickRepair={quickAction.tab === "Returns" ? quickAction.repair : null} canDelete={isOwner} /></TabPage>}
        {dataReady && <TabPage canEdit={isOwner} active={activeTab === "Payments"}><Payments data={data} filters={filters} setFilters={setFilters} run={run} userId={user.id} businessId={business?.id} defaultPharmacyId={quickPharmacyId} quickActionKey={quickAction.tab === "Payments" ? quickAction.key : 0} quickEditId={quickAction.tab === "Payments" ? quickAction.editId : ""} quickRepair={quickAction.tab === "Payments" ? quickAction.repair : null} onChoosePharmacy={choosePharmacy} canDelete={isOwner} pendingEntries={pendingEntries} /></TabPage>}
        {isOwner && <TabPage active={activeTab === "SupplierPayments"}><SupplierPayments data={data} filters={filters} setFilters={setFilters} run={run} businessId={business?.id} /></TabPage>}
        {isOwner && <TabPage active={activeTab === "Expenses"}><Expenses data={data} filters={filters} setFilters={setFilters} run={run} userId={user.id} businessId={business?.id} /></TabPage>}
        {isOwner && <TabPage active={activeTab === "Finance"}><Finance data={data} filters={filters} setFilters={setFilters} /></TabPage>}
        {isOwner && <TabPage active={activeTab === "Reports"}><Reports data={data} filters={reportFilters} setFilters={setReportFilters} /></TabPage>}
        {isOwner && <TabPage active={activeTab === "Team"}>{cachedAt ? <p className="panel">Pengelolaan tim memerlukan koneksi. Perbarui data sebelum mengubah akses.</p> : <Team data={data} run={run} userId={user.id} userEmail={user.email} businessId={business?.id} />}</TabPage>}
        {isOwner && <TabPage active={activeTab === "Audit"}>{cachedAt ? <p className="panel">Riwayat aktivitas tidak disimpan dalam salinan offline. Hubungkan internet dan perbarui data.</p> : <Audit data={data} />}</TabPage>}
      </main>
    </div></FormDraftScope.Provider>
  );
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
  useEffect(() => setMenuOpen(false), [activeTab]);
  useEffect(() => {
    const closeMenu = () => setMenuOpen(false);
    window.addEventListener("popstate", closeMenu);
    return () => window.removeEventListener("popstate", closeMenu);
  }, []);
  function navigate(tab) {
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
    <div className="nav-group"><span className="nav-group-label">Kegiatan utama</span>{primary.map((tab) => { const Icon = tabIcons[tab]; return <button key={tab} className={activeTab === tab ? "active" : ""} aria-current={activeTab === tab ? "page" : undefined} onClick={() => navigate(tab)}><Icon /><span>{primaryTabLabel(tab)}</span></button>; })}</div>
    <details className="more-navigation" open={!primaryTabs.includes(activeTab)}><summary>Menu lainnya</summary>
    {navGroups.map((group) => {
      const visibleGroupTabs = group.tabs.filter((tab) => tabs.includes(tab)).filter((tab) => !primaryTabs.includes(tab));
      if (!visibleGroupTabs.length) return null;
      return <div className="nav-group" role="group" aria-label={displayName(group.label)} key={group.label}>
        <span className="nav-group-label" aria-hidden="true">{displayName(group.label)}</span>
        {visibleGroupTabs.map((tab) => {
          const Icon = tabIcons[tab];
          return <button key={tab} className={activeTab === tab ? "active" : ""} aria-current={activeTab === tab ? "page" : undefined} onClick={() => navigate(tab)}><Icon /> <span>{displayName(tab)}</span></button>;
        })}
      </div>;
    })}</details>
  </nav>;
  return <><aside className="sidebar">
    <div className="brand-block">
      <div className="brand-mark"><Leaf /></div>
      <div>
        <h1>FIFA Herbal</h1>
        <p>Pencatatan konsinyasi</p>
      </div>
    </div>
    {navigation}
    <div className="sidebar-footer">
      <p className="account-email">{user.email}</p>
      <button className="ghost sign-out" disabled={signingOut} onClick={signOut}><LogOut /> <span>{signingOut ? "Keluar…" : "Keluar"}</span></button>
      {signOutError && <p role="alert">{signOutError}</p>}
    </div>
  </aside>
    <nav className="mobile-nav" aria-label="Halaman utama">
      {primaryTabs.filter((tab) => tabs.includes(tab)).map((tab) => {
        const Icon = tabIcons[tab];
        return <button key={tab} aria-label={primaryTabLabel(tab)} aria-current={activeTab === tab ? "page" : undefined} onClick={() => navigate(tab)}><Icon /><span>{mobileTabLabels[tab] || primaryTabLabel(tab)}</span></button>;
      })}
      <button aria-label="Semua halaman" aria-haspopup="dialog" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><Menu /><span>Menu</span></button>
    </nav>
    <Dialog title="Semua halaman" open={menuOpen} onClose={() => setMenuOpen(false)}>
      <div className="menu-navigation">{navigation}</div>
      <div className="sidebar-footer"><p className="account-email">{user.email}</p><button className="secondary" disabled={signingOut} onClick={signOut}><LogOut />{signingOut ? "Keluar…" : "Keluar"}</button>{signOutError && <p role="alert">{signOutError}</p>}</div>
    </Dialog>
  </>;
}

function Topbar({ activeTab, loading, loadError, hasData, message, theme, toggleTheme, offline = false }) {
  return <div className="topbar">
    <div>
      <span className="eyebrow">FIFA Herbal</span>
      <h2>{primaryTabLabel(activeTab)}</h2>
    </div>
    <div className="topbar-actions">
      <span role="status" className={`sync-pill ${offline || loading || loadError ? "loading" : hasData ? "ok" : "empty"}`}><span />{offline ? "Tanpa internet" : loading ? "Memperbarui…" : loadError ? "Pembaruan gagal" : hasData ? "Data terbaru" : "Belum ada data"}</span>
      <ThemeToggle theme={theme} toggleTheme={toggleTheme} />
      {message && <span className="toast" role="status">{message}</span>}
    </div>
  </div>;
}

function ThemeToggle({ theme, toggleTheme }) {
  const dark = theme === "dark";
  return <button type="button" className="secondary theme-toggle" onClick={toggleTheme} aria-label={dark ? "Gunakan tampilan terang" : "Gunakan tampilan gelap"} title={dark ? "Gunakan tampilan terang" : "Gunakan tampilan gelap"}>
    {dark ? <Sun /> : <Moon />}
    <span>{dark ? "Terang" : "Gelap"}</span>
  </button>;
}

function MetricNotes({ filters, ledger = false }) {
  const items = metricNoteItems(filters, ledger);
  const period = ledger ? metricPeriod(filters).replace("Pembayaran dan sisa tagihan:", "Sisa tagihan:") : metricPeriod(filters);
  return <><p className="muted">{period}</p><details className="metric-notes"><summary>Cara menghitung angka ini</summary><ul className="metric-notes-list">{items.map((item) => <li key={item}>{item}</li>)}</ul></details></>;
}

function Dashboard({ data, filters, setFilters, openQuick, openPharmacy, loading = false, loadError = "" }) {
  const overview = useMemo(() => loading || loadError ? null : dashboardOverview(data, filters), [data, filters.month, filters.pharmacyId, loading, loadError]);
  if (!overview) return <section className="panel dashboard-unavailable" role="status">{loading ? "Memuat ringkasan dan grafik…" : "Ringkasan belum tersedia. Perbarui data untuk melihat angka."}</section>;
  const { summary: t, rankings, months, month, pharmacyId } = overview;
  const currentMonth = today().slice(0, 7);
  const scopedFilters = { ...filters, month, startDate: "", endDate: "" };
  const moneyValue = (value) => value == null ? "Belum dialokasikan" : money.format(value);
  const margin = t.margin == null ? "—" : new Intl.NumberFormat("id-ID", { style: "percent", maximumFractionDigits: 1 }).format(t.margin);
  const periodKey = month + ":" + pharmacyId;
  const netLabel = pharmacyId ? "Laba setelah kerugian stok (Rp)" : "Keuntungan setelah biaya (Rp)";
  const metricGroups = [
    { className: "metric-sales-collection", label: "Penjualan", primaryLabel: "Pendapatan penjualan (Rp)", value: money.format(t.omzet), icon: CircleDollarSign, tone: "green",
      details: [{ label: "Terjual (unit)", value: numbers.format(t.sold) }] },
    { className: "metric-profit", label: "Keuntungan", primaryLabel: netLabel, value: money.format(t.profit), icon: BarChart3, tone: t.profit < 0 ? "red" : "green",
      details: [{ label: "Laba penjualan (Rp)", value: money.format(t.gross_profit) }, { label: pharmacyId ? "Margin sebelum biaya bersama" : "Margin keuntungan", value: margin }] },
    { label: "Pembayaran", primaryLabel: "Pembayaran diterima (Rp)", value: money.format(t.paid), icon: WalletCards,
      details: [{ label: "Pembayaran pemasok (Rp)", value: moneyValue(t.supplier_payments) }, { label: "Arus kas tercatat (Rp)", value: moneyValue(t.net_cash) }] },
    { label: "Tagihan", primaryLabel: "Tagihan belum dibayar (Rp)", value: money.format(t.outstanding), icon: ReceiptText, tone: t.outstanding > 0 ? "amber" : "neutral",
      details: [{ label: "Kredit / kelebihan pembayaran (Rp)", value: money.format(t.credits) }, { label: "Saldo tagihan bersih (Rp)", value: money.format(t.unpaid) }] },
    { label: "Biaya", primaryLabel: "Pengeluaran usaha (Rp)", value: moneyValue(t.expenses), icon: CircleDollarSign,
      details: [{ label: "Harga pokok penjualan (Rp)", value: money.format(t.modal_sold) }, { label: "Kerugian stok (Rp)", value: money.format(t.stock_loss), tone: t.stock_loss ? "red" : "neutral" }] },
    { label: "Stok", primaryLabel: "Sisa stok (unit)", value: t.remaining, icon: Package,
      details: [{ label: "Perkiraan nilai sisa stok (harga beli, Rp)", value: money.format(t.modal_remaining) }, { label: "Dikirim / diretur (unit)", value: numbers.format(t.sent) + " / " + numbers.format(t.returned) }] },
  ];
  const cashSeries = [{ key: "paid", label: "Pembayaran diterima" }, ...(!pharmacyId ? [{ key: "cash_out", label: "Pemasok + pengeluaran" }] : [])];
  const charts = [
    { id: "sales", title: "Pendapatan penjualan bulanan (Rp)", description: "Penjualan yang tercatat pada tanggal laporan, bukan jumlah pembayaran.",
      rows: months, series: [{ key: "omzet", label: "Pendapatan penjualan" }], unit: "Rp", format: moneyValue, extra: { key: "sold", label: "Terjual (unit)", format: numbers.format },
      headers: ["Bulan", "Terjual (unit)", "Pendapatan penjualan (Rp)"], render: (row) => [dashboardMonthLabel(row.month), row.sold, money.format(row.omzet)] },
    { id: "profit", title: "Keuntungan penjualan bulanan (Rp)", description: pharmacyId ? "Keuntungan = penjualan − HPP − kerugian stok. Pengeluaran usaha bersama belum dialokasikan ke apotek." : "Keuntungan = penjualan − HPP − kerugian stok − pengeluaran usaha tercatat.",
      rows: months, series: [{ key: "gross_profit", label: "Laba penjualan" }, { key: "profit", label: pharmacyId ? "Laba setelah kerugian stok" : "Keuntungan setelah biaya" }], line: true, unit: "Rp", format: moneyValue,
      details: "Rincian keuntungan per bulan", headers: ["Bulan", "Pendapatan penjualan (Rp)", "HPP (Rp)", "Kerugian stok (Rp)", "Pengeluaran (Rp)", "Keuntungan (Rp)"],
      render: (row) => [dashboardMonthLabel(row.month), money.format(row.omzet), money.format(row.modal_sold), money.format(row.stock_loss), moneyValue(row.expenses), money.format(row.profit)] },
    { id: "cash", title: "Arus kas bulanan (Rp)", description: pharmacyId ? "Pembayaran pelanggan apotek ini. Pembayaran pemasok dan pengeluaran bersama belum dialokasikan." : "Kas masuk dari pelanggan dibandingkan kas keluar kepada pemasok dan pengeluaran. Bukan saldo rekening atau laba.",
      rows: months, series: cashSeries, unit: "Rp", format: moneyValue,
      headers: ["Bulan", "Pembayaran diterima (Rp)", "Pembayaran pemasok (Rp)", "Pengeluaran (Rp)", "Kas keluar (Rp)", "Arus kas bersih (Rp)"],
      render: (row) => [dashboardMonthLabel(row.month), money.format(row.paid), moneyValue(row.supplier_payments), moneyValue(row.expenses), moneyValue(row.cash_out), moneyValue(row.net_cash)] },
    { id: "stock", title: "Pergerakan stok bulanan (unit)", description: "Jumlah dikirim, terjual, dan diretur per bulan. Sisa stok pada kartu adalah saldo akhir bulan pilihan.",
      rows: months, series: [{ key: "sent", label: "Dikirim" }, { key: "sold", label: "Terjual" }, { key: "returned", label: "Diretur" }], unit: "unit", format: numbers.format,
      headers: ["Bulan", "Dikirim (unit)", "Terjual (unit)", "Diretur (unit)", "Sisa stok (unit)"],
      render: (row) => [dashboardMonthLabel(row.month), row.sent, row.sold, row.returned, row.remaining] },
    { id: "products", title: "Produk terlaris (unit)", rows: rankings.products, format: numbers.format, headers: ["Produk", "Terjual (unit)"] },
    { id: "product-profit", title: "Laba produk setelah kerugian stok (Rp)", description: "Pendapatan penjualan dikurangi HPP dan kerugian stok rusak/kedaluwarsa. Belum dikurangi pengeluaran usaha bersama.", rows: rankings.productProfit, format: moneyValue, headers: ["Produk", "Laba setelah kerugian stok (Rp)"] },
    { id: "pharmacies", title: "Apotek menurut penjualan (Rp)", rows: rankings.pharmacies, format: moneyValue, onSelect: openPharmacy, headers: ["Apotek", "Pendapatan penjualan (Rp)"] },
    { id: "outstanding", title: "Tagihan belum dibayar per apotek (Rp)", description: "Tagihan positif hingga akhir bulan pilihan. Kredit apotek lain tidak mengurangi tagihan ini.", rows: rankings.outstanding, format: moneyValue, onSelect: openPharmacy, headers: ["Apotek", "Tagihan belum dibayar (Rp)"] },
    { id: "expenses", title: "Pengeluaran menurut kategori (Rp)", description: pharmacyId ? "Pengeluaran usaha bersama belum dialokasikan ke apotek. Pilih Semua apotek untuk melihat rincian usaha." : "Pengeluaran usaha yang tercatat pada bulan pilihan.",
      rows: rankings.expenses?.map((row) => ({ ...row, label: displayName(row.label) })) ?? null, format: moneyValue, headers: ["Kategori", "Pengeluaran (Rp)"] },
  ];
  const queues = [{ label: "Stok menipis · 1–5 unit", rows: overview.lowStock }, { label: "Stok tanpa penjualan bulan ini", rows: overview.unsoldStock }];
  return <>
    <section className="dashboard-hero">
      <div className="dashboard-copy"><span className="eyebrow">Kinerja usaha</span><h3>Ringkasan {dashboardMonthLabel(month)}</h3>{month === currentMonth && <span className="period-badge">Bulan berjalan</span>}</div>
      <div className="dashboard-filters"><MonthFilter filters={scopedFilters} setFilters={(next) => setFilters({ ...next, month: next.month || currentMonth })} /><Lookup label="Apotek" showLabel={false} className="compact-lookup" value={pharmacyId} set={(id) => setFilters({ ...scopedFilters, pharmacyId: id })} options={data.pharmacies} placeholder="Semua apotek" /></div>
    </section>
    <div className="workspace-actions" aria-label="Catat transaksi">
      <button onClick={() => openQuick("Sales")}><Plus />Catat penjualan</button>
      <button className="secondary" onClick={() => openQuick("Deliveries")}><Truck />Pengiriman</button>
      <button className="secondary" onClick={() => openQuick("Payments")}><WalletCards />Pembayaran</button>
      <button className="secondary" onClick={() => openQuick("Returns")}><Package />Retur</button>
    </div>
    <p className="muted dashboard-period-note">Aktivitas pada {dashboardMonthLabel(month)}; stok dan tagihan sampai akhir bulan pilihan. Grafik tren menampilkan enam bulan yang berakhir pada bulan tersebut.{month === currentMonth ? " Bulan berjalan belum satu bulan penuh." : ""}</p>
    {pharmacyId && <p className="dashboard-scope-note" role="note">Pengeluaran dan pembayaran pemasok merupakan biaya bersama yang belum dialokasikan. Laba apotek belum dikurangi biaya bersama.</p>}
    <section className="dashboard-summary" aria-label="Ringkasan kinerja bulan pilihan">{metricGroups.map((card) => <Metric key={card.label} {...card} compact />)}</section>
    <p className="muted dashboard-expand-hint">Klik judul grafik atau Rincian untuk membuka detail.</p>
    <section className="dashboard-chart-grid" aria-label="Grafik kinerja usaha">
      {charts.map((chart) => <details className="panel dashboard-chart" key={chart.id} aria-labelledby={`dashboard-${chart.id}-title`}>
        <summary className="dashboard-chart-summary"><h3 id={`dashboard-${chart.id}-title`}>{chart.title}</h3><span className="chart-period">{chart.series ? "6 bulan" : dashboardMonthLabel(month, true)}</span></summary>
        <div className="dashboard-chart-body">
        {chart.description && <p className="muted chart-description">{chart.description}</p>}
        {chart.rows == null ? <p className="empty-state">Belum dialokasikan ke apotek.</p> : chart.series
          ? <DashboardTrend title={chart.title} rows={chart.rows} series={chart.series} format={chart.format} unit={chart.unit} line={chart.line} extra={chart.extra} currentMonth={currentMonth} />
          : <DashboardRanking rows={chart.rows} format={chart.format} onSelect={chart.onSelect} resetKey={periodKey} />}
        {chart.rows && <details className="chart-records"><summary>{chart.details || "Rincian angka"}</summary><Table paginate={false} headers={chart.headers} rows={chart.rows} render={chart.render || ((row) => [chart.onSelect ? <button type="button" className="text-link" onClick={() => chart.onSelect(row.id)}>{row.label}</button> : row.label, chart.format(row.value)])} /></details>}
        </div>
      </details>)}
    </section>
    <details className="panel attention-panel dashboard-stock-queues" aria-labelledby="attention-title">
      <summary className="dashboard-chart-summary"><div><h3 id="attention-title">Tindak lanjut stok</h3><small className="muted">Stok menipis: {numbers.format(overview.lowStock.length)} · Tanpa penjualan: {numbers.format(overview.unsoldStock.length)}</small></div></summary>
      <div className="attention-grid">{queues.map((queue) => <section className="attention-group" key={queue.label}>
        <h4>{queue.label}<span>{numbers.format(queue.rows.length)}</span></h4>
        {queue.rows.length ? <><ul>{queue.rows.slice(0, 5).map((row) => <li key={row.pharmacy_id + ":" + row.product_id}><button type="button" onClick={() => openPharmacy(row.pharmacy_id)}><span><strong>{row.product}</strong><small>{row.pharmacy}</small></span><b>{numbers.format(row.remaining)} unit</b></button></li>)}</ul>{queue.rows.length > 5 && <p>Menampilkan 5 dari {numbers.format(queue.rows.length)} posisi stok. Buka apotek untuk melihat rinciannya.</p>}</> : <p>Tidak ada catatan yang sesuai.</p>}
      </section>)}</div>
    </details>
  </>;
}

function SalespersonWorkflow({ data, userId, pharmacyId, setPharmacyId, openQuick }) {
  const mine = dailySummaryRows(data, today()).find((row) => row.user_id === userId);
  const stockRows = stockReportRows(data, {}, false)
    .filter((row) => row.pharmacy_id === pharmacyId && row.remaining > 0)
    .sort((a, b) => b.remaining - a.remaining);
  return <section className="panel quick-work">
    <div>
      <span className="eyebrow">Hari ini</span>
      <h3>Transaksi per apotek</h3>
    </div>
    <Lookup label="Apotek" value={pharmacyId} set={setPharmacyId} options={data.pharmacies} placeholder="Pilih apotek" />
    <div className="quick-actions">
      <button type="button" disabled={!pharmacyId} onClick={() => openQuick("Sales")}><CircleDollarSign /> <span>Penjualan</span></button>
      <button type="button" disabled={!pharmacyId} onClick={() => openQuick("Payments")}><WalletCards /> <span>Pembayaran</span></button>
      <button type="button" disabled={!pharmacyId} onClick={() => openQuick("Deliveries")}><Truck /> <span>Pengiriman</span></button>
      <button type="button" disabled={!pharmacyId} onClick={() => openQuick("Returns")}><Package /> <span>Retur</span></button>
    </div>
    {pharmacyId && <div className="quick-stock">
      {stockRows.length ? stockRows.map((row) => <span key={`${row.pharmacy_id}-${row.product_id}`}><b>{numbers.format(row.remaining)}</b>{row.product}</span>) : <span className="muted">Belum ada stok di apotek ini.</span>}
    </div>}
    {mine && <div className="quick-stock">
      <span><b>{numbers.format(mine.deliveries)}</b>pengiriman hari ini</span>
      <span><b>{numbers.format(mine.sales)}</b>laporan penjualan hari ini</span>
      <span><b>{money.format(mine.payments)}</b>pembayaran hari ini</span>
    </div>}
  </section>;
}

function Products({ data, run, userId, businessId }) {
  const [query, setQuery] = useState("");
  const [edit, setEdit] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const rows = data.products.filter((row) => includes(row, query)).sort(byCode);
  function closeForm() {
    setFormOpen(false);
  }
  function openForm(row = null) {
    setEdit(row);
    setFormOpen(true);
  }
  return (
    <CrudPage
      title="Data produk"
      actionLabel="Tambah produk"
      formTitle={edit ? "Ubah produk" : "Tambah produk"}
      formOpen={formOpen}
      onAdd={() => openForm()}
      closeForm={closeForm}
      search="Cari produk atau pemasok"
      query={query}
      setQuery={setQuery}
      searchOptions={data.products.flatMap((row) => [row.name, row.supplier_name, row.code])}
      form={<ProductForm data={data} edit={edit} clear={closeForm} onSave={(item) => run(() => saveMasterRecord("product", item, businessId), "Produk tersimpan.")} />}
      table={<Table headers={["Kode", "Produk", "Pemasok", "Harga beli (Rp/unit)", "Harga jual (Rp/unit)", "Catatan", "Tindakan"]} rows={rows} render={(row) => [
        row.code, row.name, row.supplier_name, money.format(row.purchase_price), money.format(row.selling_price), row.notes,
        <RowActions name={row.name || row.code || "catatan"} onEdit={() => openForm(row)} onDelete={() => removeMaster("product", row, run)} />,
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

function Pharmacies({ data, run, userId, businessId, openPharmacy }) {
  const [query, setQuery] = useState("");
  const [edit, setEdit] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const rows = data.pharmacies.filter((row) => includes(row, query)).sort(byCode);
  const balances = new Map(balanceReportRows(data).map((row) => [row.pharmacy_id, row]));
  const stock = new Map();
  stockReportRows(data, {}, false).forEach((row) => stock.set(row.pharmacy_id, (stock.get(row.pharmacy_id) || 0) + row.remaining));
  function closeForm() {
    setFormOpen(false);
  }
  function openForm(row = null) {
    setEdit(row);
    setFormOpen(true);
  }
  return (
    <CrudPage
      title="Data apotek"
      actionLabel="Tambah apotek"
      formTitle={edit ? "Ubah apotek" : "Tambah apotek"}
      formOpen={formOpen}
      onAdd={() => openForm()}
      closeForm={closeForm}
      search="Cari apotek, kontak, atau telepon"
      query={query}
      setQuery={setQuery}
      searchOptions={data.pharmacies.flatMap((row) => [row.name, row.contact_person, row.phone_number, row.code])}
      form={<PharmacyForm data={data} edit={edit} clear={closeForm} onSave={(item) => run(() => saveMasterRecord("pharmacy", item, businessId), "Apotek tersimpan.")} />}
      table={<><p className="muted">Seluruh transaksi tercatat. Sisa tagihan positif berarti belum dibayar; negatif berarti kelebihan pembayaran.</p><Table headers={["Kode", "Apotek", "Sisa stok (unit)", "Sisa tagihan (Rp)", "Tindakan"]} rows={rows} render={(row) => [
        row.code, <button className="text-link" onClick={() => openPharmacy(row.id)}>{row.name}</button>, stock.get(row.id) || 0, money.format(balances.get(row.id)?.balance || 0),
        <RowActions name={row.name} onEdit={() => openForm(row)} onDelete={() => removeMaster("pharmacy", row, run)} />,
      ]} /></>}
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
    <Field label="Nomor telepon" value={form.phone_number} set={(phone_number) => setForm({ ...form, phone_number })} />
    <Field label="Alamat" value={form.address} set={(address) => setForm({ ...form, address })} wide textarea />
    <Field label="Catatan" value={form.notes} set={(notes) => setForm({ ...form, notes })} wide textarea />
    <Actions editing={Boolean(edit)} clear={cancel} />
  </FormGrid>;
}

function Inventory({ data }) {
  const [query, setQuery] = useState("");
  const [pharmacyId, setPharmacyId] = useState("");
  const [status, setStatus] = useState("all");
  const [sort, setSort] = useState("lowest");
  const search = lookupText(query);
  const stockStatus = (quantity) => quantity === 0 ? "empty" : quantity <= 5 ? "low" : "available";
  const statusLabel = (quantity) => inventoryStatusOptions.find((item) => item.id === stockStatus(quantity))?.name;
  const rows = stockReportRows(data, {}, false)
    .filter((row) => row.remaining >= 0)
    .filter((row) => !search || lookupText(row.product).includes(search))
    .filter((row) => !pharmacyId || row.pharmacy_id === pharmacyId)
    .filter((row) => status === "all" || stockStatus(row.remaining) === status)
    .sort((a, b) => (sort === "highest" ? b.remaining - a.remaining : a.remaining - b.remaining) || byText(a.product, b.product));
  const totalInventory = rows.reduce((total, row) => total + row.remaining, 0);
  return <>
    <section className="inventory-controls panel">
      <div className="filters">
        <Field label="Cari produk" type="search" value={query} set={setQuery} options={data.products.map((row) => row.name)} />
        <Lookup label="Apotek" value={pharmacyId} set={setPharmacyId} options={data.pharmacies} placeholder="Semua apotek" />
        <Lookup label="Status stok" value={status} set={setStatus} options={inventoryStatusOptions} />
        <Lookup label="Urutkan jumlah" value={sort} set={setSort} options={inventorySortOptions} />
      </div>
      <div className="inventory-summary"><span><strong>{numbers.format(rows.length)}</strong> posisi tercatat</span><span><strong>{numbers.format(totalInventory)}</strong> total unit dalam hasil filter</span></div>
      <p className="muted">Habis = 0; menipis = 1–5; tersedia = lebih dari 5 unit. Hanya kombinasi produk-apotek dengan saldo tidak negatif dan riwayat transaksi yang ditampilkan.</p>
    </section>
    <Table className="inventory-table" resetKey={`${query}|${pharmacyId}|${status}|${sort}`} headers={["Produk", "Apotek", "Status", "Sisa stok (unit)"]} rows={rows} render={(row) => [row.product, row.pharmacy, <span className={`stock-status ${stockStatus(row.remaining)}`}>{statusLabel(row.remaining)}</span>, row.remaining]} />
  </>;
}

function InventoryMovements({ data, filters, setFilters, showCreator = false }) {
  const [type, setType] = useState("");
  const rows = inventoryMovementRows(data, filters).filter((row) => !type || row.type === type);
  const headers = showCreator ? ["Tanggal", "Jenis", "Referensi", "Apotek", "Produk", "Stok masuk (unit)", "Stok keluar (unit)", "Harga beli (Rp/unit)", "Nilai mutasi (harga beli, Rp)", "Dicatat oleh"] : ["Tanggal", "Jenis", "Referensi", "Apotek", "Produk", "Stok masuk (unit)", "Stok keluar (unit)", "Harga beli (Rp/unit)", "Nilai mutasi (harga beli, Rp)"];
  return <>
    <section className="panel toolbar-panel">
      <div className="section-head">
        <div>
          <span className="eyebrow">Catatan persediaan</span>
          <h3>Mutasi stok</h3>
        </div>
      </div>
    </section>
    <section className="filters">
      <MonthFilter filters={filters} setFilters={setFilters} />
      <Lookup label="Apotek" value={filters.pharmacyId} set={(pharmacyId) => setFilters({ ...filters, pharmacyId })} options={data.pharmacies} placeholder="Semua apotek" />
      <Lookup label="Produk" value={filters.productId} set={(productId) => setFilters({ ...filters, productId })} options={data.products} placeholder="Semua produk" />
      <Lookup label="Jenis" value={type || "all"} set={(next) => setType(next === "all" ? "" : next)} options={movementTypeOptions} placeholder="Semua mutasi" />
    </section>
    <Table mobileCards={false} headers={headers} rows={rows} render={(row) => {
      const cells = [row.date, displayName(row.type), row.ref, row.pharmacy, row.product, row.qty_in || "", row.qty_out || "", money.format(row.unit_cost), money.format(row.value)];
      if (showCreator) cells.push(creatorName(data, row.owner_id));
      return cells;
    }} />
  </>;
}

function Deliveries({ data, filters, setFilters, run, userId, businessId, defaultPharmacyId = "", quickActionKey = 0, quickEditId = "", quickRepair = null, canCreate = true, canManage = true, onChoosePharmacy }) {
  const pageVisible = React.useContext(PageVisibility);
  const [filter, setFilter] = useState("");
  const [edit, setEdit] = useState(null);
  const [repair, setRepair] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const rows = data.deliveryBatches
    .filter((row) => !filters.month || row.date?.startsWith(filters.month))
    .filter((row) => !filter || row.pharmacy_id === filter)
    .sort((a, b) => byText(b.date, a.date) || byText(b.created_at, a.created_at) || byCode(b, a));
  const headers = canManage ? ["Kode", "Tanggal", "Apotek", "Produk dikirim", "Dicatat oleh", "Catatan", "Tindakan"] : ["Kode", "Tanggal", "Apotek", "Produk dikirim", "Catatan"];
  function closeForm() {
    setFormOpen(false);
  }
  function openForm(row = null, queued = null) {
    setEdit(row);
    setRepair(queued);
    setFormOpen(true);
  }
  useEffect(() => {
    if (edit && !canManage) { setEdit(null); setFormOpen(false); if (formOpen && pageVisible) returnToStart(); }
  }, [edit, canManage, formOpen, pageVisible]);
  useEffect(() => {
    if (!quickActionKey) return;
    if (quickEditId) { const record = canManage && data.deliveryBatches.find((row) => row.id === quickEditId); if (record) openForm(record); }
    else openForm(null, quickRepair);
  }, [quickActionKey]);
  return (
    <CrudPage
      title="Pengiriman konsinyasi"
      actionLabel="Tambah pengiriman"
      formTitle={repair ? "Perbaiki pengiriman" : edit ? "Ubah pengiriman" : "Tambah pengiriman"}
      formOpen={formOpen && (!edit || canManage)}
      onAdd={canCreate ? () => openForm() : undefined}
      closeForm={closeForm}
      form={canCreate ? <DeliveryForm data={data} edit={edit} repair={repair} defaultPharmacyId={defaultPharmacyId} onChoosePharmacy={onChoosePharmacy} clear={closeForm} onSave={(item) => run(() => saveDelivery(item, businessId, Boolean(repair)), "Pengiriman tersimpan.", { pharmacyId: item.pharmacy_id, receiptKind: "delivery", requestId: item.request_id })} /> : null}
      filter={<><MonthFilter filters={filters} setFilters={setFilters} /><Lookup label="Filter pengiriman per apotek" value={filter} set={setFilter} options={data.pharmacies} placeholder="Semua apotek" /></>}
      table={<Table className="delivery-table" headers={headers} rows={rows} render={(row) => {
        const items = deliveryItemsForBatch(data, row.id);
        const itemList = <ItemList items={items.map((item) => `${productName(data, item.product_id)}: ${numbers.format(item.quantity_sent)}`)} />;
        const cells = [
          row.code,
          row.date,
          pharmacyName(data, row.pharmacy_id),
          items.length > 1 ? <details className="record-details delivery-products"><summary>{numbers.format(items.length)} produk · {numbers.format(items.reduce((total, item) => total + item.quantity_sent, 0))} unit</summary>{itemList}</details> : itemList,
        ];
        if (canManage) cells.push(creatorName(data, row.owner_id));
        cells.push(row.notes);
        if (canManage) cells.push(<RowActions name={row.code || "pengiriman"} deleteLabel="Batalkan" onEdit={() => openForm(row)} onDelete={() => voidRecord("delivery", row, run)} />);
        return cells;
      }} />}
    />
  );
}

function DeliveryForm({ data, edit, repair, defaultPharmacyId = "", clear, onSave, onChoosePharmacy }) {
  const [form, setForm, resetForm, restoredDraft, choosePharmacy] = useTransactionDraft("delivery", () => edit ? deliveryForEdit(data, edit) : blankDelivery(data, defaultPharmacyId), { editId: edit?.id, defaultPharmacyId, onChoosePharmacy, repair });
  const template = !edit && !repair && lastDeliveryTemplate(data, form.pharmacy_id);
  const stock = useMemo(() => form.pharmacy_id && form.date ? pharmacyStock(data, form.pharmacy_id, form.date) : null, [data, form.pharmacy_id, form.date]);
  const totalUnits = form.items.reduce((sum, line) => sum + (Number(line.quantity_sent) || 0), 0);
  function repeatDelivery() {
    const hasDraft = form.items.length !== 1 || form.items[0].product_id || Number(form.items[0].quantity_sent) !== 1 || form.notes || form.date !== today();
    if (hasDraft && !confirm("Ganti isian dengan pengiriman terakhir? Isian saat ini akan diganti dan tanggal memakai hari ini.")) return;
    setForm({ ...blankDelivery(data, form.pharmacy_id), items: template.items });
  }
  function cancel() {
    resetForm();
    clear?.();
  }
  return <FormGrid onSubmit={async () => { const result = await onSave(form); if (result?.ok) cancel(); return result; }}>
    {restoredDraft && <p className="wide form-note" role="status">Draf dipulihkan. Periksa sebelum menyimpan.</p>}
    <Lookup className="wide" label="Apotek" value={form.pharmacy_id} set={choosePharmacy} options={data.pharmacies} placeholder="Cari apotek" required />
    {template && <div className="wide"><button type="button" className="secondary" title={`Produk dari ${template.code || "pengiriman"} · ${template.date}`} onClick={repeatDelivery}><Copy />Ulangi pengiriman terakhir</button></div>}
    <Lines label="Produk" rows={form.items} products={data.products} qtyKey="quantity_sent" stock={stock} showLots set={(items) => setForm({ ...form, items })} />
    <details className="wide transaction-extra" open={Boolean(edit || repair || restoredDraft)} onInvalidCapture={(event) => { event.currentTarget.open = true; }}><summary>Tanggal & catatan <span>{form.date}</span></summary><div>
      <Field label="Tanggal" type="date" value={form.date} set={(date) => setForm({ ...form, date })} required />
      <Field label="Catatan" value={form.notes} set={(notes) => setForm({ ...form, notes })} wide textarea />
    </div></details>
    <div className="wide delivery-summary"><output aria-live="polite">Jumlah dikirim <strong>{numbers.format(totalUnits)} unit</strong></output><Actions editing={Boolean(edit)} clear={cancel} back={clear} actionLabel={edit ? "Perbarui pengiriman" : "Simpan pengiriman"} /></div>
  </FormGrid>;
}

function Sales({ data, filters, setFilters, run, userId, businessId, defaultPharmacyId = "", quickActionKey = 0, quickEditId = "", quickRepair = null, canDelete = true, pendingEntries = [], onChoosePharmacy }) {
  const pageVisible = React.useContext(PageVisibility);
  const [filter, setFilter] = useState("");
  const [edit, setEdit] = useState(null);
  const [repair, setRepair] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const saleRows = sales(data)
    .filter((row) => !filters.month || row.date?.startsWith(filters.month))
    .filter((row) => !filter || row.pharmacy_id === filter)
    .sort((a, b) => byText(saleCode(data, a), saleCode(data, b)) || byText(productName(data, a.product_id), productName(data, b.product_id)));
  const headers = ["Apotek", "Produk", "Terjual (unit)", "Nilai penjualan (Rp)", "Rincian"];
  function closeForm() {
    setFormOpen(false);
  }
  function openForm(row = null, queued = null) {
    setEdit(row);
    setRepair(queued);
    setFormOpen(true);
  }
  useEffect(() => {
    if (edit && !canDelete) { setEdit(null); setFormOpen(false); if (formOpen && pageVisible) returnToStart(); }
  }, [edit, canDelete, formOpen, pageVisible]);
  useEffect(() => {
    if (!quickActionKey) return;
    if (quickEditId) { const record = canDelete && data.salesReports.find((row) => row.id === quickEditId); if (record) openForm({ ...record, report_id: record.id }); }
    else openForm(null, quickRepair);
  }, [quickActionKey]);
  return (
    <CrudPage
      title=""
      actionLabel="Tambah penjualan"
      formTitle={repair ? "Perbaiki penjualan" : edit ? "Ubah penjualan" : "Tambah penjualan"}
      formOpen={formOpen && (!edit || canDelete)}
      onAdd={() => openForm()}
      closeForm={closeForm}
      form={<SaleForm data={data} edit={edit} repair={repair} defaultPharmacyId={defaultPharmacyId} onChoosePharmacy={onChoosePharmacy} clear={closeForm} pendingEntries={pendingEntries} onSave={async (item) => {
        const result = await run(() => saveSale(item, businessId, Boolean(repair)), "Laporan penjualan tersimpan.", { pharmacyId: item.pharmacy_id, receiptKind: "sale", requestId: item.request_id });
        return result;
      }} />}
      filter={<><MonthFilter filters={filters} setFilters={setFilters} /><Lookup label="Apotek" value={filter} set={setFilter} options={data.pharmacies} placeholder="Semua apotek" /></>}
      table={<Table className="sales-table" headers={headers} rows={saleRows} render={(row) => {
        const cells = [
          pharmacyName(data, row.pharmacy_id),
          productName(data, row.product_id),
          row.quantity_sold,
          money.format(saleOmzet(data, row)),
          <details className="record-details"><summary>{row.date} · Rincian</summary><dl><div><dt>Kode</dt><dd>{saleCode(data, row)}</dd></div><div><dt>Dicatat oleh</dt><dd>{creatorName(data, row.owner_id)}</dd></div>{canDelete && <div><dt>Laba penjualan</dt><dd>{money.format(saleProfit(data, row))}</dd></div>}<div><dt>Catatan</dt><dd>{row.notes || "—"}</dd></div></dl>{canDelete && <RowActions name={saleCode(data, row) || "penjualan"} deleteLabel="Batalkan" onEdit={() => openForm(row)} onDelete={() => voidRecord("sale", { ...row, id: row.report_id }, run)} />}</details>,
        ];
        return cells;
      }} />}
    />
  );
}

function SaleForm({ data, edit, repair, defaultPharmacyId = "", clear, onSave, pendingEntries = [], onChoosePharmacy }) {
  const [form, setForm, resetForm, restoredDraft, choosePharmacy] = useTransactionDraft("sale", () => edit ? saleForEdit(data, edit) : blankSale(data, defaultPharmacyId), { editId: edit?.report_id, defaultPharmacyId, onChoosePharmacy, repair });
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
  const products = sellable ? data.products.filter((product) => sellable.get(product.id) > 0 || form.items.some((line) => line.product_id === product.id)) : data.products;
  function cancel() {
    resetForm();
    clear?.();
  }
  function stockLimit(line, index) {
    if (!sellable) return undefined;
    const elsewhere = form.items.reduce((sum, item, i) => sum + (i !== index && item.product_id === line.product_id ? Number(item.quantity_sold || 0) : 0), 0);
    return Math.max(0, (sellable.get(line.product_id) || 0) - elsewhere);
  }
  const total = mergeLines(form.items, "quantity_sold").reduce((sum, line) => sum + saleOmzet(data, line), 0);
  return <FormGrid onSubmit={async () => { const result = await onSave(form); if (result?.ok) cancel(); return result; }}>
    {restoredDraft && <p className="wide form-note" role="status">Draf dipulihkan. Periksa sebelum menyimpan.</p>}
    <Lookup className="wide" label="Apotek" value={form.pharmacy_id} set={choosePharmacy} options={data.pharmacies} placeholder="Cari apotek" required />
    <Lines label="Produk" rows={form.items} products={products} qtyKey="quantity_sold" stock={stock} stockLimit={stockLimit} set={(items) => setForm({ ...form, items })} />
    <details className="wide transaction-extra" open={Boolean(edit || repair || restoredDraft)} onInvalidCapture={(event) => { event.currentTarget.open = true; }}><summary>Tanggal & catatan <span>{form.date}</span></summary><div>
      <Field label="Tanggal" type="date" value={form.date} set={(date) => setForm({ ...form, date })} required />
      <Field label="Catatan" value={form.notes} set={(notes) => setForm({ ...form, notes })} wide textarea />
    </div></details>
    <div className="wide sale-summary"><output aria-live="polite">Pendapatan penjualan (Rp) <strong>{money.format(total)}</strong></output><Actions editing={Boolean(edit)} clear={cancel} back={clear} actionLabel={edit ? "Perbarui penjualan" : "Simpan penjualan"} /></div>
  </FormGrid>;
}

function InventoryReturns({ data, filters, setFilters, run, userId, businessId, defaultPharmacyId = "", quickActionKey = 0, quickRepair = null, canDelete = true }) {
  const [filter, setFilter] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [repair, setRepair] = useState(null);
  const rows = data.inventoryReturns
    .filter((row) => !filters.month || row.date?.startsWith(filters.month))
    .filter((row) => !filter || row.pharmacy_id === filter)
    .sort((a, b) => byText(b.date, a.date) || byCode(a, b));
  const headers = canDelete ? ["Kode", "Tanggal", "Apotek", "Produk", "Jumlah (unit)", "Alasan", "Dicatat oleh", "Catatan", "Tindakan"] : ["Kode", "Tanggal", "Apotek", "Produk", "Jumlah (unit)", "Alasan", "Catatan"];
  function openForm(queued = null) {
    setRepair(queued);
    setFormOpen(true);
  }
  useEffect(() => {
    if (quickActionKey) openForm(quickRepair);
  }, [quickActionKey]);
  return <CrudPage
    title="Retur stok"
    actionLabel="Tambah retur"
    formTitle={repair ? "Perbaiki retur stok" : "Catat retur stok"}
    formOpen={formOpen}
    onAdd={() => openForm()}
    closeForm={() => setFormOpen(false)}
    form={<InventoryReturnForm data={data} repair={repair} defaultPharmacyId={defaultPharmacyId} onSave={async (item) => {
      const result = await run(() => saveInventoryReturn(item, businessId, Boolean(repair)), "Retur stok tercatat.", { pharmacyId: item.pharmacy_id });
      if (result.ok) setFormOpen(false);
      return result;
    }} />}
    filter={<><MonthFilter filters={filters} setFilters={setFilters} /><Lookup label="Filter retur per apotek" value={filter} set={setFilter} options={data.pharmacies} placeholder="Semua apotek" /></>}
    table={<Table headers={headers} rows={rows} render={(row) => {
      const cells = [row.code, row.date, pharmacyName(data, row.pharmacy_id), productName(data, row.product_id), row.quantity_returned, displayName(row.reason)];
      if (canDelete) cells.push(creatorName(data, row.owner_id));
      cells.push(row.notes);
      if (canDelete) cells.push(<DeleteButton label={`Batalkan retur ${row.code}`} onClick={() => voidRecord("return", row, run)} />);
      return cells;
    }} />}
  />;
}

function InventoryReturnForm({ data, repair, defaultPharmacyId = "", onSave }) {
  const [form, setForm, resetForm, restoredDraft] = useTransactionDraft("return", () => blankInventoryReturn(data, defaultPharmacyId), { defaultPharmacyId, repair });
  const stock = useMemo(() => form.pharmacy_id && form.date ? pharmacyStock(data, form.pharmacy_id, form.date) : null, [data, form.pharmacy_id, form.date]);
  const products = stock ? data.products.filter((product) => stock.get(product.id) > 0 || product.id === form.product_id) : [];
  const available = stock && form.product_id ? Math.max(0, stock.get(form.product_id) || 0) : undefined;
  return <FormGrid onSubmit={async () => { const result = await onSave(form); if (result?.ok) resetForm(); return result; }}>
    {restoredDraft && <p className="wide form-note" role="status">Draf dipulihkan. Periksa sebelum menyimpan.</p>}
    <Field label="Tanggal" type="date" value={form.date} set={(date) => setForm({ ...form, date })} required />
    <Lookup label="Apotek" value={form.pharmacy_id} set={(pharmacy_id) => setForm({ ...form, pharmacy_id, product_id: "" })} options={data.pharmacies} placeholder="Cari apotek" required />
    <Lookup label="Produk" value={form.product_id} set={(product_id) => setForm({ ...form, product_id })} options={products} placeholder={form.pharmacy_id ? "Pilih produk yang tersedia" : "Pilih apotek terlebih dahulu"} required />
    <Field label="Jumlah (unit)" hint={available != null ? `Sisa stok ${numbers.format(available)} unit` : undefined} type="number" value={form.quantity_returned} set={(quantity_returned) => setForm({ ...form, quantity_returned })} min="1" max={available} stepper required />
    <Lookup label="Alasan" value={form.reason} set={(reason) => setForm({ ...form, reason })} options={inventoryReturnReasonOptions} placeholder="Pilih alasan" required />
    <Field label="Catatan" value={form.notes} set={(notes) => setForm({ ...form, notes })} wide textarea />
    <Actions />
  </FormGrid>;
}

function Payments({ data, filters, setFilters, run, userId, businessId, defaultPharmacyId = "", quickActionKey = 0, quickEditId = "", quickRepair = null, canDelete = true, onChoosePharmacy, pendingEntries = [] }) {
  const pageVisible = React.useContext(PageVisibility);
  const [edit, setEdit] = useState(null);
  const [repair, setRepair] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [pharmacyFilter, setPharmacyFilter] = useState("");
  const rows = data.payments.filter((row) => !filters.month || row.date?.startsWith(filters.month)).filter((row) => !pharmacyFilter || row.pharmacy_id === pharmacyFilter).sort(byCode);
  const headers = ["Apotek", "Pembayaran diterima (Rp)", "Rincian"];
  function closeForm() {
    setFormOpen(false);
  }
  function openForm(row = null, queued = null) {
    setEdit(row);
    setRepair(queued);
    setFormOpen(true);
  }
  useEffect(() => {
    if (edit && !canDelete) { setEdit(null); setFormOpen(false); if (formOpen && pageVisible) returnToStart(); }
  }, [edit, canDelete, formOpen, pageVisible]);
  useEffect(() => {
    if (!quickActionKey) return;
    if (quickEditId) { const record = canDelete && data.payments.find((row) => row.id === quickEditId); if (record) openForm(record); }
    else openForm(null, quickRepair);
  }, [quickActionKey]);
  return <CrudPage title="" actionLabel="Tambah pembayaran" formTitle={repair ? "Perbaiki pembayaran" : edit ? "Ubah pembayaran" : "Tambah pembayaran"} formOpen={formOpen && (!edit || canDelete)} onAdd={() => openForm()} closeForm={closeForm} form={<PaymentForm data={data} edit={edit} repair={repair} defaultPharmacyId={defaultPharmacyId} onChoosePharmacy={onChoosePharmacy} pendingEntries={pendingEntries} clear={closeForm} onSave={async (item) => {
    const result = await run(() => saveMoneyRecord("payment", item, businessId, Boolean(repair)), "Pembayaran tersimpan.", { pharmacyId: item.pharmacy_id, receiptKind: "payment", requestId: item.request_id });
    return result;
  }} />} filter={<><MonthFilter filters={filters} setFilters={setFilters} /><Lookup label="Apotek" value={pharmacyFilter} set={setPharmacyFilter} options={data.pharmacies} placeholder="Semua apotek" /></>} table={<Table className="payments-table" headers={headers} rows={rows} render={(row) => {
    const cells = [pharmacyName(data, row.pharmacy_id), money.format(row.amount_paid), <details className="record-details"><summary>{row.date} · Rincian</summary><dl><div><dt>Kode</dt><dd>{row.code}</dd></div>{canDelete && <div><dt>Dicatat oleh</dt><dd>{creatorName(data, row.owner_id)}</dd></div>}<div><dt>Catatan</dt><dd>{row.notes || "—"}</dd></div></dl>{canDelete && <RowActions name={row.code || "pembayaran"} deleteLabel="Batalkan" onEdit={() => openForm(row)} onDelete={() => voidRecord("payment", row, run)} />}</details>];
    return cells;
  }} />} />;
}

function PaymentForm({ data, edit, repair, defaultPharmacyId = "", clear, onSave, onChoosePharmacy, pendingEntries = [] }) {
  const balances = useMemo(() => balanceReportRows(data, {}, false), [data]);
  const pharmacies = [...data.pharmacies].sort((a, b) => (balances.find((row) => row.pharmacy_id === b.id)?.balance || 0) - (balances.find((row) => row.pharmacy_id === a.id)?.balance || 0) || a.name.localeCompare(b.name));
  const eligibleDefaultPharmacyId = pharmacies.some((pharmacy) => pharmacy.id === defaultPharmacyId) ? defaultPharmacyId : "";
  const [form, setForm, resetForm, restoredDraft, choosePharmacy] = useTransactionDraft("payment", () => edit ? { ...edit, request_id: newRequestId() } : blankPayment(data, eligibleDefaultPharmacyId), { editId: edit?.id, defaultPharmacyId: eligibleDefaultPharmacyId, onChoosePharmacy, repair });
  const balance = balances.find((row) => row.pharmacy_id === form.pharmacy_id)?.balance || 0;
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
    {restoredDraft && <p className="wide form-note" role="status">Draf dipulihkan. Periksa sebelum menyimpan.</p>}
    <div className="wide payment-context"><Lookup label="Apotek" value={form.pharmacy_id} set={choosePharmacy} options={pharmacies} placeholder="Cari nama atau kode apotek" required />
      {form.pharmacy_id && <div className="payment-balance"><span>{billBalance < 0 ? "Kelebihan pembayaran" : edit ? "Tagihan sebelum catatan ini" : "Sisa tagihan"}</span><strong>{money.format(Math.abs(billBalance))}</strong></div>}
    </div>
    <div className="wide payment-amount">
      <Field label="Pembayaran diterima (Rp)" type="number" value={form.amount_paid} set={(amount_paid) => setForm({ ...form, amount_paid })} required />
      <div className="full-payment-action"><button type="button" className="secondary" disabled={!form.pharmacy_id || !due || pendingPayment} onClick={() => setForm({ ...form, amount_paid: String(due) })}>Bayar lunas</button></div>
      {pendingPayment && <small className="wide stock-hint">Ada pembayaran di antrean. Tunggu sinkronisasi.</small>}
    </div>
    {form.pharmacy_id && proposed > 0 && <div className={`wide payment-preview${resultingBalance < 0 ? " warning" : ""}`} role="status"><span>{resultingBalance < 0 ? "Kelebihan pembayaran setelah disimpan" : "Sisa tagihan setelah disimpan"} <strong>{money.format(Math.abs(resultingBalance))}</strong></span>{resultingBalance < 0 && <b>Pembayaran melebihi sisa tagihan. Kelebihan tetap diperbolehkan.</b>}</div>}
    <details className="wide transaction-extra" open={Boolean(edit || repair || restoredDraft)} onInvalidCapture={(event) => { event.currentTarget.open = true; }}><summary>Tanggal & catatan <span>{form.date}</span></summary><div>
      <Field label="Tanggal" type="date" value={form.date} set={(date) => setForm({ ...form, date })} required />
      <Field label="Catatan" value={form.notes} set={(notes) => setForm({ ...form, notes })} wide textarea />
    </div></details>
    <div className="wide payment-summary"><Actions editing={Boolean(edit)} clear={cancel} back={clear} actionLabel={edit ? "Perbarui pembayaran" : "Simpan pembayaran"} /></div>
  </FormGrid>;
}

function SupplierPayments({ data, filters, setFilters, run, businessId }) {
  const [edit, setEdit] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const rows = data.supplierPayments.filter((row) => !filters.month || row.date?.startsWith(filters.month)).sort(byCode);
  const closeForm = () => setFormOpen(false);
  const openForm = (row = null) => { setEdit(row); setFormOpen(true); };
  return <CrudPage title="Pembayaran pemasok" actionLabel="Tambah pembayaran pemasok" formTitle={edit ? "Ubah pembayaran pemasok" : "Tambah pembayaran pemasok"} formOpen={formOpen} onAdd={() => openForm()} closeForm={closeForm} form={<SupplierPaymentForm data={data} edit={edit} clear={closeForm} onSave={(item) => run(() => saveMoneyRecord("supplier_payment", item, businessId), "Pembayaran pemasok tersimpan.")} />} filter={<MonthFilter filters={filters} setFilters={setFilters} />} table={<Table headers={["Kode", "Tanggal", "Pemasok", "Referensi", "Jumlah dibayar (Rp)", "Catatan", "Tindakan"]} rows={rows} render={(row) => [row.code, row.date, row.supplier, row.reference, money.format(row.amount), row.notes, <RowActions name={row.code || "pembayaran pemasok"} deleteLabel="Batalkan" onEdit={() => openForm(row)} onDelete={() => voidRecord("supplier_payment", row, run)} />]} />} />;
}

function SupplierPaymentForm({ data, edit, clear, onSave }) {
  const [form, setForm, resetForm] = useFormDraft("supplier-payment", () => edit ? { ...edit, request_id: newRequestId() } : blankSupplierPayment(data), edit?.id);
  function cancel() {
    resetForm();
    clear?.();
  }
  return <FormGrid onSubmit={async () => { const result = await onSave(form); if (result?.ok) cancel(); return result; }}>
    <Field label="Tanggal" type="date" value={form.date} set={(date) => setForm({ ...form, date })} required />
    <Field label="Pemasok" value={form.supplier} set={(supplier) => setForm({ ...form, supplier })} required />
    <Field label="Jumlah dibayar (Rp)" type="number" value={form.amount} set={(amount) => setForm({ ...form, amount })} required />
    <Field label="Referensi" value={form.reference} set={(reference) => setForm({ ...form, reference })} />
    <Field label="Catatan" value={form.notes} set={(notes) => setForm({ ...form, notes })} wide textarea />
    <Actions editing={Boolean(edit)} clear={cancel} />
  </FormGrid>;
}

function Expenses({ data, filters, setFilters, run, userId, businessId }) {
  const [formOpen, setFormOpen] = useState(false);
  const rows = data.expenses.filter((row) => !filters.month || row.date?.startsWith(filters.month)).sort(byCode);
  return <CrudPage title="Catatan pengeluaran" actionLabel="Tambah pengeluaran" formTitle="Tambah pengeluaran" formOpen={formOpen} onAdd={() => setFormOpen(true)} closeForm={() => setFormOpen(false)} form={<ExpenseForm data={data} onSave={async (item) => {
    const result = await run(() => saveMoneyRecord("expense", item, businessId), "Pengeluaran tersimpan.");
    if (result.ok) setFormOpen(false);
    return result;
  }} />} filter={<MonthFilter filters={filters} setFilters={setFilters} />} table={<Table headers={["Kode", "Tanggal", "Kategori", "Jumlah pengeluaran (Rp)", "Catatan", "Tindakan"]} rows={rows} render={(row) => [row.code, row.date, displayName(row.category), money.format(row.amount), row.notes, <DeleteButton label={`Batalkan pengeluaran ${row.code}`} onClick={() => voidRecord("expense", row, run)} />]} />} />;
}

function ExpenseForm({ data, onSave }) {
  const [form, setForm, resetForm] = useFormDraft("expense", () => blankExpense(data));
  return <FormGrid onSubmit={async () => { const result = await onSave(form); if (result?.ok) resetForm(); return result; }}>
    <Field label="Tanggal" type="date" value={form.date} set={(date) => setForm({ ...form, date })} required />
    <Lookup label="Kategori" value={form.category} set={(category) => setForm({ ...form, category })} options={expenseCategoryOptions} placeholder="Pilih kategori" required />
    <Field label="Jumlah pengeluaran (Rp)" type="number" value={form.amount} set={(amount) => setForm({ ...form, amount })} required />
    <Field label="Catatan" value={form.notes} set={(notes) => setForm({ ...form, notes })} wide textarea />
    <Actions />
  </FormGrid>;
}

function Team({ data, run, userId, userEmail, businessId }) {
  const members = data.businessMembers.slice().sort((a, b) => byText(a.role, b.role) || byText(memberName(a), memberName(b)) || byText(a.user_id, b.user_id));
  const invites = data.businessInvites.slice().sort((a, b) => byText(a.email, b.email));
  return <CrudPage
    title="Akses tim"
    form={<TeamForm onSave={(item) => run(() => {
      return saveTeamInvite({ ...item, business_id: businessId, invited_by: userId });
    }, "Undangan tersimpan.")} />}
    table={<>
      <Table headers={["Nama", "Email", "Peran", "Diundang", "Tindakan"]} rows={invites} render={(row) => [
        row.display_name,
        row.email,
        displayName(row.role),
        row.created_at ? row.created_at.slice(0, 10) : "",
        <DeleteButton label={`Hapus undangan ${row.email}`} onClick={() => run(() => remove("business_invites", row.id, "invite"), "Undangan dihapus.")} />,
      ]} />
      <Table headers={["Nama", "Email", "Peran", "Bergabung", "Tindakan"]} rows={members} render={(row) => [
        memberName(row),
        memberEmail(row, userId, userEmail),
        displayName(row.role),
        row.created_at ? row.created_at.slice(0, 10) : "",
        <div className="row-actions">
          <button className="secondary icon-button" aria-label="Ubah nama anggota" title="Ubah nama anggota" onClick={() => renameTeamMember(row, run)}><Pencil /></button>
          {row.user_id === userId ? <span className="muted">Pemilik</span> : <DeleteButton label={`Hapus anggota ${memberName(row)}`} onClick={() => run(() => removeTeamMember(row, userId), "Anggota tim dihapus.")} />}
        </div>,
      ]} />
    </>}
  />;
}

function TeamForm({ onSave }) {
  const [form, setForm, resetForm] = useFormDraft("team", () => ({ display_name: "", email: "", role: "salesperson" }));
  return <FormGrid onSubmit={async () => { const result = await onSave(form); if (result?.ok) resetForm(); return result; }}>
    <Field label="Nama" value={form.display_name} set={(display_name) => setForm({ ...form, display_name })} />
    <Field label="Email" type="email" value={form.email} set={(email) => setForm({ ...form, email })} required />
    <Lookup label="Peran" value={form.role} set={(role) => setForm({ ...form, role })} options={teamRoleOptions} required />
    <Actions />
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
          <span className="eyebrow">Aktivitas</span>
          <h3>Ringkasan harian staf penjualan</h3>
        </div>
        <Field label="Tanggal" type="date" value={date} set={setDate} />
      </div>
    </section>
    <Table headers={["Nama", "Jumlah pengiriman", "Laporan penjualan", "Terjual (unit)", "Jumlah pembayaran", "Pembayaran diterima (Rp)"]} rows={summary} render={(row) => [
      row.name,
      row.deliveries,
      row.sales,
      row.sold,
      row.payment_count,
      money.format(row.payments),
    ]} />
    <h3>Riwayat aktivitas</h3>
    <Table headers={["Waktu", "Staf", "Tindakan", "Catatan", "Rincian"]} rows={logs} render={(row) => [
      row.created_at ? new Date(row.created_at).toLocaleString("id-ID") : "",
      creatorName(data, row.actor_id),
      `${displayName(row.action)} ${displayName(row.entity)}`,
      row.record_code || "",
      auditDetails(row.details),
    ]} />
  </>;
}

function Finance({ data, filters, setFilters }) {
  const t = totals(data, filters);
  const cashbook = financeCashbookRows(data, filters);
  const cashIn = cashbook.reduce((total, row) => total + row.cash_in, 0);
  const operatingOut = cashbook.filter((row) => row.type === "Expense").reduce((total, row) => total + row.cash_out, 0);
  const supplierOut = cashbook.filter((row) => row.type === "Supplier payment").reduce((total, row) => total + row.cash_out, 0);
  const cashOut = operatingOut + supplierOut;
  const netCash = cashIn - cashOut;
  return <>
    <section className="panel toolbar-panel">
      <div className="section-head">
        <div>
          <span className="eyebrow">Keuangan</span>
          <h3>Keuangan</h3>
        </div>
      </div>
      <div className="filters">
        <MonthFilter filters={filters} setFilters={setFilters} />
        <Lookup label="Apotek" value={filters.pharmacyId} set={(pharmacyId) => setFilters({ ...filters, pharmacyId })} options={data.pharmacies} placeholder="Semua apotek" />
      </div>
    </section>
    <p className="muted">Pembayaran pelanggan mengikuti periode dan apotek pilihan. Pembayaran pemasok serta pengeluaran usaha tidak dialokasikan ke apotek, sehingga tetap ditampilkan terpisah sebagai arus kas bersama. Nilai stok dikirim bukan bukti uang dibayarkan. Arus kas tercatat belum tentu sama dengan saldo bank karena kelengkapannya bergantung pada catatan yang dimasukkan.</p>
    <MetricNotes filters={filters} ledger />
    <section className="cards">
      <Metric label="Pembayaran diterima (Rp)" value={money.format(cashIn)} tone="green" />
      <Metric label="Pembayaran pemasok tercatat (Rp)" value={money.format(supplierOut)} tone="red" />
      <Metric label="Pengeluaran usaha tercatat (Rp)" value={money.format(operatingOut)} tone="red" />
      <Metric label="Arus kas tercatat bersih (Rp)" value={money.format(netCash)} tone={netCash < 0 ? "red" : "green"} />
      <Metric label="Nilai stok dikirim (harga beli, bukan kas, Rp)" value={money.format(t.modal_delivered)} />
      <Metric label="Tagihan belum dibayar (Rp)" value={money.format(t.outstanding)} tone="amber" />
      <Metric label="Kredit pelanggan (Rp)" value={money.format(t.credits)} />
      <Metric label={filters.pharmacyId ? "Laba penjualan setelah kerugian stok, belum dialokasikan pengeluaran (Rp)" : "Laba setelah kerugian & pengeluaran (Rp)"} value={money.format(t.profit)} tone={t.profit < 0 ? "red" : "green"} />
      <Metric label="Nilai sisa stok (harga jual, Rp)" value={money.format(t.inventory_value)} />
    </section>
    <h3>Arus kas yang dicatat</h3>
    <Table mobileCards={false} headers={["Tanggal", "Jenis", "Referensi", "Pihak", "Cakupan", "Kas masuk (Rp)", "Kas keluar (Rp)", "Arus bersih (Rp)", "Catatan"]} rows={cashbook} render={(row) => [row.date, displayName(row.type), row.ref, displayName(row.party), row.pharmacy_id ? "Apotek pilihan" : "Bersama (tidak dialokasikan)", money.format(row.cash_in), money.format(row.cash_out), money.format(row.cash_in - row.cash_out), row.notes]} />
  </>;
}

function Reports({ data, filters, setFilters }) {
  const invalidRange = Boolean(filters.startDate && filters.endDate && filters.startDate > filters.endDate);
  const stockRows = stockReportRows(data, filters);
  const balanceRows = balanceReportRows(data, filters);
  const t = totals(data, filters);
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
      <section className="panel">
        <div className="section-head">
          <h3>Laporan stok &amp; tagihan</h3>
          <div className="inline">
            <button disabled={invalidRange} onClick={() => exportMonthlyReport(filters, summary, stockRows, moneyRows)}>CSV ringkasan</button>
            <button disabled={invalidRange} onClick={() => exportCsv("stock-report", stockRows, ["pharmacy", "product", "last_stock", "sent", "sold", "returned", "remaining", "inventory_value", "omzet", "modal", "modal_delivered", "modal_sold", "modal_remaining", "stock_loss", "profit"], filters)}>CSV stok</button>
            <button disabled={invalidRange} onClick={() => exportCsv("balance-report", balanceRows, ["pharmacy", "inventory_value", "omzet", "modal", "modal_delivered", "modal_sold", "modal_remaining", "paid", "balance"], filters)}>CSV tagihan</button>
          </div>
        </div>
        <div className="filters">
          <MonthFilter filters={filters} setFilters={setFilters} />
          <Lookup label="Apotek" value={filters.pharmacyId} set={(pharmacyId) => setFilters({ ...filters, pharmacyId })} options={data.pharmacies} placeholder="Semua apotek" />
          <Field label="Dari tanggal" type="date" value={filters.startDate} set={(startDate) => setFilters({ ...filters, month: "", startDate })} />
          <Field label="Sampai tanggal" type="date" value={filters.endDate} set={(endDate) => setFilters({ ...filters, month: "", endDate })} />
          <button className="secondary" onClick={() => setFilters({ month: "", pharmacyId: "", startDate: "", endDate: "" })}>Reset filter</button>
        </div>
      </section>
      {invalidRange && <div className="error-panel" role="alert"><strong>Rentang tanggal tidak valid.</strong><span>Tanggal mulai harus sama dengan atau sebelum tanggal akhir.</span></div>}
      <MetricNotes filters={filters} />
      <p className="muted">Ringkasan, tabel, dan ekspor mengikuti apotek pilihan. {filters.month && "Pendapatan pada tabel apotek mencakup seluruh catatan sampai akhir bulan. "}Pembayaran, laba penjualan, retur, dan pengeluaran mengikuti periode pilihan. Pengeluaran bersama belum dialokasikan ke apotek.</p>
      <section className="cards">{summary.map(([label, value]) => <Metric key={label} label={label} value={value} />)}</section>
      <h3>Laporan stok</h3>
      <Table mobileCards={false} headers={["Apotek", "Produk", "Stok awal (unit)", "Dikirim (unit)", "Terjual (unit)", "Diretur (unit)", "Sisa stok (unit)", "Kerugian stok rusak/kedaluwarsa (Rp)"]} rows={stockRows} render={(row) => [row.pharmacy, row.product, row.last_stock, row.sent, row.sold, row.returned, row.remaining, money.format(row.stock_loss)]} />
      <h3>Penjualan &amp; pembayaran apotek</h3>
      <Table mobileCards={false} headers={["Apotek", pharmacyRevenueLabel, "Pembayaran diterima (Rp)", balanceLabel(filters), "Nilai stok sebelum penjualan & retur (Rp)", "Nilai stok dikirim (harga beli, Rp)", "Laba penjualan (Rp)", "Pembayaran dikurangi HPP (Rp)"]} rows={moneyRows} render={(row) => [row.pharmacy, money.format(row.omzet), money.format(row.paid), money.format(row.balance), money.format(row.modal), money.format(row.modal_delivered), money.format(row.profit), money.format(row.cash_earned)]} />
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
  return <ShellMessage title="FIFA Herbal" text="Masuk untuk menyinkronkan data usaha Anda." theme={theme} toggleTheme={toggleTheme}>
    <form className="auth-card" aria-busy={Boolean(pending)} onSubmit={(event) => { event.preventDefault(); return submit(event.nativeEvent.submitter?.value || "signin"); }}>
      <label>Email<input type="email" autoComplete="username" required disabled={Boolean(pending)} value={email} onChange={(event) => setEmail(event.target.value)} /></label>
      <label>Kata sandi<input type="password" autoComplete="current-password" required disabled={Boolean(pending)} value={password} onChange={(event) => setPassword(event.target.value)} /></label>
      <div className="inline">
        <button type="submit" value="signin" disabled={Boolean(pending)}>{pending === "signin" ? "Masuk…" : "Masuk"}</button>
        <button type="submit" value="signup" className="secondary" disabled={Boolean(pending)}>{pending === "signup" ? "Membuat akun…" : "Buat akun"}</button>
        <button type="button" className="secondary" disabled={Boolean(pending)} onClick={() => submit("resend")}>{pending === "resend" ? "Mengirim…" : "Kirim ulang konfirmasi"}</button>
      </div>
      {message && <p className="muted" role="status">{message}</p>}
      <small className="muted">Versi {APP_VERSION}</small>
    </form>
  </ShellMessage>;
}

function SetupMissing({ theme, toggleTheme }) {
  return <ShellMessage title="Konfigurasi Supabase diperlukan" text="Tambahkan VITE_SUPABASE_URL dan VITE_SUPABASE_PUBLISHABLE_KEY pada .env lokal serta variabel lingkungan Vercel." theme={theme} toggleTheme={toggleTheme} />;
}

function ShellMessage({ title, text, children, theme, toggleTheme }) {
  return <div className="center-screen">
    <section className="panel narrow shell-card">
      <div className="shell-actions"><ThemeToggle theme={theme} toggleTheme={toggleTheme} /></div>
      <div className="brand-block shell-brand">
        <div className="brand-mark"><Leaf /></div>
        <div>
          <h1>{title}</h1>
          <p className="muted">{text}</p>
        </div>
      </div>
      {children}
    </section>
  </div>;
}

function CrudPage({ title, form, table, search, query, setQuery, searchOptions = [], filter, actionLabel = "Tambah", formTitle = title, formOpen = false, onAdd, closeForm }) {
  return <>
    <section className="panel toolbar-panel">
      <div className="section-head">
        {title && <div>
          <h3>{title}</h3>
        </div>}
        {onAdd && <button type="button" onClick={onAdd}><Plus /> <span>{actionLabel}</span></button>}
      </div>
      {!onAdd && form}
    </section>
    {onAdd && <Dialog title={formTitle} open={formOpen} onClose={closeForm}>{form}</Dialog>}
    {(search || filter) && <section className="filters">{search && <Field label={search} type="search" value={query} set={setQuery} options={searchOptions} />}{filter}</section>}
    {table}
  </>;
}

function Dialog({ title, open, onClose, children }) {
  const pageVisible = React.useContext(PageVisibility);
  const shown = Boolean(open && pageVisible);
  const dialogRef = useRef(null);
  const triggerRef = useRef(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (shown && !dialog.open) {
      triggerRef.current = document.activeElement;
      dialog.showModal();
      window.dispatchEvent(new Event("herbal-dialog-open"));
      document.body.classList.add("dialog-open");
    } else if (!shown && dialog.open) {
      dialog.close();
      document.body.classList.remove("dialog-open");
      if (triggerRef.current?.isConnected) triggerRef.current.focus({ preventScroll: true });
    }
    return () => document.body.classList.remove("dialog-open");
  }, [shown]);
  function close() {
    if (dialogRef.current?.querySelector('form[aria-busy="true"]')) return;
    onClose?.();
    returnToStart();
  }
  function containFocus(event) {
    if (event.key !== "Tab") return;
    const controls = [...dialogRef.current.querySelectorAll('button, input, select, textarea, [tabindex="0"]')]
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
  return createPortal(<dialog ref={dialogRef} className="dialog-panel" aria-label={title} onKeyDown={containFocus} onCancel={(event) => { event.preventDefault(); close(); }}>
    <div className="dialog-head">
      <div>
        <span className="eyebrow">{title === "Semua halaman" || title === "Detail apotek" ? "Workspace" : "Catatan"}</span>
        <h3>{title}</h3>
      </div>
      <button type="button" className="secondary icon-button" aria-label="Tutup dialog" onClick={close}><X /></button>
    </div>
    {children}
  </dialog>, document.body);
}

function useFormDraft(kind, initial, recordId = "new") {
  const scope = React.useContext(FormDraftScope);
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
  function choosePharmacy(pharmacy_id) {
    const next = { ...form, pharmacy_id };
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
    <p className="form-hint" role="status" aria-live="polite">{busy ? "Menyimpan data…" : "Kolom bertanda * wajib diisi."}</p>
    <fieldset disabled={busy}>{children}</fieldset>
    {error && <div className="error-panel" role="alert"><strong>Data belum berhasil disimpan.</strong><span>{error}</span><span>Isian Anda tetap tersimpan di formulir. Periksa lalu coba lagi.</span></div>}
  </form>;
}

function Field({ label, value, set, type = "text", required = false, wide = false, textarea = false, options = [], min, max, hint, stepper = false, stepperLabel = label }) {
  const Tag = textarea ? "textarea" : "input";
  const numeric = type === "number";
  const digits = numeric ? digitsOnly(value) : "";
  const listId = useId();
  const inputRef = useRef(null);
  useEffect(() => {
    const amount = Number(digits);
    inputRef.current?.setCustomValidity(numeric && digits && min != null && amount < Number(min) ? `${label} minimal ${min}.` : numeric && digits && max != null && amount > Number(max) ? `${label} maksimal ${max}.` : "");
  }, [digits, numeric, min, max, label]);
  const choices = [...new Set(options.filter(Boolean).map(String))].sort(byText);
  if (!textarea && type === "search" && choices.length) {
    return <Lookup label={label} value={value || ""} set={set} options={choices.map((name) => ({ id: name, name: displayName(name) }))} placeholder="Cari" freeform className={wide ? "wide" : ""} />;
  }
  const caption = <span>{label}{required && <span aria-hidden="true"> *</span>}</span>;
  const input = <Tag id={listId} ref={inputRef} aria-describedby={hint ? `${listId}-hint` : undefined} type={numeric ? "text" : type} inputMode={numeric ? "numeric" : undefined} value={numeric ? (digits ? numbers.format(Number(digits)) : "") : value || ""} min={min} max={max} onChange={(event) => set(numeric ? digitsOnly(event.target.value) : event.target.value)} required={required} />;
  const help = hint && <small id={`${listId}-hint`} className="stock-hint">{hint}</small>;
  if (numeric && stepper) {
    const minimum = Number(min ?? 1), maximum = Number(max ?? Infinity), amount = Number(digits || 0);
    return <div className={`quantity-field${wide ? " wide" : ""}`}><label htmlFor={listId}>{caption}</label><div className="quantity-control"><button type="button" className="secondary" aria-label={`Kurangi ${stepperLabel}`} disabled={amount <= minimum || maximum < minimum} onClick={() => set(stepQuantity(digits, -1, minimum, maximum))}>−</button>{input}<button type="button" className="secondary" aria-label={`Tambah ${stepperLabel}`} disabled={amount >= maximum || maximum < minimum} onClick={() => set(stepQuantity(digits, 1, minimum, maximum))}>+</button></div>{help}</div>;
  }
  return <label className={wide ? "wide" : ""}>{caption}{input}{help}</label>;
}

function Lookup({ label, value, set, options, placeholder = "Pilih", required = false, showLabel = true, className = "", freeform = false, optionDetail }) {
  const inputId = useId();
  const inputRef = useRef(null);
  const [portalContainer, setPortalContainer] = useState(null);
  const sorted = useMemo(() => options.map((row) => typeof row === "string" ? { id: row, name: row } : row).filter((row) => row?.id && row?.name).sort(byName), [options]);
  const items = useMemo(() => Combobox.createItems(sorted, { getValue: (row) => row.id, getLabel: (row) => row.name }), [sorted]);
  useEffect(() => setPortalContainer(inputRef.current?.closest("dialog") || document.body), []);
  return <label className={`lookup${className ? ` ${className}` : ""}`}>
    {showLabel && <span>{label}{required && <span aria-hidden="true"> *</span>}</span>}
    <Combobox.Root items={items} value={freeform ? undefined : value || null} inputValue={freeform ? value || "" : undefined} onValueChange={(next) => set(next || "")} onInputValueChange={freeform ? (next) => set(next) : undefined} filter={matchesLookup} required={required} autoHighlight>
      <Combobox.InputGroup className="lookup-control">
        <Combobox.Input ref={inputRef} id={inputId} aria-label={label} placeholder={placeholder} className="lookup-input" type={freeform ? "search" : "text"} title={!freeform ? sorted.find((row) => row.id === value)?.name : undefined} />
      </Combobox.InputGroup>
      <Combobox.Portal container={portalContainer}>
        <Combobox.Positioner className="lookup-positioner" sideOffset={4} align="start">
          <Combobox.Popup className="lookup-options">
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
  </label>;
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

function Lines({ label, rows, products, qtyKey, set, stock, stockLimit, showLots = false }) {
  function update(index, patch) {
    set(rows.map((row, i) => i === index ? { ...row, ...patch } : row));
  }
  const stockText = stock ? (product) => `Sisa stok ${numbers.format(Math.max(0, stock.get(product.id) || 0))} unit` : undefined;
  return <div className="wide line-box" role="group" aria-label={label}>{rows.map((row, index) => {
    const product = products.find((item) => item.id === row.product_id);
    const limit = stockLimit && row.product_id ? stockLimit(row, index) : undefined;
    const detail = stockText && product ? stockText(product) : "";
    return <div className="line" key={index}>
      <details className={`product-picker${product ? " selected" : ""}`} key={row.product_id || "new"} open={!product} onInvalidCapture={(event) => { event.currentTarget.open = true; }}>
        <summary aria-label={product ? `Ganti produk ${product.name}${detail ? `, ${detail}` : ""}` : "Pilih produk"}><span className="product-picker-name"><strong>{product?.name || "Pilih produk"}</strong>{detail && <small>{detail}</small>}</span><span>Ganti</span></summary>
        <Lookup label="Produk" value={row.product_id} set={(product_id) => update(index, product_id === row.product_id ? { product_id } : { product_id, purchase_price: undefined, selling_price: undefined })} options={products} optionDetail={stockText} placeholder="Cari produk" required />
      </details>
      <Field label="Jumlah (unit)" type="number" min="1" max={limit} hint={limit != null && (!stock || limit !== Math.max(0, stock.get(row.product_id) || 0)) ? `Bisa dicatat ${numbers.format(limit)} unit` : undefined} value={row[qtyKey]} set={(value) => update(index, { [qtyKey]: value })} stepper stepperLabel={`jumlah ${product?.name || `baris ${index + 1}`}`} required />
      <button className="secondary icon-button" type="button" aria-label={`Hapus ${product?.name || `baris ${index + 1}`}`} title="Hapus produk" disabled={rows.length === 1} onClick={() => set(rows.filter((_row, i) => i !== index))}><X /></button>
      {showLots && <details className="wide lot-fields"><summary>Batch dan kedaluwarsa (opsional)</summary><div className="summary-grid"><Field label="Nomor batch" value={row.lot_number || ""} set={(lot_number) => update(index, { lot_number })} /><Field label="Tanggal kedaluwarsa" type="date" value={row.expires_on || ""} set={(expires_on) => update(index, { expires_on })} /></div><p className="form-hint">Gunakan pengiriman terpisah bila satu produk berasal dari batch berbeda.</p></details>}
    </div>;
  })}<button className="secondary" type="button" onClick={() => set([...rows, { product_id: "", [qtyKey]: 1 }])}><Plus />Tambah produk</button></div>;
}

function Actions({ editing, clear, actionLabel, back }) {
  function leave(action) { action?.(); returnToStart(); }
  return <div className="wide form-actions"><button type="submit"><Save /> <span>{actionLabel || (editing ? "Perbarui" : "Simpan")}</span></button>{editing && <button type="button" className="secondary" onClick={() => leave(clear)}><X /> <span>Batal ubah</span></button>}{!editing && back && <button type="button" className="secondary" title="Draf tetap tersimpan" onClick={() => leave(back)}>Kembali</button>}</div>;
}

function RowActions({ onEdit, onDelete, name = "catatan", deleteLabel = "Hapus" }) {
  return <div className="row-actions">
    <button className="secondary icon-button" aria-label={`Ubah ${name}`} title={`Ubah ${name}`} onClick={onEdit}><Pencil /></button>
    <DeleteButton onClick={onDelete} label={`${deleteLabel} ${name}`} />
  </div>;
}

function DeleteButton({ onClick, label = "Hapus" }) {
  return <button className="danger icon-button" aria-label={label} title={label} onClick={onClick}><Trash2 /></button>;
}

function Table({ headers, rows, render, className = "", mobileCards = true, resetKey = "", paginate = true }) {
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
    {paginate && <div className="list-pagination" role="group" aria-label="Navigasi halaman tabel"><span role="status">{rows.length ? `${start + 1}–${Math.min(start + pageSize, rows.length)} dari ${numbers.format(rows.length)} catatan` : "0 catatan"}</span>{rows.length > pageSize && <div><button type="button" className="secondary" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Sebelumnya</button><span>Halaman {currentPage + 1} / {lastPage + 1}</span><button type="button" className="secondary" disabled={currentPage === lastPage} onClick={() => setPage(currentPage + 1)}>Berikutnya</button></div>}</div>}
    <div className={classes} role="region" aria-label={`${headers.slice(0, 3).join(", ")} catatan`} tabIndex={0}><table role="table"><thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">#</th>{headers.map((header) => <th scope="col" role="columnheader" className={numericHeader(header) ? "numeric" : ""} key={header}>{header}</th>)}</tr></thead><tbody role="rowgroup">{rows.length ? (paginate ? rows.slice(start, start + pageSize) : rows).map((row, index) => <tr role="row" key={row.id || `${row.pharmacy_id}-${row.product_id}-${index}`}><td role="cell" data-label="#">{numbers.format(start + index + 1)}</td>{render(row).map((cell, cellIndex) => <td role="cell" className={numericHeader(headers[cellIndex]) ? "numeric" : ""} key={cellIndex} data-label={headers[cellIndex]}>{typeof cell === "number" ? numbers.format(cell) : cell}</td>)}</tr>) : <tr role="row"><td role="cell" colSpan={headers.length + 1} className="empty"><strong>Tidak ada data yang sesuai</strong><span>Coba periode atau filter lain. Data baru akan muncul di sini.</span></td></tr>}</tbody></table></div>
  </>;
}

function Metric({ label, value, icon: Icon, tone = "neutral", featured = false, primaryLabel = "", details = [], className = "", compact = false }) {
  const detailContent = details.length > 0 && <div className="metric-details">{details.map((detail) => <div className={`metric-detail tone-${detail.tone || "neutral"}`} key={detail.label}><span>{detail.label}</span><strong>{detail.value}</strong></div>)}</div>;
  return <article className={`metric tone-${tone}${featured ? " featured" : ""}${details.length ? " grouped" : ""}${className ? ` ${className}` : ""}`}>
    <div className="metric-head">
      <span>{label}</span>
      {Icon && <Icon />}
    </div>
    {primaryLabel && <span className="metric-primary-label">{primaryLabel}</span>}
    <strong>{typeof value === "number" ? numbers.format(value) : value}</strong>
    {detailContent && (compact ? <details className="metric-breakdown"><summary aria-label={`Rincian ${label}`}>Rincian</summary>{detailContent}</details> : detailContent)}
  </article>;
}

function MonthFilter({ filters, setFilters }) {
  return <label className="month-filter">Bulan<input type="month" value={filters.month} onClick={(event) => { try { event.currentTarget.showPicker?.(); } catch {} }} onChange={(event) => setFilters({ ...filters, month: event.target.value, startDate: "", endDate: "" })} /></label>;
}

function ItemList({ items }) {
  return <div className="item-list">{items.map((item, index) => <span key={item}><b>{index + 1}</b>{item}</span>)}</div>;
}

function deliveryItemsForBatch(data, batchId) {
  return data.deliveryItems
    .filter((item) => item.batch_id === batchId)
    .sort((a, b) => productName(data, a.product_id).localeCompare(productName(data, b.product_id)));
}

async function loadBusinessContext(user, businessId = "") {
  try {
    const claimedInvites = await acceptBusinessInvites(user);
    if (claimedInvites) await sleep(250);
    let memberships = await loadMemberships(user.id, businessId);
    if (!memberships?.length && claimedInvites) {
      await sleep(750);
      memberships = await loadMemberships(user.id, businessId);
    }

    const membership = memberships?.[0];
    if (!membership) throw Object.assign(new Error("Minta pemilik usaha memeriksa akses Anda."), { code: "business_access_required" });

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
  let query = supabase
    .from("business_members")
    .select("*")
    .eq("user_id", userId);
  if (businessId) query = query.eq("business_id", businessId);
  const { data, error } = await query.order("created_at", { ascending: false }).limit(1);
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
  const [products, pharmacies, deliveryBatches, deliveryItems, salesReports, salesItems, inventoryReturns, payments, supplierPayments, expenses, businessMembers, businessInvites, auditLogs, stockCounts, monthlyReviews, pharmacyFollowups] = await Promise.all([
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
    ownerOnly ? selectOptional("business_invites", businessId, missingInviteSchema) : Promise.resolve([]),
    ownerOnly ? selectOptional("audit_logs", businessId, missingAuditSchema) : Promise.resolve([]),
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
    businessInvites,
    auditLogs,
    stockCounts,
    monthlyReviews,
    pharmacyFollowups,
  };
}

async function acceptBusinessInvites(user) {
  const email = user.email?.trim().toLowerCase();
  if (!email) return 0;
  const { data: invites, error } = await supabase.from("business_invites").select("*").eq("email", email);
  if (error) {
    if (missingInviteSchema(error)) return 0;
    throw error;
  }
  let accepted = 0;
  for (const invite of invites || []) {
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
    await supabase.from("business_invites").delete().eq("id", invite.id);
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
    if (total !== null && rows.length >= total) return rows;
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

async function renameTeamMember(member, run) {
  const display_name = prompt("Nama staf penjualan", member.display_name || "");
  if (display_name === null) return;
  await run(() => saveTeamMemberName(member, display_name), "Nama tersimpan.");
}

async function saveTeamMemberName(member, display_name) {
  const { error } = await supabase
    .from("business_members")
    .update({ display_name: display_name.trim() })
    .eq("business_id", member.business_id)
    .eq("user_id", member.user_id);
  if (error) {
    if (missingNameSchema(error)) throw new Error("Konfigurasi nama belum tersedia. Jalankan supabase/schema.sql terbaru di SQL Editor Supabase, lalu muat ulang.");
    throw error;
  }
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

async function remove(table, id, label = "record") {
  if (!confirm(`Hapus ${displayName(label)} ini?`)) throw new Error("Penghapusan dibatalkan.");
  const { error } = await supabase.from(table).delete().eq("id", id);
  if (error) throw error;
}

async function removeTeamMember(member, currentUserId) {
  if (member.user_id === currentUserId) throw new Error("Anda tidak dapat menghapus akses pemilik milik Anda sendiri.");
  if (!confirm("Hapus anggota tim ini?")) throw new Error("Penghapusan dibatalkan.");
  const { error } = await supabase
    .from("business_members")
    .delete()
    .eq("business_id", member.business_id)
    .eq("user_id", member.user_id);
  if (error) throw error;
}

function voidRecord(kind, row, run) {
  if (!confirm(`Batalkan ${displayName(kind.replace("_", " "))} ${row.code || "ini"}? Catatan lama tetap tersimpan di riwayat.`)) return;
  return run(() => voidDocument(kind, row), "Catatan dibatalkan.");
}

function removeMaster(kind, row, run) {
  if (!confirm(`Hapus ${displayName(kind)} ${row.name}?`)) return;
  return run(() => deleteMasterRecord(kind, row), `${displayName(kind)} dihapus.`);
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

function auditDetails(details) {
  if (!details || typeof details !== "object") return "";
  return Object.entries(details).map(([key, value]) => `${displayName(key)}: ${["reason", "role", "category"].includes(key) ? displayName(value) : value}`).join(", ");
}

function downloadFile(filename, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function toast(setMessage, text) {
  setMessage(text);
  setTimeout(() => setMessage(""), 3500);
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
  if (/request identifier.*different payload/i.test(text)) return "Permintaan ini sudah digunakan untuk data yang berbeda. Muat ulang lalu coba lagi.";
  const returnLimit = text.match(/^Only ([\d.-]+) item\(s\) are available to return\./);
  if (returnLimit) return `Hanya ${returnLimit[1]} unit yang tersedia untuk diretur.`;
  if (/not found|does not exist|Could not find/i.test(text)) {
    return `Konfigurasi data belum tersedia. Jalankan supabase/schema.sql di SQL Editor Supabase, lalu muat ulang. Rincian: ${text}`;
  }
  return text;
}

function missingTeamSchema(error) {
  return /businesses|business_members|business_id/i.test(error?.message || String(error));
}

function missingInviteSchema(error) {
  return /business_invites/i.test(error?.message || String(error));
}

function missingNameSchema(error) {
  return /display_name/i.test(error?.message || String(error));
}

function missingEmailSchema(error) {
  return /\bemail\b/i.test(error?.message || String(error));
}

function missingAuditSchema(error) {
  return /audit_logs/i.test(error?.message || String(error));
}

createRoot(document.getElementById("root")).render(<App />);
if (import.meta.env?.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => { navigator.serviceWorker.register("/sw.js").catch(() => { /* Online entry and form drafts remain available if app-shell caching is blocked. */ }); });
}
