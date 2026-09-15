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
import {
  availableStock,
  balanceReportRows,
  dashboardInsight,
  deliveries,
  emptyData,
  financeCashbookRows,
  inventoryMovementRows,
  makeCode,
  normalizeData,
  pharmacyName,
  productName,
  sales,
  saleOmzet,
  saleProfit,
  stockReportRows,
  today,
  totals,
  validateInventoryReturn,
} from "./reports.js";
import "../styles.css";
import PharmacyDetail from "./PharmacyDetail.jsx";

const THEME_KEY = "herbal_theme";
const digitsOnly = (value) => String(value ?? "").replace(/\D/g, "");
const APP_VERSION = "2026-07-26.3";
const money = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
const numbers = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });
const ownerTabs = ["Dashboard", "Products", "Pharmacies", "Inventory", "Movements", "Deliveries", "Sales", "Returns", "Payments", "Expenses", "Finance", "Reports", "Team", "Audit"];
const salespersonTabs = ["Inventory", "Movements", "Deliveries", "Sales", "Returns", "Payments"];
const navGroups = [
  { label: "Ringkasan", tabs: ["Dashboard"] },
  { label: "Data utama", tabs: ["Products", "Pharmacies"] },
  { label: "Transaksi", tabs: ["Inventory", "Movements", "Deliveries", "Sales", "Returns"] },
  { label: "Finance", tabs: ["Payments", "Expenses", "Finance", "Reports"] },
  { label: "Administrasi", tabs: ["Team", "Audit"] },
];
const tabIcons = {
  Dashboard: LayoutDashboard,
  Products: Package,
  Pharmacies: Building2,
  Inventory: Package,
  Movements: ClipboardList,
  Deliveries: Truck,
  Sales: CircleDollarSign,
  Returns: Package,
  Payments: WalletCards,
  Expenses: ReceiptText,
  Finance: WalletCards,
  Reports: BarChart3,
  Team: Users,
  Audit: ClipboardList,
};
const insightLabels = {
  topProducts: "Produk terlaris (unit)",
  topNetMargin: "Produk menurut laba setelah kerugian stok (Rp)",
  lowStock: "Stok tersisa 1–5 unit",
  topUnpaid: "Apotek menurut sisa tagihan (Rp)",
  monthlyOmzet: "Pendapatan penjualan bulanan (Rp)",
  expenseBreakdown: "Pengeluaran menurut kategori (Rp)",
  bestPharmacy: "Apotek menurut pendapatan penjualan (Rp)",
  slowMoving: "Stok tanpa penjualan menurut sisa unit",
};
const insightOptions = Object.entries(insightLabels).map(([id, name]) => ({ id, name }));
const movementTypeOptions = [{ id: "all", name: "Semua mutasi" }, ...["Delivery", "Sale", "Return"].map((name) => ({ id: name, name: displayName(name) }))];
const inventoryReturnReasonOptions = [{ id: "damaged", name: "Rusak" }, { id: "expired", name: "Kedaluwarsa" }];
const expenseCategoryOptions = ["Gasoline", "Hospitality", "Food & Drink"].map((name) => ({ id: name, name: displayName(name) }));
const teamRoleOptions = [{ id: "salesperson", name: "Staf penjualan" }, { id: "owner", name: "Pemilik" }];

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
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => setSession(nextSession));
    return () => data.subscription.unsubscribe();
  }, []);

  const toggleTheme = () => setTheme((value) => value === "dark" ? "light" : "dark");

  if (!hasSupabaseConfig) return <SetupMissing theme={theme} toggleTheme={toggleTheme} />;
  if (!authReady) return <ShellMessage title="Memuat" text="Memeriksa akun..." theme={theme} toggleTheme={toggleTheme} />;
  if (!session) return <AuthScreen theme={theme} toggleTheme={toggleTheme} />;
  return <Tracker user={session.user} theme={theme} toggleTheme={toggleTheme} />;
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
  const [route, setRoute] = useState(() => new URLSearchParams(location.hash.slice(1)));
  const activeTab = route.get("page") || "Dashboard";
  const detailPharmacyId = route.get("pharmacy") || "";
  function navigate(tab, pharmacyId = "") {
    const next = new URLSearchParams({ page: tab });
    if (pharmacyId) next.set("pharmacy", pharmacyId);
    location.hash = next.toString();
    setRoute(next);
  }
  const setActiveTab = (tab) => navigate(tab);
  const openPharmacy = (id) => navigate("Pharmacies", id);
  useEffect(() => {
    const syncRoute = () => setRoute(new URLSearchParams(location.hash.slice(1)));
    window.addEventListener("hashchange", syncRoute);
    return () => window.removeEventListener("hashchange", syncRoute);
  }, []);
  const [data, setData] = useState(emptyData());
  const [business, setBusiness] = useState(null);
  const [role, setRole] = useState("");
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [loadError, setLoadError] = useState("");
  const [filters, setFilters] = useState({ month: today().slice(0, 7), pharmacyId: "", productId: "", startDate: "", endDate: "" });
  const [insight, setInsight] = useState("topNetMargin");
  const [quickPharmacyId, setQuickPharmacyId] = useState("");
  const [quickAction, setQuickAction] = useState({ tab: "", key: 0 });
  const ownerVisibleTabs = business?.id ? ownerTabs : ownerTabs.filter((tab) => tab !== "Team");
  const visibleTabs = role ? (role === "salesperson" ? salespersonTabs : ownerVisibleTabs) : [];
  const isOwner = role === "owner";

  async function refresh({ quiet = false } = {}) {
    if (!quiet) setLoading(true);
    try {
      const context = await loadBusinessContext(user);
      setBusiness(context.business);
      setRole(context.role);
      setData(normalizeData(await loadAll(context.business?.id, context.role)));
      setLoadError("");
    } catch (error) {
      setLoadError(friendlySupabaseError(error));
      toast(setMessage, friendlySupabaseError(error));
    } finally {
      if (!quiet) setLoading(false);
    }
  }

  useEffect(() => {
    setData(emptyData());
    setBusiness(null);
    setRole("");
    refresh();
    const sync = () => refresh({ quiet: true });
    window.addEventListener("focus", sync);
    const timer = setInterval(() => {
      if (!document.hidden) sync();
    }, 30000);
    return () => {
      window.removeEventListener("focus", sync);
      clearInterval(timer);
    };
  }, [user.id]);

  useEffect(() => {
    if (visibleTabs.length && !visibleTabs.includes(activeTab)) setActiveTab(visibleTabs[0]);
  }, [activeTab, visibleTabs.join("|")]);

  const hasData = Object.entries(data).some(([key, rows]) => key !== "businessMembers" && rows.length);

  async function run(action, success = "Tersimpan.") {
    try {
      const value = await action();
      await refresh();
      toast(setMessage, success);
      return { ok: true, value };
    } catch (error) {
      toast(setMessage, friendlySupabaseError(error));
      return { ok: false, error };
    }
  }

  function openQuick(tab, pharmacyId = quickPharmacyId) {
    setQuickPharmacyId(pharmacyId);
    setActiveTab(tab);
    setQuickAction({ tab, key: Date.now() });
  }

  return (
    <div className="app">
      <a className="skip-link" href="#workspace" onClick={(event) => { event.preventDefault(); document.getElementById("workspace")?.focus(); }}>Langsung ke area kerja</a>
      <AppSidebar user={user} tabs={visibleTabs} activeTab={activeTab} setActiveTab={setActiveTab} />
      <main className="content" id="workspace" tabIndex={-1}>
        <Topbar activeTab={activeTab} loading={loading} loadError={loadError} hasData={hasData} message={message} theme={theme} toggleTheme={toggleTheme} />
        {loadError && <section className="error-panel" role="alert"><strong>Data belum berhasil diperbarui.</strong><span>{loadError}</span><button className="secondary" onClick={() => refresh()}>Coba lagi</button></section>}
        {loading && !role && <section className="panel" role="status">Memuat area kerja…</section>}
        {role === "salesperson" && <SalespersonWorkflow data={data} userId={user.id} pharmacyId={quickPharmacyId} setPharmacyId={setQuickPharmacyId} openQuick={openQuick} />}
        {isOwner && <section className="tab-page" hidden={activeTab !== "Dashboard"}><Dashboard data={data} filters={filters} setFilters={setFilters} insight={insight} setInsight={setInsight} openQuick={openQuick} openPharmacy={openPharmacy} /></section>}
        {isOwner && <section className="tab-page" hidden={activeTab !== "Products"}><Products data={data} run={run} userId={user.id} businessId={business?.id} /></section>}
        {isOwner && <section className="tab-page" hidden={activeTab !== "Pharmacies"}><Pharmacies data={data} run={run} userId={user.id} businessId={business?.id} openPharmacy={openPharmacy} />{detailPharmacyId && <Dialog title="Detail apotek" open={activeTab === "Pharmacies"} onClose={() => navigate("Pharmacies")}><PharmacyDetail data={data} pharmacyId={detailPharmacyId} openQuick={openQuick} Table={Table} Metric={Metric} /></Dialog>}</section>}
        <section className="tab-page" hidden={activeTab !== "Inventory"}><Inventory data={data} /></section>
        <section className="tab-page" hidden={activeTab !== "Movements"}><InventoryMovements data={data} filters={filters} setFilters={setFilters} showCreator={isOwner} /></section>
        <section className="tab-page" hidden={activeTab !== "Deliveries"}><Deliveries data={data} filters={filters} setFilters={setFilters} run={run} userId={user.id} businessId={business?.id} defaultPharmacyId={quickPharmacyId} quickActionKey={quickAction.tab === "Deliveries" ? quickAction.key : 0} canCreate canManage={isOwner} /></section>
        <section className="tab-page" hidden={activeTab !== "Sales"}><Sales data={data} filters={filters} setFilters={setFilters} run={run} userId={user.id} businessId={business?.id} defaultPharmacyId={quickPharmacyId} quickActionKey={quickAction.tab === "Sales" ? quickAction.key : 0} canDelete={isOwner} /></section>
        <section className="tab-page" hidden={activeTab !== "Returns"}><InventoryReturns data={data} filters={filters} setFilters={setFilters} run={run} userId={user.id} businessId={business?.id} defaultPharmacyId={quickPharmacyId} quickActionKey={quickAction.tab === "Returns" ? quickAction.key : 0} canDelete={isOwner} /></section>
        <section className="tab-page" hidden={activeTab !== "Payments"}><Payments data={data} filters={filters} setFilters={setFilters} run={run} userId={user.id} businessId={business?.id} defaultPharmacyId={quickPharmacyId} quickActionKey={quickAction.tab === "Payments" ? quickAction.key : 0} canDelete={isOwner} /></section>
        {isOwner && <section className="tab-page" hidden={activeTab !== "Expenses"}><Expenses data={data} filters={filters} setFilters={setFilters} run={run} userId={user.id} businessId={business?.id} /></section>}
        {isOwner && <section className="tab-page" hidden={activeTab !== "Finance"}><Finance data={data} filters={filters} setFilters={setFilters} /></section>}
        {isOwner && <section className="tab-page" hidden={activeTab !== "Reports"}><Reports data={data} filters={filters} setFilters={setFilters} /></section>}
        {isOwner && <section className="tab-page" hidden={activeTab !== "Team"}><Team data={data} run={run} userId={user.id} userEmail={user.email} businessId={business?.id} /></section>}
        {isOwner && <section className="tab-page" hidden={activeTab !== "Audit"}><Audit data={data} /></section>}
      </main>
    </div>
  );
}

function AppSidebar({ user, tabs, activeTab, setActiveTab }) {
  const [menuOpen, setMenuOpen] = useState(false);
  function navigate(tab) {
    setActiveTab(tab);
    setMenuOpen(false);
    requestAnimationFrame(() => {
      document.getElementById("workspace")?.focus({ preventScroll: true });
      window.scrollTo({ top: 0 });
    });
  }
  const navigation = <nav aria-label="Navigasi utama">
    {navGroups.map((group) => {
      const visibleGroupTabs = group.tabs.filter((tab) => tabs.includes(tab));
      if (!visibleGroupTabs.length) return null;
      return <div className="nav-group" role="group" aria-label={displayName(group.label)} key={group.label}>
        <span className="nav-group-label" aria-hidden="true">{displayName(group.label)}</span>
        {visibleGroupTabs.map((tab) => {
          const Icon = tabIcons[tab];
          return <button key={tab} className={activeTab === tab ? "active" : ""} aria-current={activeTab === tab ? "page" : undefined} onClick={() => navigate(tab)}><Icon /> <span>{displayName(tab)}</span></button>;
        })}
      </div>;
    })}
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
      <button className="ghost sign-out" onClick={() => supabase.auth.signOut()}><LogOut /> <span>Keluar</span></button>
    </div>
  </aside>
    <nav className="mobile-nav" aria-label="Halaman utama">
      {["Sales", "Deliveries", "Payments", "Inventory"].filter((tab) => tabs.includes(tab)).map((tab) => {
        const Icon = tabIcons[tab];
        return <button key={tab} aria-current={activeTab === tab ? "page" : undefined} onClick={() => navigate(tab)}><Icon /><span>{displayName(tab)}</span></button>;
      })}
      <button aria-label="Semua halaman" aria-haspopup="dialog" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><Menu /><span>Menu</span></button>
    </nav>
    <Dialog title="Semua halaman" open={menuOpen} onClose={() => setMenuOpen(false)}>
      <div className="menu-navigation">{navigation}</div>
      <div className="sidebar-footer"><p className="account-email">{user.email}</p><button className="secondary" onClick={() => supabase.auth.signOut()}><LogOut />Keluar</button></div>
    </Dialog>
  </>;
}

function Topbar({ activeTab, loading, loadError, hasData, message, theme, toggleTheme }) {
  return <div className="topbar">
    <div>
      <span className="eyebrow">FIFA Herbal / Area kerja</span>
      <h2>{displayName(activeTab)}</h2>
    </div>
    <div className="topbar-actions">
      <span role="status" className={`sync-pill ${loading || loadError ? "loading" : hasData ? "ok" : "empty"}`}><span />{loading ? "Memperbarui…" : loadError ? "Pembaruan gagal" : hasData ? "Data terbaru" : "Belum ada data"}</span>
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

function Dashboard({ data, filters, setFilters, insight, setInsight, openQuick, openPharmacy }) {
  const t = totals(data, filters);
  const rows = dashboardInsight(data, filters, insight);
  const max = Math.max(1, ...rows.map((row) => Math.abs(row.value)));
  const metricGroups = [
    {
      className: "metric-sales-collection", label: "Penjualan & pembayaran", primaryLabel: "Pendapatan penjualan (Rp)", value: money.format(t.omzet), icon: CircleDollarSign, tone: "green",
      details: [
        { label: "Pembayaran diterima (Rp)", value: money.format(t.paid), tone: "green" },
        { label: balanceLabel(filters), value: money.format(t.unpaid), tone: "amber" },
      ],
    },
    {
      className: "metric-profit", label: "Laba", primaryLabel: "Laba setelah kerugian & pengeluaran (Rp)", value: money.format(t.profit), icon: BarChart3, tone: Number(t.profit) < 0 ? "red" : "green",
      details: [
        { label: "Laba penjualan (Rp)", value: money.format(t.gross_profit), tone: "green" },
        { label: "Pengeluaran", value: money.format(t.expenses), tone: "red" },
        { label: "Pembayaran dikurangi HPP & pengeluaran (Rp)", value: money.format(t.cash_earned), tone: "green" },
      ],
    },
    {
      label: "Stok", primaryLabel: "Sisa stok (unit)", value: t.remaining, icon: Package,
      details: [
        { label: filters.month ? "Dikirim bulan ini (unit)" : "Dikirim (unit)", value: t.sent },
        { label: filters.month ? "Terjual bulan ini (unit)" : "Terjual (unit)", value: t.sold, tone: "green" },
        { label: filters.month ? "Diretur bulan ini (unit)" : "Diretur (unit)", value: t.returned, tone: "red" },
      ],
    },
    {
      label: "Nilai stok (harga beli)", primaryLabel: "Nilai stok sebelum penjualan & retur (Rp)", value: money.format(t.modal), icon: WalletCards,
      details: [
        { label: "Nilai stok dikirim (harga beli, Rp)", value: money.format(t.modal_delivered) },
        { label: "Harga pokok penjualan (Rp)", value: money.format(t.modal_sold) },
      ],
    },
    {
      label: "Kerugian stok", primaryLabel: "Kerugian stok rusak/kedaluwarsa (Rp)", value: money.format(t.stock_loss), icon: ReceiptText, tone: "red",
      details: [
        { label: "Dihitung dari harga beli", value: money.format(t.stock_loss), tone: "red" },
      ],
    },
  ];
  return (
    <>
      <section className="dashboard-hero">
        <div className="dashboard-copy">
          <span className="eyebrow">Kinerja usaha</span>
          <h3>Ringkasan {filters.month || "seluruh periode"}</h3>
        </div>
        <MonthFilter filters={filters} setFilters={setFilters} />
      </section>
      <div className="workspace-actions" aria-label="Catat transaksi">
        <button onClick={() => openQuick("Sales")}><Plus />Catat penjualan</button>
        <button className="secondary" onClick={() => openQuick("Deliveries")}><Truck />Pengiriman</button>
        <button className="secondary" onClick={() => openQuick("Payments")}><WalletCards />Pembayaran</button>
        <button className="secondary" onClick={() => openQuick("Returns")}><Package />Retur</button>
      </div>
      <MetricNotes filters={filters} />
      <section className="dashboard-layout">
        {metricGroups.map((card) => <Metric key={card.label} className={card.className} {...card} />)}
        <section className="panel insight-panel">
          <div className="section-head">
            <div>
              <span className="eyebrow">Analisis</span>
              <h3>{insightLabels[insight]}</h3>
            </div>
            <Lookup label="Analisis ringkasan" showLabel={false} className="compact-lookup" value={insight} set={setInsight} options={insightOptions} />
          </div>
          <p className="muted">{insight === "monthlyOmzet" ? "Enam bulan terakhir yang memiliki penjualan; tidak mengikuti pilihan periode." : insight === "topProducts" && filters.month ? `Penjualan produk pada ${filters.month}.` : ["bestPharmacy", "expenseBreakdown", "topUnpaid"].includes(insight) && filters.month ? `Seluruh catatan sampai ${filters.month}.` : `Periode: ${reportPeriod(filters)}. Stok merupakan saldo akhir periode; jika memakai rentang tanggal, hanya mutasi dalam rentang tersebut yang dihitung.`}</p>
          {insight === "topNetMargin" && <p className="muted">Pendapatan penjualan dikurangi harga pokok penjualan dan kerugian stok rusak/kedaluwarsa. Belum dikurangi pengeluaran usaha bersama.</p>}
          <div className="bars">
            {rows.length ? rows.map((row) => (
              <div className="bar-row" key={row.label}>
                <span>{insight === "expenseBreakdown" ? displayName(row.label) : row.label}</span>
                <div className="bar-track"><div style={{ width: `${(Math.abs(row.value) / max) * 100}%`, background: row.value < 0 ? "var(--brand)" : undefined }} /></div>
                <strong>{insight.includes("Unpaid") || ["topNetMargin", "topUnpaid", "monthlyOmzet", "expenseBreakdown", "bestPharmacy"].includes(insight) ? money.format(row.value) : numbers.format(row.value)}</strong>
              </div>
            )) : <p className="empty-state">Tidak ada transaksi pada periode ini. Pilih bulan lain atau catat transaksi.</p>}
          </div>
        </section>
      </section>
    </>
  );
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
    setEdit(null);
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
      form={<ProductForm data={data} edit={edit} clear={closeForm} onSave={(item) => run(() => saveProduct(item, userId, businessId), "Produk tersimpan.")} />}
      table={<Table headers={["Kode", "Produk", "Pemasok", "Harga beli (Rp/unit)", "Harga jual (Rp/unit)", "Catatan", "Tindakan"]} rows={rows} render={(row) => [
        row.code, row.name, row.supplier_name, money.format(row.purchase_price), money.format(row.selling_price), row.notes,
        <RowActions name={row.name || row.code || saleCode(data, row) || "catatan"} onEdit={() => openForm(row)} onDelete={() => run(() => removeProduct(row, businessId, userId), "Produk dihapus.")} />,
      ]} />}
    />
  );
}

function ProductForm({ data, edit, clear, onSave }) {
  const [form, setForm] = useState(blankProduct(data));
  const [saving, submit] = useSubmitLock();
  useEffect(() => setForm(edit || blankProduct(data)), [edit, data.products.length]);
  function cancel() {
    setForm(blankProduct(data));
    clear?.();
  }
  return <FormGrid onSubmit={() => submit(() => onSave(form), cancel)}>
    <Field label="Nama produk" value={form.name} set={(name) => setForm({ ...form, name })} required />
    <Field label="Pemasok" value={form.supplier_name} set={(supplier_name) => setForm({ ...form, supplier_name })} />
    <Field label="Harga beli (Rp/unit)" type="number" value={form.purchase_price} set={(purchase_price) => setForm({ ...form, purchase_price })} required />
    <Field label="Harga jual (Rp/unit)" type="number" value={form.selling_price} set={(selling_price) => setForm({ ...form, selling_price })} required />
    <Field label="Catatan" value={form.notes} set={(notes) => setForm({ ...form, notes })} wide textarea />
    <Actions editing={Boolean(edit)} clear={cancel} disabled={saving} />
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
    setEdit(null);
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
      form={<PharmacyForm data={data} edit={edit} clear={closeForm} onSave={(item) => run(() => savePharmacy(item, userId, businessId), "Apotek tersimpan.")} />}
      table={<><p className="muted">Seluruh transaksi tercatat. Sisa tagihan positif berarti belum dibayar; negatif berarti kelebihan pembayaran.</p><Table headers={["Kode", "Apotek", "Sisa stok (unit)", "Sisa tagihan (Rp)", "Tindakan"]} rows={rows} render={(row) => [
        row.code, <button className="text-link" onClick={() => openPharmacy(row.id)}>{row.name}</button>, stock.get(row.id) || 0, money.format(balances.get(row.id)?.balance || 0),
        <RowActions name={row.name} onEdit={() => openForm(row)} onDelete={() => run(() => removePharmacy(row, businessId, userId), "Apotek dihapus.")} />,
      ]} /></>}
    />
  );
}

function PharmacyForm({ data, edit, clear, onSave }) {
  const [form, setForm] = useState(blankPharmacy(data));
  const [saving, submit] = useSubmitLock();
  useEffect(() => setForm(edit || blankPharmacy(data)), [edit, data.pharmacies.length]);
  function cancel() {
    setForm(blankPharmacy(data));
    clear?.();
  }
  return <FormGrid onSubmit={() => submit(() => onSave(form), cancel)}>
    <Field label="Nama apotek" value={form.name} set={(name) => setForm({ ...form, name })} required />
    <Field label="Nama kontak" value={form.contact_person} set={(contact_person) => setForm({ ...form, contact_person })} />
    <Field label="Nomor telepon" value={form.phone_number} set={(phone_number) => setForm({ ...form, phone_number })} />
    <Field label="Alamat" value={form.address} set={(address) => setForm({ ...form, address })} wide textarea />
    <Field label="Catatan" value={form.notes} set={(notes) => setForm({ ...form, notes })} wide textarea />
    <Actions editing={Boolean(edit)} clear={cancel} disabled={saving} />
  </FormGrid>;
}

function Inventory({ data }) {
  const [query, setQuery] = useState("");
  const search = lookupText(query);
  const stockRows = stockReportRows(data, {}, false);
  const stockByProductPharmacy = new Map(stockRows.map((row) => [`${row.product_id}|${row.pharmacy_id}`, row.remaining]));
  const productRows = data.products
    .filter((product) => !search || lookupText(product.name).includes(search))
    .sort(byName)
    .flatMap((product) => data.pharmacies.slice().sort(byCode).map((pharmacy) => ({
      id: `${product.id}-${pharmacy.id}`,
      product: product.name,
      pharmacy: pharmacy.name,
      remaining: stockByProductPharmacy.get(`${product.id}|${pharmacy.id}`) || 0,
    })));
  const rows = search ? productRows.filter((row) => row.remaining > 0).sort((a, b) => b.remaining - a.remaining) : stockRows.filter((row) => row.remaining > 0);
  const totalInventory = rows.reduce((total, row) => total + row.remaining, 0);
  return <>
    <section className="inventory-controls">
      <section className="filters"><Field label="Cari produk" type="search" value={query} set={setQuery} options={data.products.map((row) => row.name)} /></section>
      <p className="muted">Seluruh transaksi tercatat; hanya menampilkan sisa stok positif.</p>
      <Metric label={search ? "Sisa stok hasil pencarian (unit)" : "Sisa stok (unit)"} value={totalInventory} />
    </section>
    <Table className="inventory-table" paginate={false} headers={["Produk", "Apotek", "Sisa stok (unit)"]} rows={rows} render={(row) => [row.product, row.pharmacy, row.remaining]} />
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

function Deliveries({ data, filters, setFilters, run, userId, businessId, defaultPharmacyId = "", quickActionKey = 0, canCreate = true, canManage = true }) {
  const [filter, setFilter] = useState("");
  const [edit, setEdit] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const rows = data.deliveryBatches
    .filter((row) => !filters.month || row.date?.startsWith(filters.month))
    .filter((row) => !filter || row.pharmacy_id === filter)
    .sort(byCode);
  const headers = canManage ? ["Kode", "Tanggal", "Apotek", "Produk dikirim", "Dicatat oleh", "Catatan", "Tindakan"] : ["Kode", "Tanggal", "Apotek", "Produk dikirim", "Catatan"];
  function closeForm() {
    setFormOpen(false);
    setEdit(null);
  }
  function openForm(row = null) {
    setEdit(row);
    setFormOpen(true);
  }
  useEffect(() => {
    if (quickActionKey) openForm();
  }, [quickActionKey]);
  return (
    <CrudPage
      title="Pengiriman konsinyasi"
      actionLabel="Tambah pengiriman"
      formTitle={edit ? "Ubah pengiriman" : "Tambah pengiriman"}
      formOpen={formOpen}
      onAdd={canCreate ? () => openForm() : undefined}
      closeForm={closeForm}
      form={canCreate ? <DeliveryForm data={data} edit={edit} defaultPharmacyId={defaultPharmacyId} clear={closeForm} onSave={(item) => run(() => saveDelivery(item, userId, businessId, data.products), "Pengiriman tersimpan.")} /> : null}
      filter={<><MonthFilter filters={filters} setFilters={setFilters} /><Lookup label="Filter pengiriman per apotek" value={filter} set={setFilter} options={data.pharmacies} placeholder="Semua apotek" /></>}
      table={<Table className="delivery-table" headers={headers} rows={rows} render={(row) => {
        const cells = [
          row.code,
          row.date,
          pharmacyName(data, row.pharmacy_id),
          <ItemList items={deliveryItemsForBatch(data, row.id).map((item) => `${productName(data, item.product_id)}: ${numbers.format(item.quantity_sent)}`)} />,
        ];
        if (canManage) cells.push(creatorName(data, row.owner_id));
        cells.push(row.notes);
        if (canManage) cells.push(<RowActions name={row.name || row.code || saleCode(data, row) || "catatan"} onEdit={() => openForm(row)} onDelete={() => run(() => removeDelivery(row, userId), "Pengiriman dihapus.")} />);
        return cells;
      }} />}
    />
  );
}

function DeliveryForm({ data, edit, defaultPharmacyId = "", clear, onSave }) {
  const [form, setForm] = useState(blankDelivery(data, defaultPharmacyId));
  const [saving, submit] = useSubmitLock();
  useEffect(() => {
    if (edit) setForm(deliveryForEdit(data, edit));
  }, [edit?.id]);
  function cancel() {
    setForm(blankDelivery(data, defaultPharmacyId));
    clear?.();
  }
  return <FormGrid onSubmit={() => submit(() => onSave(form), cancel)}>
    <Field label="Tanggal" type="date" value={form.date} set={(date) => setForm({ ...form, date })} required />
    <Lookup label="Apotek" value={form.pharmacy_id} set={(pharmacy_id) => setForm({ ...form, pharmacy_id })} options={data.pharmacies} required />
    <Lines label="Produk" rows={form.items} products={data.products} qtyKey="quantity_sent" set={(items) => setForm({ ...form, items })} />
    <Field label="Catatan" value={form.notes} set={(notes) => setForm({ ...form, notes })} wide textarea />
    <Actions editing={Boolean(edit)} clear={cancel} disabled={saving} />
  </FormGrid>;
}

function Sales({ data, filters, setFilters, run, userId, businessId, defaultPharmacyId = "", quickActionKey = 0, canDelete = true }) {
  const [filter, setFilter] = useState("");
  const [edit, setEdit] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const saleRows = sales(data)
    .filter((row) => !filters.month || row.date?.startsWith(filters.month))
    .filter((row) => !filter || row.pharmacy_id === filter)
    .sort((a, b) => byText(saleCode(data, a), saleCode(data, b)) || byText(productName(data, a.product_id), productName(data, b.product_id)));
  const headers = canDelete ? ["Kode", "Tanggal", "Apotek", "Produk", "Terjual (unit)", "Pendapatan penjualan (Rp)", "Laba penjualan (Rp)", "Tindakan"] : ["Kode", "Tanggal", "Apotek", "Produk", "Terjual (unit)", "Catatan"];
  function closeForm() {
    setFormOpen(false);
    setEdit(null);
  }
  function openForm(row = null) {
    setEdit(row);
    setFormOpen(true);
  }
  useEffect(() => {
    if (quickActionKey) openForm();
  }, [quickActionKey]);
  return (
    <CrudPage
      title="Laporan penjualan"
      actionLabel="Tambah penjualan"
      formTitle={edit ? "Ubah penjualan" : "Tambah penjualan"}
      formOpen={formOpen}
      onAdd={() => openForm()}
      closeForm={closeForm}
      form={<SaleForm data={data} edit={edit} defaultPharmacyId={defaultPharmacyId} clear={closeForm} onSave={async (item) => {
        const result = await run(() => saveSale(item, userId, businessId, data.products), "Laporan penjualan tersimpan.");
        return result;
      }} />}
      filter={<><MonthFilter filters={filters} setFilters={setFilters} /><Lookup label="Filter penjualan per apotek" value={filter} set={setFilter} options={data.pharmacies} placeholder="Semua apotek" /></>}
      table={<Table className={canDelete ? "sales-table" : ""} headers={headers} rows={saleRows} render={(row) => {
        if (!canDelete) return [saleCode(data, row), row.date, pharmacyName(data, row.pharmacy_id), productName(data, row.product_id), row.quantity_sold, row.notes];
        return [
          <div className="table-cell-stack"><strong>{saleCode(data, row)}</strong><small>{creatorName(data, row.owner_id)}</small></div>,
          row.date,
          pharmacyName(data, row.pharmacy_id),
          <div className="table-cell-stack"><strong>{productName(data, row.product_id)}</strong>{row.notes && <small>{row.notes}</small>}</div>,
          row.quantity_sold,
          money.format(saleOmzet(data, row)),
          money.format(saleProfit(data, row)),
          <RowActions name={row.name || row.code || saleCode(data, row) || "catatan"} onEdit={() => openForm(row)} onDelete={() => run(() => removeSaleItem(row, userId), "Penjualan dihapus.")} />,
        ];
      }} />}
    />
  );
}

function SaleForm({ data, edit, defaultPharmacyId = "", clear, onSave }) {
  const [form, setForm] = useState(blankSale(data, defaultPharmacyId));
  const [saving, submit] = useSubmitLock();
  useEffect(() => {
    if (edit) setForm(saleForEdit(data, edit));
  }, [edit?.report_id]);
  const products = form.pharmacy_id ? data.products.filter((product) => stockAt(data, form.pharmacy_id, product.id) > 0 || form.items.some((line) => line.product_id === product.id)) : data.products;
  function cancel() {
    setForm(blankSale(data, defaultPharmacyId));
    clear?.();
  }
  function stockLimit(line, index) {
    const restored = edit && edit.pharmacy_id === form.pharmacy_id ? data.salesItems.filter((item) => item.report_id === edit.report_id && item.product_id === line.product_id).reduce((sum, item) => sum + Number(item.quantity_sold), 0) : 0;
    const elsewhere = form.items.reduce((sum, item, i) => sum + (i !== index && item.product_id === line.product_id ? Number(item.quantity_sold || 0) : 0), 0);
    return Math.max(0, stockAt(data, form.pharmacy_id, line.product_id) + restored - elsewhere);
  }
  const total = mergeLines(form.items, "quantity_sold").reduce((sum, line) => sum + saleOmzet(data, line), 0);
  return <FormGrid onSubmit={() => submit(() => onSave(form), cancel)}>
    <Field label="Tanggal" type="date" value={form.date} set={(date) => setForm({ ...form, date })} required />
    <Lookup label="Apotek" value={form.pharmacy_id} set={(pharmacy_id) => setForm({ ...form, pharmacy_id })} options={data.pharmacies} required />
    <Lines label="Produk" rows={form.items} products={products} qtyKey="quantity_sold" stockLimit={stockLimit} set={(items) => setForm({ ...form, items })} />
    <Field label="Catatan" value={form.notes} set={(notes) => setForm({ ...form, notes })} wide textarea />
    <div className="wide sale-summary"><output aria-live="polite">Pendapatan penjualan (Rp) <strong>{money.format(total)}</strong></output><Actions editing={Boolean(edit)} clear={cancel} disabled={saving} actionLabel={edit ? "Perbarui penjualan" : "Simpan penjualan"} /></div>
  </FormGrid>;
}

function InventoryReturns({ data, filters, setFilters, run, userId, businessId, defaultPharmacyId = "", quickActionKey = 0, canDelete = true }) {
  const [filter, setFilter] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const rows = data.inventoryReturns
    .filter((row) => !filters.month || row.date?.startsWith(filters.month))
    .filter((row) => !filter || row.pharmacy_id === filter)
    .sort((a, b) => byText(b.date, a.date) || byCode(a, b));
  const headers = canDelete ? ["Kode", "Tanggal", "Apotek", "Produk", "Jumlah (unit)", "Alasan", "Dicatat oleh", "Catatan", "Tindakan"] : ["Kode", "Tanggal", "Apotek", "Produk", "Jumlah (unit)", "Alasan", "Catatan"];
  useEffect(() => {
    if (quickActionKey) setFormOpen(true);
  }, [quickActionKey]);
  return <CrudPage
    title="Retur stok"
    actionLabel="Tambah retur"
    formTitle="Catat retur stok"
    formOpen={formOpen}
    onAdd={() => setFormOpen(true)}
    closeForm={() => setFormOpen(false)}
    form={<InventoryReturnForm data={data} defaultPharmacyId={defaultPharmacyId} onSave={async (item) => {
      const result = await run(() => saveInventoryReturn(item, userId, businessId, data), "Retur stok tercatat.");
      if (result.ok) setFormOpen(false);
      return result;
    }} />}
    filter={<><MonthFilter filters={filters} setFilters={setFilters} /><Lookup label="Filter retur per apotek" value={filter} set={setFilter} options={data.pharmacies} placeholder="Semua apotek" /></>}
    table={<Table headers={headers} rows={rows} render={(row) => {
      const cells = [row.code, row.date, pharmacyName(data, row.pharmacy_id), productName(data, row.product_id), row.quantity_returned, displayName(row.reason)];
      if (canDelete) cells.push(creatorName(data, row.owner_id));
      cells.push(row.notes);
      if (canDelete) cells.push(<DeleteButton label={`Hapus retur ${row.code}`} onClick={() => run(() => removeInventoryReturn(row, userId), "Retur stok dihapus.")} />);
      return cells;
    }} />}
  />;
}

function InventoryReturnForm({ data, defaultPharmacyId = "", onSave }) {
  const [form, setForm] = useState(blankInventoryReturn(data, defaultPharmacyId));
  const [saving, submit] = useSubmitLock();
  const products = form.pharmacy_id
    ? data.products.filter((product) => availableStock(data, form.pharmacy_id, product.id) > 0)
    : [];
  const available = form.pharmacy_id && form.product_id ? availableStock(data, form.pharmacy_id, form.product_id) : 0;
  return <FormGrid onSubmit={() => submit(() => onSave(form), () => setForm(blankInventoryReturn(data, defaultPharmacyId)))}>
    <Field label="Tanggal" type="date" value={form.date} set={(date) => setForm({ ...form, date })} required />
    <Lookup label="Apotek" value={form.pharmacy_id} set={(pharmacy_id) => setForm({ ...form, pharmacy_id, product_id: "" })} options={data.pharmacies} required />
    <Lookup label="Produk" value={form.product_id} set={(product_id) => setForm({ ...form, product_id })} options={products} placeholder={form.pharmacy_id ? "Pilih produk yang tersedia" : "Pilih apotek terlebih dahulu"} required />
    <Field label={`Jumlah (unit)${available ? ` (tersedia: ${available})` : ""}`} type="number" value={form.quantity_returned} set={(quantity_returned) => setForm({ ...form, quantity_returned })} min="1" max={available || undefined} required />
    <Lookup label="Alasan" value={form.reason} set={(reason) => setForm({ ...form, reason })} options={inventoryReturnReasonOptions} placeholder="Pilih alasan" required />
    <Field label="Catatan" value={form.notes} set={(notes) => setForm({ ...form, notes })} wide textarea />
    <Actions disabled={saving} />
  </FormGrid>;
}

function Payments({ data, filters, setFilters, run, userId, businessId, defaultPharmacyId = "", quickActionKey = 0, canDelete = true }) {
  const [edit, setEdit] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [pharmacyFilter, setPharmacyFilter] = useState("");
  const rows = data.payments.filter((row) => !filters.month || row.date?.startsWith(filters.month)).filter((row) => !pharmacyFilter || row.pharmacy_id === pharmacyFilter).sort(byCode);
  const headers = canDelete ? ["Kode", "Tanggal", "Apotek", "Pembayaran diterima (Rp)", "Dicatat oleh", "Catatan", "Tindakan"] : ["Kode", "Tanggal", "Apotek", "Pembayaran diterima (Rp)", "Catatan"];
  function closeForm() {
    setFormOpen(false);
    setEdit(null);
  }
  function openForm(row = null) {
    setEdit(row);
    setFormOpen(true);
  }
  useEffect(() => {
    if (quickActionKey) openForm();
  }, [quickActionKey]);
  return <CrudPage title="Catatan pembayaran" actionLabel="Tambah pembayaran" formTitle={edit ? "Ubah pembayaran" : "Tambah pembayaran"} formOpen={formOpen} onAdd={() => openForm()} closeForm={closeForm} form={<PaymentForm data={data} edit={edit} defaultPharmacyId={defaultPharmacyId} clear={closeForm} onSave={async (item) => {
    const result = await run(() => savePayment(item, userId, businessId), "Pembayaran tersimpan.");
    return result;
  }} />} filter={<><MonthFilter filters={filters} setFilters={setFilters} /><Lookup label="Filter pembayaran per apotek" value={pharmacyFilter} set={setPharmacyFilter} options={data.pharmacies} placeholder="Semua apotek" /></>} table={<Table headers={headers} rows={rows} render={(row) => {
    const cells = [row.code, row.date, pharmacyName(data, row.pharmacy_id), money.format(row.amount_paid)];
    if (canDelete) cells.push(creatorName(data, row.owner_id));
    cells.push(row.notes);
    if (canDelete) cells.push(<RowActions name={row.name || row.code || saleCode(data, row) || "catatan"} onEdit={() => openForm(row)} onDelete={() => run(() => removePayment(row, userId), "Pembayaran dihapus.")} />);
    return cells;
  }} />} />;
}

function PaymentForm({ data, edit, defaultPharmacyId = "", clear, onSave }) {
  const balances = balanceReportRows(data, {}, false);
  const pharmacies = data.pharmacies.filter((pharmacy) => balances.some((row) => row.pharmacy_id === pharmacy.id && row.balance > 0) || pharmacy.id === edit?.pharmacy_id);
  const eligibleDefaultPharmacyId = pharmacies.some((pharmacy) => pharmacy.id === defaultPharmacyId) ? defaultPharmacyId : "";
  const [form, setForm] = useState(blankPayment(data, eligibleDefaultPharmacyId));
  const [saving, submit] = useSubmitLock();
  const balance = balances.find((row) => row.pharmacy_id === form.pharmacy_id)?.balance || 0;
  useEffect(() => setForm(edit || blankPayment(data, eligibleDefaultPharmacyId)), [edit?.id]);
  function cancel() {
    setForm(blankPayment(data, eligibleDefaultPharmacyId));
    clear?.();
  }
  return <FormGrid onSubmit={() => submit(() => onSave(form), cancel)}>
    <Field label="Tanggal" type="date" value={form.date} set={(date) => setForm({ ...form, date })} required />
    <Lookup label="Apotek" value={form.pharmacy_id} set={(pharmacy_id) => setForm({ ...form, pharmacy_id })} options={pharmacies} placeholder={pharmacies.length ? "Pilih apotek yang memiliki tagihan" : "Tidak ada apotek dengan sisa tagihan"} required />
    {form.pharmacy_id && <Metric className="wide" label={balance < 0 ? "Kelebihan pembayaran" : "Sisa tagihan"} value={money.format(Math.abs(balance))} tone={balance > 0 ? "amber" : "green"} />}
    <Field label="Pembayaran diterima (Rp)" type="number" value={form.amount_paid} set={(amount_paid) => setForm({ ...form, amount_paid })} required />
    <Field label="Catatan" value={form.notes} set={(notes) => setForm({ ...form, notes })} wide textarea />
    <Actions editing={Boolean(edit)} clear={cancel} disabled={saving} />
  </FormGrid>;
}

function Expenses({ data, filters, setFilters, run, userId, businessId }) {
  const [formOpen, setFormOpen] = useState(false);
  const rows = data.expenses.filter((row) => !filters.month || row.date?.startsWith(filters.month)).sort(byCode);
  return <CrudPage title="Catatan pengeluaran" actionLabel="Tambah pengeluaran" formTitle="Tambah pengeluaran" formOpen={formOpen} onAdd={() => setFormOpen(true)} closeForm={() => setFormOpen(false)} form={<ExpenseForm data={data} onSave={async (item) => {
    const result = await run(() => saveExpense(item, userId, businessId), "Pengeluaran tersimpan.");
    if (result.ok) setFormOpen(false);
    return result;
  }} />} filter={<MonthFilter filters={filters} setFilters={setFilters} />} table={<Table headers={["Kode", "Tanggal", "Kategori", "Jumlah pengeluaran (Rp)", "Catatan", "Tindakan"]} rows={rows} render={(row) => [row.code, row.date, displayName(row.category), money.format(row.amount), row.notes, <DeleteButton label={`Hapus pengeluaran ${row.code}`} onClick={() => run(() => removeExpense(row, userId), "Pengeluaran dihapus.")} />]} />} />;
}

function ExpenseForm({ data, onSave }) {
  const [form, setForm] = useState(blankExpense(data));
  const [saving, submit] = useSubmitLock();
  return <FormGrid onSubmit={() => submit(() => onSave(form), () => setForm(blankExpense(data)))}>
    <Field label="Tanggal" type="date" value={form.date} set={(date) => setForm({ ...form, date })} required />
    <Lookup label="Kategori" value={form.category} set={(category) => setForm({ ...form, category })} options={expenseCategoryOptions} placeholder="Pilih kategori" required />
    <Field label="Jumlah pengeluaran (Rp)" type="number" value={form.amount} set={(amount) => setForm({ ...form, amount })} required />
    <Field label="Catatan" value={form.notes} set={(notes) => setForm({ ...form, notes })} wide textarea />
    <Actions disabled={saving} />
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
  const [form, setForm] = useState({ display_name: "", email: "", role: "salesperson" });
  const [saving, submit] = useSubmitLock();
  return <FormGrid onSubmit={() => submit(() => onSave(form), () => setForm({ display_name: "", email: "", role: "salesperson" }))}>
    <Field label="Nama" value={form.display_name} set={(display_name) => setForm({ ...form, display_name })} />
    <Field label="Email" type="email" value={form.email} set={(email) => setForm({ ...form, email })} required />
    <Lookup label="Peran" value={form.role} set={(role) => setForm({ ...form, role })} options={teamRoleOptions} required />
    <Actions disabled={saving} />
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
  const cashOut = cashbook.reduce((total, row) => total + row.cash_out, 0);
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
    <p className="muted">Tiga angka pertama dan tabel mengikuti periode serta apotek pilihan. Nilai stok dikirim bukan bukti uang dibayarkan. Filter apotek mengecualikan pengeluaran bersama. Angka lainnya mencakup semua apotek.</p>
    <MetricNotes filters={filters} ledger />
    <section className="cards">
      <Metric label="Pembayaran diterima (Rp)" value={money.format(cashIn)} tone="green" />
      <Metric label="Pengeluaran + nilai stok dikirim (Rp)" value={money.format(cashOut)} tone="red" />
      <Metric label="Pembayaran dikurangi pengeluaran & stok dikirim (Rp)" value={money.format(netCash)} tone={netCash < 0 ? "red" : "green"} />
      <Metric label={balanceLabel(filters)} value={money.format(t.unpaid)} tone="amber" />
      <Metric label="Laba setelah kerugian & pengeluaran (Rp)" value={money.format(t.profit)} tone={t.profit < 0 ? "red" : "green"} />
      <Metric label="Nilai sisa stok (harga jual, Rp)" value={money.format(t.inventory_value)} />
    </section>
    <h3>Pembayaran, pengeluaran &amp; nilai pengiriman</h3>
    <Table mobileCards={false} headers={["Tanggal", "Jenis", "Referensi", "Pihak", "Pembayaran diterima (Rp)", "Pengeluaran + nilai stok dikirim (Rp)", "Pembayaran dikurangi pengeluaran & stok dikirim (Rp)", "Catatan"]} rows={cashbook} render={(row) => [row.date, row.type === "Stock capital" ? "Stok dikirim (harga beli)" : displayName(row.type), row.ref, displayName(row.party), money.format(row.cash_in), money.format(row.cash_out), money.format(row.cash_in - row.cash_out), row.notes]} />
  </>;
}

function Reports({ data, filters, setFilters }) {
  const stockRows = stockReportRows(data, filters);
  const balanceRows = balanceReportRows(data, filters);
  const t = totals(data, filters);
  const summary = [
    ["Pendapatan penjualan (Rp)", money.format(t.omzet)],
    ["Pembayaran diterima (Rp)", money.format(t.paid)],
    [balanceLabel(filters), money.format(t.unpaid)],
    ["Nilai stok sebelum penjualan & retur (Rp)", money.format(t.modal)],
    ["Nilai stok dikirim (harga beli, Rp)", money.format(t.modal_delivered)],
    ["Diretur (unit)", t.returned],
    ["Kerugian stok rusak/kedaluwarsa (Rp)", money.format(t.stock_loss)],
    ["Laba penjualan (Rp)", money.format(t.gross_profit)],
    ["Pengeluaran", money.format(t.expenses)],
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
            <button onClick={() => exportMonthlyReport(filters, summary, stockRows, moneyRows)}>CSV ringkasan</button>
            <button onClick={() => exportCsv("stock-report", stockRows, ["pharmacy", "product", "last_stock", "sent", "sold", "returned", "remaining", "inventory_value", "omzet", "modal", "modal_delivered", "modal_sold", "modal_remaining", "stock_loss", "profit"], filters)}>CSV stok</button>
            <button onClick={() => exportCsv("balance-report", balanceRows, ["pharmacy", "inventory_value", "omzet", "modal", "modal_delivered", "modal_sold", "modal_remaining", "paid", "balance"], filters)}>CSV tagihan</button>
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
      <MetricNotes filters={filters} />
       <p className="muted">Ringkasan mencakup semua apotek; tabel mengikuti apotek pilihan. Pendapatan penjualan apotek mengikuti periode tagihan; pembayaran apotek mengikuti periode pilihan; laba penjualan mengikuti periode aktivitas. Pembayaran dikurangi HPP per apotek belum dikurangi pengeluaran dan kerugian stok.</p>
      <section className="cards">{summary.map(([label, value]) => <Metric key={label} label={label} value={value} />)}</section>
      <h3>Laporan stok</h3>
      <Table mobileCards={false} headers={["Apotek", "Produk", "Stok awal (unit)", "Dikirim (unit)", "Terjual (unit)", "Diretur (unit)", "Sisa stok (unit)", "Kerugian stok rusak/kedaluwarsa (Rp)"]} rows={stockRows} render={(row) => [row.pharmacy, row.product, row.last_stock, row.sent, row.sold, row.returned, row.remaining, money.format(row.stock_loss)]} />
      <h3>Penjualan &amp; pembayaran apotek</h3>
      <Table mobileCards={false} headers={["Apotek", "Pendapatan penjualan (Rp)", "Pembayaran diterima (Rp)", balanceLabel(filters), "Nilai stok sebelum penjualan & retur (Rp)", "Nilai stok dikirim (harga beli, Rp)", "Laba penjualan (Rp)", "Pembayaran dikurangi HPP (Rp)"]} rows={moneyRows} render={(row) => [row.pharmacy, money.format(row.omzet), money.format(row.paid), money.format(row.balance), money.format(row.modal), money.format(row.modal_delivered), money.format(row.profit), money.format(row.cash_earned)]} />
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
  async function resend() {
    if (!email) return setMessage("Masukkan email terlebih dahulu.");
    const { error } = await supabase.auth.resend({
      type: "signup",
      email,
      options: { emailRedirectTo: window.location.origin },
    });
    setMessage(error ? friendlySupabaseError(error) : "Email konfirmasi baru telah dikirim.");
  }
  async function submit(mode) {
    const { error } = mode === "signup"
      ? await supabase.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin } })
      : await supabase.auth.signInWithPassword({ email, password });
    setMessage(error ? friendlySupabaseError(error) : "Jika konfirmasi diperlukan, periksa email Anda lalu masuk.");
  }
  return <ShellMessage title="FIFA Herbal" text="Masuk untuk menyinkronkan data usaha Anda." theme={theme} toggleTheme={toggleTheme}>
    <div className="auth-card">
      <label>Email<input type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
      <label>Kata sandi<input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>
      <div className="inline">
        <button onClick={() => submit("signin")}>Masuk</button>
        <button className="secondary" onClick={() => submit("signup")}>Buat akun</button>
        <button className="secondary" onClick={resend}>Kirim ulang konfirmasi</button>
      </div>
      {message && <p className="muted" role="status">{message}</p>}
      <small className="muted">Versi {APP_VERSION}</small>
    </div>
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
        <div>
          <h3>{title}</h3>
        </div>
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
  const dialogRef = useRef(null);
  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    const trigger = document.activeElement;
    dialog.showModal();
    document.body.classList.add("dialog-open");
    return () => {
      dialog.close();
      document.body.classList.remove("dialog-open");
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [open]);
  function close() {
    if (!dialogRef.current?.querySelector('form[aria-busy="true"]')) onClose?.();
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
  if (!open) return null;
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
    <p className="form-hint">Kolom bertanda * wajib diisi.</p>
    <fieldset disabled={busy}>{children}</fieldset>
    {error && <div className="error-panel" role="alert"><strong>Data belum berhasil disimpan.</strong><span>{error}</span><span>Isian Anda tetap tersimpan di formulir. Periksa lalu coba lagi.</span></div>}
  </form>;
}

function useSubmitLock() {
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  async function submit(action, onSuccess) {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const result = await action();
      if (result?.ok) onSuccess?.(result);
      return result;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }
  return [saving, submit];
}

function Field({ label, value, set, type = "text", required = false, wide = false, textarea = false, options = [], min, max, hint }) {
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
  return <label className={wide ? "wide" : ""}><span>{label}{required && <span aria-hidden="true"> *</span>}</span><Tag ref={inputRef} aria-describedby={hint ? `${listId}-hint` : undefined} type={numeric ? "text" : type} inputMode={numeric ? "numeric" : undefined} value={numeric ? (digits ? numbers.format(Number(digits)) : "") : value || ""} min={min} max={max} onChange={(event) => set(numeric ? digitsOnly(event.target.value) : event.target.value)} required={required} />
    {hint && <small id={`${listId}-hint`} className="stock-hint">{hint}</small>}
  </label>;
}

function Lookup({ label, value, set, options, placeholder = "Pilih", required = false, showLabel = true, className = "", freeform = false }) {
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
        <Combobox.Input ref={inputRef} id={inputId} aria-label={label} placeholder={placeholder} className="lookup-input" type={freeform ? "search" : "text"} />
      </Combobox.InputGroup>
      <Combobox.Portal container={portalContainer}>
        <Combobox.Positioner className="lookup-positioner" sideOffset={4} align="start">
          <Combobox.Popup className="lookup-options">
            <Combobox.Empty className="lookup-empty">Tidak ada pilihan yang sesuai.</Combobox.Empty>
            <Combobox.List className="lookup-list" aria-label={label}>
              {(row) => <Combobox.Item className="lookup-option" key={row.id} value={row.id}>
                <span>{row.name}</span>{row.code && <small>{row.code}</small>}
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

function Lines({ label, rows, products, qtyKey, set, stockLimit }) {
  function update(index, patch) {
    set(rows.map((row, i) => i === index ? { ...row, ...patch } : row));
  }
  return <div className="wide line-box"><span>{label}</span>{rows.map((row, index) => (
    <div className="line" key={index}>
      <Lookup label="Produk" value={row.product_id} set={(product_id) => update(index, product_id === row.product_id ? { product_id } : { product_id, purchase_price: undefined, selling_price: undefined })} options={products} required />
      <Field label="Jumlah (unit)" type="number" min="1" max={stockLimit && row.product_id ? stockLimit(row, index) : undefined} hint={stockLimit && row.product_id ? `Tersedia untuk baris ini: ${stockLimit(row, index)} unit, setelah dikurangi baris lainnya.` : undefined} value={row[qtyKey]} set={(value) => update(index, { [qtyKey]: value })} required />
      <button className="secondary" type="button" disabled={rows.length === 1} onClick={() => set(rows.filter((_row, i) => i !== index))}>Hapus</button>
    </div>
  ))}<button className="secondary" type="button" onClick={() => set([...rows, { product_id: "", [qtyKey]: 1 }])}>Tambah produk</button></div>;
}

function Actions({ editing, clear, disabled = false, actionLabel }) {
  const label = disabled ? "Menyimpan..." : actionLabel || (editing ? "Perbarui" : "Simpan");
  return <div className="wide form-actions"><button type="submit" className={disabled ? "saving" : ""} disabled={disabled}><Save /> <span>{label}</span></button>{editing && <button type="button" className="secondary" onClick={clear} disabled={disabled}><X /> <span>Batal ubah</span></button>}</div>;
}

function RowActions({ onEdit, onDelete, name = "catatan" }) {
  return <div className="row-actions">
    <button className="secondary icon-button" aria-label={`Ubah ${name}`} title={`Ubah ${name}`} onClick={onEdit}><Pencil /></button>
    <DeleteButton onClick={onDelete} label={`Hapus ${name}`} />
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

function Metric({ label, value, icon: Icon, tone = "neutral", featured = false, primaryLabel = "", details = [], className = "" }) {
  return <article className={`metric tone-${tone}${featured ? " featured" : ""}${details.length ? " grouped" : ""}${className ? ` ${className}` : ""}`}>
    <div className="metric-head">
      <span>{label}</span>
      {Icon && <Icon />}
    </div>
    {primaryLabel && <span className="metric-primary-label">{primaryLabel}</span>}
    <strong>{typeof value === "number" ? numbers.format(value) : value}</strong>
    {details.length > 0 && <div className="metric-details">{details.map((detail) => <div className={`metric-detail tone-${detail.tone || "neutral"}`} key={detail.label}><span>{detail.label}</span><strong>{detail.value}</strong></div>)}</div>}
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

async function loadBusinessContext(user) {
  try {
    const claimedInvites = await acceptBusinessInvites(user);
    if (claimedInvites) await sleep(250);
    let memberships = await loadMemberships(user.id);
    if (!memberships?.length && claimedInvites) {
      await sleep(750);
      memberships = await loadMemberships(user.id);
    }

    let membership = memberships?.[0];
    if (!membership) {
      const { data: business, error: businessError } = await supabase
        .from("businesses")
        .upsert({ owner_id: user.id, name: "My business" }, { onConflict: "owner_id" })
        .select()
        .single();
      if (businessError) throw businessError;
      const { data: ownerMembership, error: ownerError } = await supabase
        .from("business_members")
        .upsert({ business_id: business.id, user_id: user.id, email: user.email || "", role: "owner" }, { onConflict: "business_id,user_id" })
        .select()
        .single();
      if (ownerError) throw ownerError;
      return { business, role: ownerMembership.role };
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

async function loadMemberships(userId) {
  const { data, error } = await supabase
    .from("business_members")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) throw error;
  return data || [];
}

async function loadAll(businessId, role) {
  const ownerOnly = role === "owner";
  const [products, pharmacies, deliveryBatches, deliveryItems, salesReports, salesItems, inventoryReturns, payments, expenses, businessMembers, businessInvites, auditLogs] = await Promise.all([
    select("products", businessId),
    select("pharmacies", businessId),
    select("delivery_batches", businessId),
    select("delivery_items", businessId),
    select("sales_reports", businessId),
    select("sales_items", businessId),
    select("inventory_returns", businessId),
    select("payments", businessId),
    ownerOnly ? select("expenses", businessId) : Promise.resolve([]),
    select("business_members", businessId),
    ownerOnly ? selectOptional("business_invites", businessId, missingInviteSchema) : Promise.resolve([]),
    ownerOnly ? selectOptional("audit_logs", businessId, missingAuditSchema) : Promise.resolve([]),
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
    expenses,
    businessMembers,
    businessInvites,
    auditLogs,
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
  products: "id",
  pharmacies: "id",
  delivery_batches: "id",
  delivery_items: "id",
  sales_reports: "id",
  sales_items: "id",
  inventory_returns: "id",
  payments: "id",
  expenses: "id",
  business_members: "user_id",
  business_invites: "id",
  audit_logs: "id",
};

async function select(table, businessId) {
  const rows = [];
  const pageSize = 1000;
  const idColumn = TABLE_ORDER_COLUMNS[table];
  if (!idColumn) throw new Error(`Urutan halaman untuk ${table} belum tersedia.`);
  for (let from = 0; ; from += pageSize) {
    let query = supabase.from(table).select("*").order("created_at").order(idColumn).range(from, from + pageSize - 1);
    if (businessId) query = query.eq("business_id", businessId);
    const { data, error } = await query;
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < pageSize) return rows;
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

async function saveProduct(item, owner_id, business_id) {
  const action = item.id ? "update" : "create";
  await upsert("products", { ...item, code: item.id ? item.code : await nextCode("products", "P", business_id), owner_id, business_id, purchase_price: Number(item.purchase_price), selling_price: Number(item.selling_price) });
  await logAudit(business_id, owner_id, action, "product", item.code || item.name, { name: item.name });
}

async function savePharmacy(item, owner_id, business_id) {
  const action = item.id ? "update" : "create";
  await upsert("pharmacies", { ...item, code: item.id ? item.code : await nextCode("pharmacies", "PH", business_id), owner_id, business_id });
  await logAudit(business_id, owner_id, action, "pharmacy", item.code || item.name, { name: item.name });
}

async function saveDelivery(item, owner_id, business_id, products = []) {
  const items = mergeLines(item.items, "quantity_sent");
  if (!items.length) throw new Error("Tambahkan setidaknya satu produk dengan jumlah lebih dari nol.");
  const action = item.id ? "update" : "create";
  const row = { id: item.id, owner_id: item.owner_id || owner_id, business_id, code: item.id ? item.code : await nextCode("delivery_batches", "DB", business_id), date: item.date, pharmacy_id: item.pharmacy_id, notes: item.notes };
  const batch = item.id ? await upsert("delivery_batches", row, true) : await insertOne("delivery_batches", row);
  if (item.id) {
    let query = supabase.from("delivery_items").delete().eq("batch_id", batch.id);
    if (business_id) query = query.eq("business_id", business_id);
    const { error } = await query;
    if (error) throw error;
  }
  await insertRows("delivery_items", items.map((line) => ({ owner_id: row.owner_id, business_id, batch_id: batch.id, product_id: line.product_id, quantity_sent: Number(line.quantity_sent), purchase_price: snapshotPrice(line, products, "purchase_price") })));
  await logAudit(business_id, owner_id, action, "delivery", row.code, { date: row.date, pharmacy_id: row.pharmacy_id, lines: items.length });
}

async function saveSale(item, owner_id, business_id, products = []) {
  const items = mergeLines(item.items, "quantity_sold");
  const action = item.id ? "update" : "create";
  const row = { id: item.id, owner_id: item.owner_id || owner_id, business_id, code: item.id ? item.code : await nextCode("sales_reports", "S", business_id), date: item.date, pharmacy_id: item.pharmacy_id, notes: item.notes };
  const report = item.id ? await upsert("sales_reports", row, true) : await insertOne("sales_reports", row);
  if (item.id) {
    let query = supabase.from("sales_items").delete().eq("report_id", report.id);
    if (business_id) query = query.eq("business_id", business_id);
    const { error } = await query;
    if (error) throw error;
  }
  await insertRows("sales_items", items.map((line) => ({ owner_id: row.owner_id, business_id, report_id: report.id, product_id: line.product_id, quantity_sold: Number(line.quantity_sold), purchase_price: snapshotPrice(line, products, "purchase_price"), selling_price: snapshotPrice(line, products, "selling_price") })));
  await logAudit(business_id, owner_id, action, "sale", row.code, { date: row.date, pharmacy_id: row.pharmacy_id, lines: items.length });
}

async function saveInventoryReturn(item, owner_id, business_id, data) {
  const quantity_returned = validateInventoryReturn(data, item);
  const code = await nextCode("inventory_returns", "R", business_id);
  await insertOne("inventory_returns", {
    owner_id,
    business_id,
    code,
    date: item.date,
    pharmacy_id: item.pharmacy_id,
    product_id: item.product_id,
    quantity_returned,
    reason: item.reason,
    notes: item.notes,
    purchase_price: snapshotPrice(item, data.products, "purchase_price"),
  });
  await logAudit(business_id, owner_id, "create", "inventory return", code, { date: item.date, pharmacy_id: item.pharmacy_id, product_id: item.product_id, quantity_returned, reason: item.reason });
}

async function savePayment(item, owner_id, business_id) {
  const action = item.id ? "update" : "create";
  const row = { ...item, code: item.id ? item.code : await nextCode("payments", "PAY", business_id), owner_id: item.owner_id || owner_id, business_id, amount_paid: Number(item.amount_paid) };
  if (item.id) await upsert("payments", row);
  else await insertOne("payments", row);
  await logAudit(business_id, owner_id, action, "payment", row.code, { date: row.date, pharmacy_id: row.pharmacy_id, amount_paid: row.amount_paid });
}

async function saveExpense(item, owner_id, business_id) {
  const action = item.id ? "update" : "create";
  await upsert("expenses", { ...item, code: item.id ? item.code : await nextCode("expenses", "E", business_id), owner_id, business_id, amount: Number(item.amount) });
  await logAudit(business_id, owner_id, action, "expense", item.code || item.category, { category: item.category, amount: Number(item.amount) });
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

async function upsert(table, row, single = false) {
  const query = supabase.from(table).upsert(row, { onConflict: row.business_id ? "business_id,code" : "owner_id,code" }).select();
  const { data, error } = single ? await query.single() : await query;
  if (error) throw error;
  return single ? data : data?.[0];
}

async function insertRows(table, rows) {
  if (!rows.length) return;
  const { error } = await supabase.from(table).insert(rows);
  if (error) throw error;
}

async function insertOne(table, row) {
  const { data, error } = await supabase.from(table).insert(row).select().single();
  if (error) throw error;
  return data;
}

async function logAudit(business_id, actor_id, action, entity, record_code = "", details = {}) {
  if (!business_id || !actor_id) return;
  const { error } = await supabase.from("audit_logs").insert({ business_id, actor_id, action, entity, record_code, details });
  if (error && !missingAuditSchema(error)) console.warn("Audit log failed:", error.message);
}

async function nextCode(table, prefix, businessId) {
  let query = supabase.from(table).select("code");
  if (businessId) query = query.eq("business_id", businessId);
  const { data, error } = await query;
  if (error) throw error;
  return makeCode(prefix, data || []);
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

async function removeProduct(row, businessId, actorId) {
  const used = await referenceCount("delivery_items", "product_id", row.id, businessId) + await referenceCount("sales_items", "product_id", row.id, businessId) + await referenceCount("inventory_returns", "product_id", row.id, businessId);
  if (used) throw new Error("Produk tidak dapat dihapus karena sudah digunakan dalam pengiriman, penjualan, atau retur. Nama dan catatannya masih dapat diubah.");
  await remove("products", row.id, "product");
  await logAudit(businessId, actorId, "delete", "product", row.code, { name: row.name });
}

async function removePharmacy(row, businessId, actorId) {
  const used = await referenceCount("delivery_batches", "pharmacy_id", row.id, businessId) + await referenceCount("sales_reports", "pharmacy_id", row.id, businessId) + await referenceCount("inventory_returns", "pharmacy_id", row.id, businessId) + await referenceCount("payments", "pharmacy_id", row.id, businessId);
  if (used) throw new Error("Apotek tidak dapat dihapus karena sudah digunakan dalam pengiriman, penjualan, retur, atau pembayaran. Nama dan catatannya masih dapat diubah.");
  await remove("pharmacies", row.id, "pharmacy");
  await logAudit(businessId, actorId, "delete", "pharmacy", row.code, { name: row.name });
}

async function referenceCount(table, column, value, businessId) {
  let query = supabase.from(table).select("id", { count: "exact", head: true }).eq(column, value);
  if (businessId) query = query.eq("business_id", businessId);
  const { count, error } = await query;
  if (error) throw error;
  return count || 0;
}

async function remove(table, id, label = "record") {
  if (!confirm(`Hapus ${displayName(label)} ini?`)) throw new Error("Penghapusan dibatalkan.");
  const { error } = await supabase.from(table).delete().eq("id", id);
  if (error) throw error;
}

async function deleteWhere(table, column, value) {
  const { error } = await supabase.from(table).delete().eq(column, value);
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

async function removeDelivery(row, actorId) {
  await remove("delivery_batches", row.id, "delivery");
  await logAudit(row.business_id, actorId, "delete", "delivery", row.code, { date: row.date, pharmacy_id: row.pharmacy_id });
}

async function removeSaleItem(item, actorId) {
  // ponytail: delete the clicked product line; the report may contain other lines.
  await remove("sales_items", item.id, "sale");
  await logAudit(item.business_id, actorId, "delete", "sale item", item.code || "", { report_id: item.report_id, product_id: item.product_id, quantity_sold: item.quantity_sold });
  if (!await referenceCount("sales_items", "report_id", item.report_id, item.business_id)) {
    await deleteWhere("sales_reports", "id", item.report_id);
  }
}

async function removeInventoryReturn(row, actorId) {
  await remove("inventory_returns", row.id, "inventory return");
  await logAudit(row.business_id, actorId, "delete", "inventory return", row.code, { date: row.date, pharmacy_id: row.pharmacy_id, product_id: row.product_id, quantity_returned: row.quantity_returned, reason: row.reason });
}

async function removePayment(row, actorId) {
  await remove("payments", row.id, "payment");
  await logAudit(row.business_id, actorId, "delete", "payment", row.code, { date: row.date, pharmacy_id: row.pharmacy_id, amount_paid: row.amount_paid });
}

async function removeExpense(row, actorId) {
  await remove("expenses", row.id, "expense");
  await logAudit(row.business_id, actorId, "delete", "expense", row.code, { category: row.category, amount: row.amount });
}

function blankProduct(data) {
  return { code: makeCode("P", data.products), name: "", supplier_name: "", purchase_price: "", selling_price: "", notes: "" };
}

function blankPharmacy(data) {
  return { code: makeCode("PH", data.pharmacies), name: "", address: "", contact_person: "", phone_number: "", notes: "" };
}

function blankDelivery(data, pharmacy_id = "") {
  return { code: makeCode("DB", data.deliveryBatches), date: today(), pharmacy_id, notes: "", items: [{ product_id: "", quantity_sent: 1 }] };
}

function blankSale(data, pharmacy_id = "") {
  return { code: makeCode("S", data.salesReports), date: today(), pharmacy_id, notes: "", items: [{ product_id: "", quantity_sold: 1 }] };
}

function blankInventoryReturn(data, pharmacy_id = "") {
  return { code: makeCode("R", data.inventoryReturns), date: today(), pharmacy_id, product_id: "", quantity_returned: 1, reason: "", notes: "" };
}

function blankPayment(data, pharmacy_id = "") {
  return { code: makeCode("PAY", data.payments), date: today(), pharmacy_id, amount_paid: "", notes: "" };
}

function blankExpense(data) {
  return { code: makeCode("E", data.expenses), date: today(), category: "", amount: "", notes: "" };
}

function deliveryForEdit(data, batch) {
  return { ...batch, items: deliveryItemsForBatch(data, batch.id).map((item) => ({ product_id: item.product_id, quantity_sent: item.quantity_sent, purchase_price: item.purchase_price })) };
}

function saleForEdit(data, sale) {
  const report = data.salesReports.find((row) => row.id === sale.report_id) || {};
  return { ...report, items: data.salesItems.filter((item) => item.report_id === sale.report_id).map((item) => ({ product_id: item.product_id, quantity_sold: item.quantity_sold, purchase_price: item.purchase_price, selling_price: item.selling_price })) };
}

function snapshotPrice(line, products, key) {
  return line[key] == null ? Number(products.find((product) => product.id === line.product_id)?.[key] || 0) : Number(line[key] || 0);
}

function stockAt(data, pharmacy_id, product_id) {
  return availableStock(data, pharmacy_id, product_id);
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
  const csv = [headings.map((heading) => JSON.stringify(heading)).join(","), ...rows.map((row) => keys.map((key) => JSON.stringify(row[key] ?? "")).join(","))].join("\r\n");
  downloadFile(`${name}-${today()}.csv`, csv, "text/csv");
}

function exportMonthlyReport(filters, summary, stockRows, moneyRows) {
  const month = reportPeriod(filters);
  const lines = [
    ["Laporan periode", month],
    ["Cakupan", "Ringkasan: semua apotek; tabel: " + (filters.pharmacyId ? moneyRows[0]?.pharmacy || "Apotek pilihan" : "Semua apotek")],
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
    ["Apotek", "Pendapatan penjualan (Rp)", "Pembayaran diterima (Rp)", balanceLabel(filters), "Nilai stok sebelum penjualan & retur (Rp)", "Nilai stok dikirim (harga beli, Rp)", "Laba penjualan (Rp)", "Pembayaran dikurangi HPP (Rp)"],
    ...moneyRows.map((row) => [row.pharmacy, row.omzet, row.paid, row.balance, row.modal, row.modal_delivered, row.profit, row.cash_earned]),
  ];
  downloadFile(`period-report-${filters.month || today()}.csv`, lines.map((row) => row.map((cell) => JSON.stringify(cell ?? "")).join(",")).join("\r\n"), "text/csv");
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
  if (/does not belong to this business/i.test(text)) return "Produk atau apotek tidak termasuk dalam usaha ini.";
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
