import React, { useEffect, useRef, useState } from "react";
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

const THEME_KEY = "herbal_theme";
const APP_VERSION = "2026-07-26.3";
const money = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
const ownerTabs = ["Dashboard", "Products", "Pharmacies", "Inventory", "Movements", "Deliveries", "Sales", "Returns", "Payments", "Expenses", "Finance", "Reports", "Team", "Audit"];
const salespersonTabs = ["Inventory", "Movements", "Deliveries", "Sales", "Returns", "Payments"];
const navGroups = [
  { label: "Overview", tabs: ["Dashboard"] },
  { label: "Setup", tabs: ["Products", "Pharmacies"] },
  { label: "Operations", tabs: ["Inventory", "Movements", "Deliveries", "Sales", "Returns"] },
  { label: "Finance", tabs: ["Payments", "Expenses", "Finance", "Reports"] },
  { label: "Administration", tabs: ["Team", "Audit"] },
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
  topProducts: "Top selling products",
  lowStock: "Low stock products",
  topUnpaid: "Top unpaid pharmacies",
  monthlyOmzet: "Monthly omzet trend",
  expenseBreakdown: "Expense breakdown",
  bestPharmacy: "Best pharmacy",
  slowMoving: "Slow moving stock",
};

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
  if (!authReady) return <ShellMessage title="Loading" text="Checking login..." theme={theme} toggleTheme={toggleTheme} />;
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
  const [activeTab, setActiveTab] = useState("Dashboard");
  const [data, setData] = useState(emptyData());
  const [business, setBusiness] = useState(null);
  const [role, setRole] = useState("");
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [loadError, setLoadError] = useState("");
  const [filters, setFilters] = useState({ month: today().slice(0, 7), pharmacyId: "", productId: "", startDate: "", endDate: "" });
  const [insight, setInsight] = useState("topProducts");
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

  async function run(action, success = "Saved.") {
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

  function openQuick(tab) {
    setActiveTab(tab);
    setQuickAction({ tab, key: Date.now() });
  }

  return (
    <div className="app">
      <AppSidebar user={user} tabs={visibleTabs} activeTab={activeTab} setActiveTab={setActiveTab} />
      <main className="content">
        <Topbar activeTab={activeTab} loading={loading} hasData={hasData} message={message} theme={theme} toggleTheme={toggleTheme} />
        {loadError && <section className="error-panel"><strong>Supabase load failed.</strong><span>{loadError}</span></section>}
        {role === "salesperson" && <SalespersonWorkflow data={data} userId={user.id} pharmacyId={quickPharmacyId} setPharmacyId={setQuickPharmacyId} openQuick={openQuick} />}
        {isOwner && <section className="tab-page" hidden={activeTab !== "Dashboard"}><Dashboard data={data} filters={filters} setFilters={setFilters} insight={insight} setInsight={setInsight} /></section>}
        {isOwner && <section className="tab-page" hidden={activeTab !== "Products"}><Products data={data} run={run} userId={user.id} businessId={business?.id} /></section>}
        {isOwner && <section className="tab-page" hidden={activeTab !== "Pharmacies"}><Pharmacies data={data} run={run} userId={user.id} businessId={business?.id} /></section>}
        <section className="tab-page" hidden={activeTab !== "Inventory"}><Inventory data={data} /></section>
        <section className="tab-page" hidden={activeTab !== "Movements"}><InventoryMovements data={data} filters={filters} setFilters={setFilters} showCreator={isOwner} /></section>
        <section className="tab-page" hidden={activeTab !== "Deliveries"}><Deliveries data={data} filters={filters} setFilters={setFilters} run={run} userId={user.id} businessId={business?.id} defaultPharmacyId={quickPharmacyId} quickActionKey={quickAction.tab === "Deliveries" ? quickAction.key : 0} canCreate canManage={isOwner} /></section>
        <section className="tab-page" hidden={activeTab !== "Sales"}><Sales data={data} filters={filters} setFilters={setFilters} run={run} userId={user.id} businessId={business?.id} defaultPharmacyId={quickPharmacyId} quickActionKey={quickAction.tab === "Sales" ? quickAction.key : 0} canDelete={isOwner} /></section>
        <section className="tab-page" hidden={activeTab !== "Returns"}><InventoryReturns data={data} filters={filters} setFilters={setFilters} run={run} userId={user.id} businessId={business?.id} defaultPharmacyId={quickPharmacyId} quickActionKey={quickAction.tab === "Returns" ? quickAction.key : 0} canDelete={isOwner} /></section>
        <section className="tab-page" hidden={activeTab !== "Payments"}><Payments data={data} run={run} userId={user.id} businessId={business?.id} defaultPharmacyId={quickPharmacyId} quickActionKey={quickAction.tab === "Payments" ? quickAction.key : 0} canDelete={isOwner} /></section>
        {isOwner && <section className="tab-page" hidden={activeTab !== "Expenses"}><Expenses data={data} run={run} userId={user.id} businessId={business?.id} /></section>}
        {isOwner && <section className="tab-page" hidden={activeTab !== "Finance"}><Finance data={data} filters={filters} setFilters={setFilters} /></section>}
        {isOwner && <section className="tab-page" hidden={activeTab !== "Reports"}><Reports data={data} filters={filters} setFilters={setFilters} /></section>}
        {isOwner && <section className="tab-page" hidden={activeTab !== "Team"}><Team data={data} run={run} userId={user.id} userEmail={user.email} businessId={business?.id} /></section>}
        {isOwner && <section className="tab-page" hidden={activeTab !== "Audit"}><Audit data={data} /></section>}
      </main>
    </div>
  );
}

function AppSidebar({ user, tabs, activeTab, setActiveTab }) {
  return <aside className="sidebar">
    <div className="brand-block">
      <div className="brand-mark"><Leaf /></div>
      <div>
        <h1>FIFA Herbal</h1>
        <p>{user.email}</p>
      </div>
    </div>
    <nav aria-label="Primary navigation">
      {navGroups.map((group) => {
        const visibleGroupTabs = group.tabs.filter((tab) => tabs.includes(tab));
        if (!visibleGroupTabs.length) return null;
        return <div className="nav-group" role="group" aria-label={group.label} key={group.label}>
          <span className="nav-group-label" aria-hidden="true">{group.label}</span>
          {visibleGroupTabs.map((tab) => {
            const Icon = tabIcons[tab];
            return <button key={tab} className={activeTab === tab ? "active" : ""} aria-current={activeTab === tab ? "page" : undefined} onClick={() => setActiveTab(tab)}><Icon /> <span>{tab}</span></button>;
          })}
        </div>;
      })}
    </nav>
    <div className="sidebar-footer">
      <span className="sync-pill ok"><span /> Supabase sync</span>
      <button className="ghost sign-out" onClick={() => supabase.auth.signOut()}><LogOut /> <span>Sign out</span></button>
    </div>
  </aside>;
}

function Topbar({ activeTab, loading, hasData, message, theme, toggleTheme }) {
  return <div className="topbar">
    <div>
      <span className="eyebrow">Workspace</span>
      <h2>{activeTab}</h2>
    </div>
    <div className="topbar-actions">
      <span className={`sync-pill ${loading ? "loading" : hasData ? "ok" : "empty"}`}><span />{loading ? "Loading" : hasData ? "Synced" : "Empty"}</span>
      <ThemeToggle theme={theme} toggleTheme={toggleTheme} />
      {message && <span className="toast">{message}</span>}
    </div>
  </div>;
}

function ThemeToggle({ theme, toggleTheme }) {
  const dark = theme === "dark";
  return <button type="button" className="secondary theme-toggle" onClick={toggleTheme} aria-label={dark ? "Switch to light mode" : "Switch to dark mode"} title={dark ? "Switch to light mode" : "Switch to dark mode"}>
    {dark ? <Sun /> : <Moon />}
    <span>{dark ? "Light" : "Dark"}</span>
  </button>;
}

function Dashboard({ data, filters, setFilters, insight, setInsight }) {
  const t = totals(data, filters);
  const rows = dashboardInsight(data, filters, insight);
  const max = Math.max(1, ...rows.map((row) => row.value));
  const metricGroups = [
    {
      label: "Sales & Collection", primaryLabel: "Sales value", value: money.format(t.omzet), icon: CircleDollarSign, tone: "green",
      details: [
        { label: "Payment received", value: money.format(t.paid), tone: "green" },
        { label: "Unpaid balance", value: money.format(t.unpaid), tone: "amber" },
      ],
    },
    {
      label: "Profit", primaryLabel: "Net profit", value: money.format(t.profit), icon: BarChart3, tone: Number(t.profit) < 0 ? "red" : "green",
      details: [
        { label: "Gross profit", value: money.format(t.gross_profit), tone: "green" },
        { label: "Expenses", value: money.format(t.expenses), tone: "red" },
        { label: "Cash earned", value: money.format(t.cash_earned), tone: "green" },
      ],
    },
    {
      label: "Stock", primaryLabel: "Total remaining stock", value: t.remaining, icon: Package,
      details: [
        { label: filters.month ? "Stock sent this month" : "Total stock sent", value: t.sent },
        { label: filters.month ? "Sold this month" : "Total quantity sold", value: t.sold, tone: "green" },
        { label: filters.month ? "Returned this month" : "Total quantity returned", value: t.returned, tone: "red" },
      ],
    },
    {
      label: "Capital", primaryLabel: "Capital cost", value: money.format(t.modal), icon: WalletCards,
      details: [
        { label: "Monthly capital sent", value: money.format(t.modal_delivered) },
        { label: "Cost of sold items", value: money.format(t.modal_sold) },
      ],
    },
    {
      label: "Kerugian stok", primaryLabel: filters.month ? "Damaged/expired this month" : "Damaged/expired returns", value: money.format(t.stock_loss), icon: ReceiptText, tone: "red",
      details: [
        { label: "Valued at purchase cost", value: money.format(t.stock_loss), tone: "red" },
      ],
    },
  ];
  return (
    <>
      <section className="dashboard-hero">
        <div className="dashboard-copy">
          <span className="eyebrow">Performance</span>
          <h3>{filters.month || "All time"} summary</h3>
        </div>
        <MonthFilter filters={filters} setFilters={setFilters} />
      </section>
      <section className="dashboard-layout">
        {metricGroups.map((card) => <Metric key={card.label} className={`metric-${card.label.toLowerCase().replace(/\W+/g, "-")}`} {...card} />)}
        <section className="panel insight-panel">
        <div className="section-head">
          <div>
            <span className="eyebrow">Insights</span>
            <h3>{insightLabels[insight]}</h3>
          </div>
          <select value={insight} onChange={(event) => setInsight(event.target.value)}>
            {Object.entries(insightLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        <div className="bars">
          {rows.length ? rows.map((row) => (
            <div className="bar-row" key={row.label}>
              <span>{row.label}</span>
              <div className="bar-track"><div style={{ width: `${(row.value / max) * 100}%` }} /></div>
              <strong>{insight.includes("Unpaid") || ["topUnpaid", "monthlyOmzet", "expenseBreakdown", "bestPharmacy"].includes(insight) ? money.format(row.value) : row.value}</strong>
            </div>
          )) : <p className="muted">No data yet.</p>}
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
      <span className="eyebrow">Today</span>
      <h3>Work by pharmacy</h3>
    </div>
    <Lookup label="Pharmacy" value={pharmacyId} set={setPharmacyId} options={data.pharmacies} placeholder="Choose pharmacy" />
    <div className="quick-actions">
      <button type="button" disabled={!pharmacyId} onClick={() => openQuick("Sales")}><CircleDollarSign /> <span>Sale</span></button>
      <button type="button" disabled={!pharmacyId} onClick={() => openQuick("Payments")}><WalletCards /> <span>Payment</span></button>
      <button type="button" disabled={!pharmacyId} onClick={() => openQuick("Deliveries")}><Truck /> <span>Delivery</span></button>
      <button type="button" disabled={!pharmacyId} onClick={() => openQuick("Returns")}><Package /> <span>Return</span></button>
    </div>
    {pharmacyId && <div className="quick-stock">
      {stockRows.length ? stockRows.map((row) => <span key={`${row.pharmacy_id}-${row.product_id}`}><b>{row.remaining}</b>{row.product}</span>) : <span className="muted">No stock at this pharmacy yet.</span>}
    </div>}
    {mine && <div className="quick-stock">
      <span><b>{mine.deliveries}</b>deliveries today</span>
      <span><b>{mine.sales}</b>sales today</span>
      <span><b>{money.format(mine.payments)}</b>payments today</span>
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
      title="Product Master"
      actionLabel="Add product"
      formTitle={edit ? "Edit product" : "Add product"}
      formOpen={formOpen}
      onAdd={() => openForm()}
      closeForm={closeForm}
      search="Search product or supplier"
      query={query}
      setQuery={setQuery}
      searchOptions={data.products.flatMap((row) => [row.name, row.supplier_name, row.code])}
      form={<ProductForm data={data} edit={edit} clear={closeForm} onSave={(item) => run(() => saveProduct(item, userId, businessId), "Product saved.")} />}
      table={<Table headers={["ID", "Product", "Supplier", "Modal", "Selling", "Notes", "Action"]} rows={rows} render={(row) => [
        row.code, row.name, row.supplier_name, money.format(row.purchase_price), money.format(row.selling_price), row.notes,
        <RowActions onEdit={() => openForm(row)} onDelete={() => run(() => removeProduct(row, businessId, userId), "Product deleted.")} />,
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
    <Field label="Product name" value={form.name} set={(name) => setForm({ ...form, name })} required />
    <Field label="Supplier" value={form.supplier_name} set={(supplier_name) => setForm({ ...form, supplier_name })} />
    <Field label="Purchase price / modal" type="number" value={form.purchase_price} set={(purchase_price) => setForm({ ...form, purchase_price })} required />
    <Field label="Selling price" type="number" value={form.selling_price} set={(selling_price) => setForm({ ...form, selling_price })} required />
    <Field label="Notes" value={form.notes} set={(notes) => setForm({ ...form, notes })} wide textarea />
    <Actions editing={Boolean(edit)} clear={cancel} disabled={saving} />
  </FormGrid>;
}

function Pharmacies({ data, run, userId, businessId }) {
  const [query, setQuery] = useState("");
  const [edit, setEdit] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const rows = data.pharmacies.filter((row) => includes(row, query)).sort(byCode);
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
      title="Pharmacy Master"
      actionLabel="Add pharmacy"
      formTitle={edit ? "Edit pharmacy" : "Add pharmacy"}
      formOpen={formOpen}
      onAdd={() => openForm()}
      closeForm={closeForm}
      search="Search pharmacy, contact, or phone"
      query={query}
      setQuery={setQuery}
      searchOptions={data.pharmacies.flatMap((row) => [row.name, row.contact_person, row.phone_number, row.code])}
      form={<PharmacyForm data={data} edit={edit} clear={closeForm} onSave={(item) => run(() => savePharmacy(item, userId, businessId), "Pharmacy saved.")} />}
      table={<Table headers={["ID", "Pharmacy", "Address", "Contact", "Phone", "Notes", "Action"]} rows={rows} render={(row) => [
        row.code, row.name, row.address, row.contact_person, row.phone_number, row.notes,
        <RowActions onEdit={() => openForm(row)} onDelete={() => run(() => removePharmacy(row, businessId, userId), "Pharmacy deleted.")} />,
      ]} />}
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
    <Field label="Pharmacy name" value={form.name} set={(name) => setForm({ ...form, name })} required />
    <Field label="Contact person" value={form.contact_person} set={(contact_person) => setForm({ ...form, contact_person })} />
    <Field label="Phone number" value={form.phone_number} set={(phone_number) => setForm({ ...form, phone_number })} />
    <Field label="Address" value={form.address} set={(address) => setForm({ ...form, address })} wide textarea />
    <Field label="Notes" value={form.notes} set={(notes) => setForm({ ...form, notes })} wide textarea />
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
    <section className="panel toolbar-panel inventory-heading">
      <div className="section-head">
        <div>
          <span className="eyebrow">Stock</span>
          <h3>Inventory</h3>
        </div>
      </div>
    </section>
    <section className="inventory-controls">
      <section className="filters"><Field label="Search product" type="search" value={query} set={setQuery} options={data.products.map((row) => row.name)} /></section>
      <Metric label={search ? "Total matching inventory" : "Total inventory"} value={totalInventory} />
    </section>
    <Table className="inventory-table" headers={["Product", "Pharmacy", "Inventory"]} rows={rows} render={(row) => [row.product, row.pharmacy, row.remaining]} />
  </>;
}

function InventoryMovements({ data, filters, setFilters, showCreator = false }) {
  const [type, setType] = useState("");
  const rows = inventoryMovementRows(data, filters).filter((row) => !type || row.type === type);
  const headers = showCreator ? ["Date", "Type", "Ref", "Pharmacy", "Product", "In", "Out", "Unit cost", "Value", "Created by"] : ["Date", "Type", "Ref", "Pharmacy", "Product", "In", "Out", "Unit cost", "Value"];
  return <>
    <section className="panel toolbar-panel">
      <div className="section-head">
        <div>
          <span className="eyebrow">Inventory ledger</span>
          <h3>Stock Movements</h3>
        </div>
      </div>
    </section>
    <section className="filters">
      <MonthFilter filters={filters} setFilters={setFilters} />
      <Lookup label="Pharmacy" value={filters.pharmacyId} set={(pharmacyId) => setFilters({ ...filters, pharmacyId })} options={data.pharmacies} placeholder="All pharmacies" />
      <Lookup label="Product" value={filters.productId} set={(productId) => setFilters({ ...filters, productId })} options={data.products} placeholder="All products" />
      <label>Type<select value={type} onChange={(event) => setType(event.target.value)}><option value="">All movements</option><option>Delivery</option><option>Sale</option><option>Return</option></select></label>
    </section>
    <Table mobileCards={false} headers={headers} rows={rows} render={(row) => {
      const cells = [row.date, row.type, row.ref, row.pharmacy, row.product, row.qty_in || "", row.qty_out || "", money.format(row.unit_cost), money.format(row.value)];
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
  const headers = canManage ? ["ID", "Date", "Pharmacy", "Products sent", "Created by", "Notes", "Action"] : ["ID", "Date", "Pharmacy", "Products sent", "Notes"];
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
      title="Consignment Delivery"
      actionLabel="Add delivery"
      formTitle={edit ? "Edit delivery" : "Add delivery"}
      formOpen={formOpen}
      onAdd={canCreate ? () => openForm() : undefined}
      closeForm={closeForm}
      form={canCreate ? <DeliveryForm data={data} edit={edit} defaultPharmacyId={defaultPharmacyId} clear={closeForm} onSave={(item) => run(() => saveDelivery(item, userId, businessId, data.products), "Delivery saved.")} /> : null}
      filter={<><MonthFilter filters={filters} setFilters={setFilters} /><Lookup label="Filter deliveries by pharmacy" value={filter} set={setFilter} options={data.pharmacies} placeholder="All pharmacies" /></>}
      table={<Table className="delivery-table" headers={headers} rows={rows} render={(row) => {
        const cells = [
          row.code,
          row.date,
          pharmacyName(data, row.pharmacy_id),
          <ItemList items={deliveryItemsForBatch(data, row.id).map((item) => `${productName(data, item.product_id)}: ${item.quantity_sent}`)} />,
        ];
        if (canManage) cells.push(creatorName(data, row.owner_id));
        cells.push(row.notes);
        if (canManage) cells.push(<RowActions onEdit={() => openForm(row)} onDelete={() => run(() => removeDelivery(row, userId), "Delivery deleted.")} />);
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
    <Field label="Date" type="date" value={form.date} set={(date) => setForm({ ...form, date })} required />
    <Lookup label="Pharmacy" value={form.pharmacy_id} set={(pharmacy_id) => setForm({ ...form, pharmacy_id })} options={data.pharmacies} required />
    <Lines label="Products" rows={form.items} products={data.products} qtyKey="quantity_sent" set={(items) => setForm({ ...form, items })} />
    <Field label="Notes" value={form.notes} set={(notes) => setForm({ ...form, notes })} wide textarea />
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
  const headers = canDelete ? ["ID", "Date", "Pharmacy", "Product", "Qty sold", "Omzet", "Profit", "Action"] : ["ID", "Date", "Pharmacy", "Product", "Qty sold", "Notes"];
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
      title="Sales Report"
      actionLabel="Add sale"
      formTitle={edit ? "Edit sale" : "Add sale"}
      formOpen={formOpen}
      onAdd={() => openForm()}
      closeForm={closeForm}
      form={<SaleForm data={data} edit={edit} defaultPharmacyId={defaultPharmacyId} clear={closeForm} onSave={async (item) => {
        const result = await run(() => saveSale(item, userId, businessId, data.products), "Sales report saved.");
        return result;
      }} />}
      filter={<><MonthFilter filters={filters} setFilters={setFilters} /><Lookup label="Filter sales by pharmacy" value={filter} set={setFilter} options={data.pharmacies} placeholder="All pharmacies" /></>}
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
          <RowActions onEdit={() => openForm(row)} onDelete={() => run(() => removeSaleItem(row, userId), "Sale deleted.")} />,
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
  return <FormGrid onSubmit={() => submit(() => onSave(form), cancel)}>
    <Field label="Date" type="date" value={form.date} set={(date) => setForm({ ...form, date })} required />
    <Lookup label="Pharmacy" value={form.pharmacy_id} set={(pharmacy_id) => setForm({ ...form, pharmacy_id })} options={data.pharmacies} required />
    <Lines label="Products" rows={form.items} products={products} qtyKey="quantity_sold" set={(items) => setForm({ ...form, items })} />
    <Field label="Notes" value={form.notes} set={(notes) => setForm({ ...form, notes })} wide textarea />
    <Actions editing={Boolean(edit)} clear={cancel} disabled={saving} />
  </FormGrid>;
}

function InventoryReturns({ data, filters, setFilters, run, userId, businessId, defaultPharmacyId = "", quickActionKey = 0, canDelete = true }) {
  const [filter, setFilter] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const rows = data.inventoryReturns
    .filter((row) => !filters.month || row.date?.startsWith(filters.month))
    .filter((row) => !filter || row.pharmacy_id === filter)
    .sort((a, b) => byText(b.date, a.date) || byCode(a, b));
  const headers = canDelete ? ["Code", "Date", "Pharmacy", "Product", "Quantity", "Reason", "Created by", "Notes", "Action"] : ["Code", "Date", "Pharmacy", "Product", "Quantity", "Reason", "Notes"];
  useEffect(() => {
    if (quickActionKey) setFormOpen(true);
  }, [quickActionKey]);
  return <CrudPage
    title="Inventory Returns"
    actionLabel="Add return"
    formTitle="Record inventory return"
    formOpen={formOpen}
    onAdd={() => setFormOpen(true)}
    closeForm={() => setFormOpen(false)}
    form={<InventoryReturnForm data={data} defaultPharmacyId={defaultPharmacyId} onSave={async (item) => {
      const result = await run(() => saveInventoryReturn(item, userId, businessId, data), "Inventory return recorded.");
      if (result.ok) setFormOpen(false);
      return result;
    }} />}
    filter={<><MonthFilter filters={filters} setFilters={setFilters} /><Lookup label="Filter returns by pharmacy" value={filter} set={setFilter} options={data.pharmacies} placeholder="All pharmacies" /></>}
    table={<Table headers={headers} rows={rows} render={(row) => {
      const cells = [row.code, row.date, pharmacyName(data, row.pharmacy_id), productName(data, row.product_id), row.quantity_returned, titleCase(row.reason)];
      if (canDelete) cells.push(creatorName(data, row.owner_id));
      cells.push(row.notes);
      if (canDelete) cells.push(<DeleteButton onClick={() => run(() => removeInventoryReturn(row, userId), "Inventory return deleted.")} />);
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
    <Field label="Date" type="date" value={form.date} set={(date) => setForm({ ...form, date })} required />
    <Lookup label="Pharmacy" value={form.pharmacy_id} set={(pharmacy_id) => setForm({ ...form, pharmacy_id, product_id: "" })} options={data.pharmacies} required />
    <Lookup label="Product" value={form.product_id} set={(product_id) => setForm({ ...form, product_id })} options={products} placeholder={form.pharmacy_id ? "Choose product in stock" : "Choose pharmacy first"} required />
    <Field label={`Quantity${available ? ` (available: ${available})` : ""}`} type="number" value={form.quantity_returned} set={(quantity_returned) => setForm({ ...form, quantity_returned })} min="1" max={available || undefined} required />
    <label>Reason<select value={form.reason} onChange={(event) => setForm({ ...form, reason: event.target.value })} required><option value="">Choose reason</option><option value="damaged">Damaged</option><option value="expired">Expired</option></select></label>
    <Field label="Notes" value={form.notes} set={(notes) => setForm({ ...form, notes })} wide textarea />
    <Actions disabled={saving} />
  </FormGrid>;
}

function Payments({ data, run, userId, businessId, defaultPharmacyId = "", quickActionKey = 0, canDelete = true }) {
  const [edit, setEdit] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const rows = data.payments.slice().sort(byCode);
  const headers = canDelete ? ["ID", "Date", "Pharmacy", "Amount paid", "Created by", "Notes", "Action"] : ["ID", "Date", "Pharmacy", "Amount paid", "Notes"];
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
  return <CrudPage title="Payment Record" actionLabel="Add payment" formTitle={edit ? "Edit payment" : "Add payment"} formOpen={formOpen} onAdd={() => openForm()} closeForm={closeForm} form={<PaymentForm data={data} edit={edit} defaultPharmacyId={defaultPharmacyId} clear={closeForm} onSave={async (item) => {
    const result = await run(() => savePayment(item, userId, businessId), "Payment saved.");
    return result;
  }} />} table={<Table headers={headers} rows={rows} render={(row) => {
    const cells = [row.code, row.date, pharmacyName(data, row.pharmacy_id), money.format(row.amount_paid)];
    if (canDelete) cells.push(creatorName(data, row.owner_id));
    cells.push(row.notes);
    if (canDelete) cells.push(<RowActions onEdit={() => openForm(row)} onDelete={() => run(() => removePayment(row, userId), "Payment deleted.")} />);
    return cells;
  }} />} />;
}

function PaymentForm({ data, edit, defaultPharmacyId = "", clear, onSave }) {
  const [form, setForm] = useState(blankPayment(data, defaultPharmacyId));
  const [saving, submit] = useSubmitLock();
  useEffect(() => setForm(edit || blankPayment(data, defaultPharmacyId)), [edit?.id]);
  function cancel() {
    setForm(blankPayment(data, defaultPharmacyId));
    clear?.();
  }
  return <FormGrid onSubmit={() => submit(() => onSave(form), cancel)}>
    <Field label="Date" type="date" value={form.date} set={(date) => setForm({ ...form, date })} required />
    <Lookup label="Pharmacy" value={form.pharmacy_id} set={(pharmacy_id) => setForm({ ...form, pharmacy_id })} options={data.pharmacies} required />
    <Field label="Amount paid" type="number" value={form.amount_paid} set={(amount_paid) => setForm({ ...form, amount_paid })} required />
    <Field label="Notes" value={form.notes} set={(notes) => setForm({ ...form, notes })} wide textarea />
    <Actions editing={Boolean(edit)} clear={cancel} disabled={saving} />
  </FormGrid>;
}

function Expenses({ data, run, userId, businessId }) {
  const [formOpen, setFormOpen] = useState(false);
  const rows = data.expenses.slice().sort(byCode);
  return <CrudPage title="Expense Record" actionLabel="Add expense" formTitle="Add expense" formOpen={formOpen} onAdd={() => setFormOpen(true)} closeForm={() => setFormOpen(false)} form={<ExpenseForm data={data} onSave={async (item) => {
    const result = await run(() => saveExpense(item, userId, businessId), "Expense saved.");
    if (result.ok) setFormOpen(false);
    return result;
  }} />} table={<Table headers={["ID", "Date", "Category", "Amount", "Notes", "Action"]} rows={rows} render={(row) => [row.code, row.date, row.category, money.format(row.amount), row.notes, <DeleteButton onClick={() => run(() => removeExpense(row, userId), "Expense deleted.")} />]} />} />;
}

function ExpenseForm({ data, onSave }) {
  const [form, setForm] = useState(blankExpense(data));
  const [saving, submit] = useSubmitLock();
  return <FormGrid onSubmit={() => submit(() => onSave(form), () => setForm(blankExpense(data)))}>
    <Field label="Date" type="date" value={form.date} set={(date) => setForm({ ...form, date })} required />
    <label>Category<select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} required><option value="">Choose category</option><option>Gasoline</option><option>Hospitality</option><option>Food & Drink</option></select></label>
    <Field label="Amount" type="number" value={form.amount} set={(amount) => setForm({ ...form, amount })} required />
    <Field label="Notes" value={form.notes} set={(notes) => setForm({ ...form, notes })} wide textarea />
    <Actions disabled={saving} />
  </FormGrid>;
}

function Team({ data, run, userId, userEmail, businessId }) {
  const members = data.businessMembers.slice().sort((a, b) => byText(a.role, b.role) || byText(memberName(a), memberName(b)) || byText(a.user_id, b.user_id));
  const invites = data.businessInvites.slice().sort((a, b) => byText(a.email, b.email));
  return <CrudPage
    title="Team Access"
    form={<TeamForm onSave={(item) => run(() => {
      return saveTeamInvite({ ...item, business_id: businessId, invited_by: userId });
    }, "Invite saved.")} />}
    table={<>
      <Table headers={["Name", "Email", "Role", "Invited", "Action"]} rows={invites} render={(row) => [
        row.display_name,
        row.email,
        titleCase(row.role),
        row.created_at ? row.created_at.slice(0, 10) : "",
        <DeleteButton label="Remove invite" onClick={() => run(() => remove("business_invites", row.id, "invite"), "Invite removed.")} />,
      ]} />
      <Table headers={["Name", "Email", "Role", "Joined", "Action"]} rows={members} render={(row) => [
        memberName(row),
        memberEmail(row, userId, userEmail),
        titleCase(row.role),
        row.created_at ? row.created_at.slice(0, 10) : "",
        <div className="row-actions">
          <button className="secondary icon-button" aria-label="Rename member" title="Rename member" onClick={() => renameTeamMember(row, run)}><Pencil /></button>
          {row.user_id === userId ? <span className="muted">Owner</span> : <DeleteButton label="Remove member" onClick={() => run(() => removeTeamMember(row, userId), "Team member removed.")} />}
        </div>,
      ]} />
    </>}
  />;
}

function TeamForm({ onSave }) {
  const [form, setForm] = useState({ display_name: "", email: "", role: "salesperson" });
  const [saving, submit] = useSubmitLock();
  return <FormGrid onSubmit={() => submit(() => onSave(form), () => setForm({ display_name: "", email: "", role: "salesperson" }))}>
    <Field label="Name" value={form.display_name} set={(display_name) => setForm({ ...form, display_name })} />
    <Field label="Email" type="email" value={form.email} set={(email) => setForm({ ...form, email })} required />
    <label>Role<select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })} required><option value="salesperson">Salesperson</option><option value="owner">Owner</option></select></label>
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
          <span className="eyebrow">Activity</span>
          <h3>Salesperson Daily Summary</h3>
        </div>
        <Field label="Date" type="date" value={date} set={setDate} />
      </div>
    </section>
    <Table headers={["Name", "Deliveries", "Sales reports", "Qty sold", "Payments", "Payment amount"]} rows={summary} render={(row) => [
      row.name,
      row.deliveries,
      row.sales,
      row.sold,
      row.payment_count,
      money.format(row.payments),
    ]} />
    <h3>Audit Log</h3>
    <Table headers={["Time", "Staff", "Action", "Record", "Details"]} rows={logs} render={(row) => [
      row.created_at ? new Date(row.created_at).toLocaleString() : "",
      creatorName(data, row.actor_id),
      `${titleCase(row.action)} ${row.entity}`,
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
          <span className="eyebrow">Money</span>
          <h3>Finance</h3>
        </div>
      </div>
      <div className="filters">
        <MonthFilter filters={filters} setFilters={setFilters} />
        <Lookup label="Pharmacy" value={filters.pharmacyId} set={(pharmacyId) => setFilters({ ...filters, pharmacyId })} options={data.pharmacies} placeholder="All pharmacies" />
      </div>
    </section>
    <section className="cards">
      <Metric label="Cash in" value={money.format(cashIn)} tone="green" />
      <Metric label="Cash out" value={money.format(cashOut)} tone="red" />
      <Metric label="Net cash" value={money.format(netCash)} tone={netCash < 0 ? "red" : "green"} />
      <Metric label="Receivables" value={money.format(t.unpaid)} tone="amber" />
      <Metric label="Net profit" value={money.format(t.profit)} tone={t.profit < 0 ? "red" : "green"} />
      <Metric label="Stock value" value={money.format(t.inventory_value)} />
    </section>
    <h3>Cashbook</h3>
    <Table mobileCards={false} headers={["Date", "Type", "Ref", "Party", "Cash in", "Cash out", "Net", "Notes"]} rows={cashbook} render={(row) => [row.date, row.type, row.ref, row.party, money.format(row.cash_in), money.format(row.cash_out), money.format(row.cash_in - row.cash_out), row.notes]} />
  </>;
}

function Reports({ data, filters, setFilters }) {
  const stockRows = stockReportRows(data, filters);
  const balanceRows = balanceReportRows(data, filters);
  const t = totals(data, filters);
  const summary = [
    ["Sales value", money.format(t.omzet)],
    ["Payment received", money.format(t.paid)],
    ["Unpaid balance", money.format(t.unpaid)],
    ["Capital cost", money.format(t.modal)],
    ["Monthly capital sent", money.format(t.modal_delivered)],
    ["Returned quantity", t.returned],
    ["Stock loss", money.format(t.stock_loss)],
    ["Gross profit", money.format(t.gross_profit)],
    ["Expenses", money.format(t.expenses)],
    ["Net profit", money.format(t.profit)],
    ["Cash earned", money.format(t.cash_earned)],
  ];
  const moneyRows = pharmacyMoneyRows(balanceRows, stockRows);
  return (
    <>
      <section className="panel">
        <div className="section-head">
          <h3>Stock and Balance Report</h3>
          <div className="inline">
            <button onClick={() => exportMonthlyReport(filters.month || today().slice(0, 7), summary, stockRows, moneyRows)}>Monthly CSV</button>
            <button onClick={() => exportCsv("stock-report", stockRows, ["pharmacy", "product", "last_stock", "sent", "sold", "returned", "remaining", "inventory_value", "omzet", "modal", "modal_delivered", "modal_sold", "modal_remaining", "stock_loss", "profit"])}>Stock CSV</button>
            <button onClick={() => exportCsv("balance-report", balanceRows, ["pharmacy", "inventory_value", "omzet", "modal", "modal_delivered", "modal_sold", "modal_remaining", "paid", "balance"])}>Balance CSV</button>
          </div>
        </div>
        <div className="filters">
          <MonthFilter filters={filters} setFilters={setFilters} />
          <Lookup label="Pharmacy" value={filters.pharmacyId} set={(pharmacyId) => setFilters({ ...filters, pharmacyId })} options={data.pharmacies} placeholder="All pharmacies" />
          <Field label="From date" type="date" value={filters.startDate} set={(startDate) => setFilters({ ...filters, month: "", startDate })} />
          <Field label="To date" type="date" value={filters.endDate} set={(endDate) => setFilters({ ...filters, month: "", endDate })} />
          <button className="secondary" onClick={() => setFilters({ month: "", pharmacyId: "", startDate: "", endDate: "" })}>Clear</button>
        </div>
      </section>
      <section className="cards">{summary.map(([label, value]) => <Metric key={label} label={label} value={value} />)}</section>
      <h3>Stock Report</h3>
      <Table mobileCards={false} headers={["Pharmacy", "Product", "Last stock", "Sent", "Sold", "Returned", "Remaining", "Stock loss"]} rows={stockRows} render={(row) => [row.pharmacy, row.product, row.last_stock, row.sent, row.sold, row.returned, row.remaining, money.format(row.stock_loss)]} />
      <h3>Pharmacy Money</h3>
      <Table mobileCards={false} headers={["Pharmacy", "Sales value", "Payment received", "Unpaid balance", "Capital cost", "Monthly capital sent", "Profit", "Cash earned"]} rows={moneyRows} render={(row) => [row.pharmacy, money.format(row.omzet), money.format(row.paid), money.format(row.balance), money.format(row.modal), money.format(row.modal_delivered), money.format(row.profit), money.format(row.cash_earned)]} />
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
    if (!email) return setMessage("Enter your email first.");
    const { error } = await supabase.auth.resend({
      type: "signup",
      email,
      options: { emailRedirectTo: window.location.origin },
    });
    setMessage(error ? error.message : "New confirmation email sent.");
  }
  async function submit(mode) {
    const { error } = mode === "signup"
      ? await supabase.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin } })
      : await supabase.auth.signInWithPassword({ email, password });
    setMessage(error ? error.message : "Check your email if confirmation is enabled, then sign in.");
  }
  return <ShellMessage title="FIFA Herbal" text="Sign in to sync your business data." theme={theme} toggleTheme={toggleTheme}>
    <div className="auth-card">
      <input type="email" placeholder="Email" value={email} onChange={(event) => setEmail(event.target.value)} />
      <input type="password" placeholder="Password" value={password} onChange={(event) => setPassword(event.target.value)} />
      <div className="inline">
        <button onClick={() => submit("signin")}>Sign in</button>
        <button className="secondary" onClick={() => submit("signup")}>Create account</button>
        <button className="secondary" onClick={resend}>Resend confirmation</button>
      </div>
      {message && <p className="muted">{message}</p>}
      <small className="muted">Version {APP_VERSION}</small>
    </div>
  </ShellMessage>;
}

function SetupMissing({ theme, toggleTheme }) {
  return <ShellMessage title="Supabase setup needed" text="Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to .env locally and to Vercel env vars." theme={theme} toggleTheme={toggleTheme} />;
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

function CrudPage({ title, form, table, search, query, setQuery, searchOptions = [], filter, actionLabel = "Add", formTitle = title, formOpen = false, onAdd, closeForm }) {
  return <>
    <section className="panel toolbar-panel">
      <div className="section-head">
        <div>
          <span className="eyebrow">Manage</span>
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
  useEffect(() => {
    if (!open) return;
    document.body.classList.add("dialog-open");
    return () => document.body.classList.remove("dialog-open");
  }, [open]);
  if (!open) return null;
  return createPortal(<div className="dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose?.(); }}>
    <section className="dialog-panel" role="dialog" aria-modal="true" aria-label={title}>
      <div className="dialog-head">
        <div>
          <span className="eyebrow">Record</span>
          <h3>{title}</h3>
        </div>
        <button type="button" className="secondary icon-button" aria-label="Close dialog" onClick={onClose}><X /></button>
      </div>
      {children}
    </section>
  </div>, document.body);
}

function FormGrid({ children, onSubmit }) {
  return <form className="form-grid" onSubmit={(event) => { event.preventDefault(); onSubmit(); }}>{children}</form>;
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

function Field({ label, value, set, type = "text", required = false, wide = false, textarea = false, options = [], min, max }) {
  const Tag = textarea ? "textarea" : "input";
  const [open, setOpen] = useState(false);
  const choices = [...new Set(options.filter(Boolean).map(String))].sort(byText);
  const suggestions = choices.filter((choice) => lookupText(choice).includes(lookupText(value))).slice(0, 8);
  const className = [wide && "wide", choices.length && "lookup"].filter(Boolean).join(" ");
  return <label className={className}>{label}<Tag type={type} value={value || ""} min={min} max={max} onFocus={() => setOpen(true)} onChange={(event) => { set(event.target.value); setOpen(true); }} onBlur={() => setOpen(false)} required={required} />
    {open && suggestions.length > 0 && <div className="lookup-options">{suggestions.map((choice) => <button type="button" key={choice} onMouseDown={(event) => { event.preventDefault(); set(choice); setOpen(false); }}><span>{choice}</span></button>)}</div>}
  </label>;
}

function Lookup({ label, value, set, options, placeholder = "Choose", required = false }) {
  const selectedRow = options.find((row) => row.id === value);
  const selected = selectedRow?.name || "";
  const [query, setQuery] = useState(selected);
  const [open, setOpen] = useState(false);
  const inputRef = useRef(null);
  useEffect(() => {
    if (!open) setQuery(selected);
  }, [selected, open]);
  useEffect(() => {
    inputRef.current?.setCustomValidity(required && query.trim() && !value ? "Choose an option from the list." : "");
  }, [query, required, value]);
  const sorted = options.slice().sort(byName);
  const suggestions = sorted
    .filter((row) => matchesLookup(row, query))
    .slice(0, 8);
  function exactOption(text) {
    if (!text.trim()) return null;
    if (selectedRow && exactLookup(selectedRow, text)) return selectedRow;
    return sorted.find((row) => exactLookup(row, text));
  }
  function choose(row) {
    set(row.id);
    setQuery(row.name);
    setOpen(false);
  }
  return <label className="lookup">{label}
    <div className="lookup-control">
      <input
        ref={inputRef}
        value={query}
        placeholder={placeholder}
        required={required}
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onChange={(event) => {
          const text = event.target.value;
          setQuery(text);
          const match = exactOption(text);
          set(match ? match.id : "");
          setOpen(true);
        }}
        onBlur={() => {
          const match = exactOption(query);
          if (match) choose(match);
          else if (query.trim()) {
            if (required && selectedRow) setQuery(selected);
            else {
              set("");
              setQuery("");
            }
            setOpen(false);
          } else {
            set("");
            setQuery("");
            setOpen(false);
          }
        }}
      />
    </div>
    {open && suggestions.length > 0 && <div className="lookup-options">
      {suggestions.map((row) => (
        <button type="button" key={row.id} onMouseDown={(event) => { event.preventDefault(); choose(row); }}><span>{row.name}</span>{row.code && <small>{row.code}</small>}</button>
      ))}
    </div>}
  </label>;
}

function lookupText(text) {
  return String(text || "").trim().toLowerCase();
}

function lookupLabel(row) {
  return row.code ? `${row.code} ${row.name}` : row.name;
}

function exactLookup(row, text) {
  const typed = lookupText(text);
  return [row.name, row.code, lookupLabel(row)].some((value) => lookupText(value) === typed);
}

function matchesLookup(row, text) {
  const typed = lookupText(text);
  return !typed || [row.name, row.code, lookupLabel(row)].some((value) => lookupText(value).includes(typed));
}

function Lines({ label, rows, products, qtyKey, set }) {
  function update(index, patch) {
    set(rows.map((row, i) => i === index ? { ...row, ...patch } : row));
  }
  return <div className="wide line-box"><span>{label}</span>{rows.map((row, index) => (
    <div className="line" key={index}>
      <Lookup label="Product" value={row.product_id} set={(product_id) => update(index, product_id === row.product_id ? { product_id } : { product_id, purchase_price: undefined, selling_price: undefined })} options={products} required />
      <Field label="Quantity" type="number" value={row[qtyKey]} set={(value) => update(index, { [qtyKey]: value })} required />
      <button className="secondary" type="button" disabled={rows.length === 1} onClick={() => set(rows.filter((_row, i) => i !== index))}>Remove</button>
    </div>
  ))}<button className="secondary" type="button" onClick={() => set([...rows, { product_id: "", [qtyKey]: 1 }])}>Add product</button></div>;
}

function Actions({ editing, clear, disabled = false }) {
  const label = disabled ? "Saving..." : editing ? "Update" : "Save";
  return <div className="wide form-actions"><button type="submit" className={disabled ? "saving" : ""} disabled={disabled}><Save /> <span>{label}</span></button>{editing && <button type="button" className="secondary" onClick={clear} disabled={disabled}><X /> <span>Cancel edit</span></button>}</div>;
}

function RowActions({ onEdit, onDelete }) {
  return <div className="row-actions">
    <button className="secondary icon-button" aria-label="Edit" title="Edit" onClick={onEdit}><Pencil /></button>
    <DeleteButton onClick={onDelete} />
  </div>;
}

function DeleteButton({ onClick, label = "Delete" }) {
  return <button className="danger icon-button" aria-label={label} title={label} onClick={onClick}><Trash2 /></button>;
}

function Table({ headers, rows, render, className = "", mobileCards = true }) {
  const classes = ["table-wrap", mobileCards && "mobile-cards", className].filter(Boolean).join(" ");
  return <div className={classes}><table><thead><tr><th>#</th>{headers.map((header) => <th key={header}>{header}</th>)}</tr></thead><tbody>{rows.length ? rows.map((row, index) => <tr key={row.id || `${row.pharmacy_id}-${row.product_id}-${index}`}><td data-label="#">{index + 1}</td>{render(row).map((cell, cellIndex) => <td key={cellIndex} data-label={headers[cellIndex]}>{cell}</td>)}</tr>) : <tr><td colSpan={headers.length + 1} className="empty"><span>No data yet.</span></td></tr>}</tbody></table></div>;
}

function Metric({ label, value, icon: Icon, tone = "neutral", featured = false, primaryLabel = "", details = [], className = "" }) {
  return <article className={`metric tone-${tone}${featured ? " featured" : ""}${details.length ? " grouped" : ""}${className ? ` ${className}` : ""}`}>
    <div className="metric-head">
      <span>{label}</span>
      {Icon && <Icon />}
    </div>
    {primaryLabel && <span className="metric-primary-label">{primaryLabel}</span>}
    <strong>{value}</strong>
    {details.length > 0 && <div className="metric-details">{details.map((detail) => <div className={`metric-detail tone-${detail.tone || "neutral"}`} key={detail.label}><span>{detail.label}</span><strong>{detail.value}</strong></div>)}</div>}
  </article>;
}

function MonthFilter({ filters, setFilters }) {
  return <label className="month-filter">Month<input type="month" value={filters.month} onChange={(event) => setFilters({ ...filters, month: event.target.value, startDate: "", endDate: "" })} /></label>;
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
    if (memberError) throw new Error("Invite found, but membership could not be created. Run the latest supabase/schema.sql, then log in again.");
    accepted += 1;
    await supabase.from("business_invites").delete().eq("id", invite.id);
  }
  return accepted;
}

async function select(table, businessId) {
  const rows = [];
  const pageSize = 1000;
  const idColumn = table === "business_members" ? "user_id" : "id";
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
  if (!items.length) throw new Error("Add at least one product with a quantity greater than zero.");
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
  if (!item.business_id) throw new Error("Team setup is not ready yet. Run the updated supabase/schema.sql first.");
  const email = item.email.trim().toLowerCase();
  if (!email) throw new Error("Email is required.");
  const { error } = await supabase
    .from("business_invites")
    .upsert({ business_id: item.business_id, email, role: item.role, display_name: item.display_name.trim(), invited_by: item.invited_by }, { onConflict: "business_id,email" });
  if (error) {
    if (missingInviteSchema(error)) throw new Error("Invite setup is missing. Run the latest supabase/schema.sql in Supabase SQL Editor, then refresh.");
    if (missingNameSchema(error)) throw new Error("Name setup is missing. Run the latest supabase/schema.sql in Supabase SQL Editor, then refresh.");
    throw error;
  }
}

async function renameTeamMember(member, run) {
  const display_name = prompt("Salesperson name", member.display_name || "");
  if (display_name === null) return;
  await run(() => saveTeamMemberName(member, display_name), "Name saved.");
}

async function saveTeamMemberName(member, display_name) {
  const { error } = await supabase
    .from("business_members")
    .update({ display_name: display_name.trim() })
    .eq("business_id", member.business_id)
    .eq("user_id", member.user_id);
  if (error) {
    if (missingNameSchema(error)) throw new Error("Name setup is missing. Run the latest supabase/schema.sql in Supabase SQL Editor, then refresh.");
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
  if (used) throw new Error("Cannot delete this product because it is used in deliveries, sales, or returns. Edit its name/notes instead.");
  await remove("products", row.id, "product");
  await logAudit(businessId, actorId, "delete", "product", row.code, { name: row.name });
}

async function removePharmacy(row, businessId, actorId) {
  const used = await referenceCount("delivery_batches", "pharmacy_id", row.id, businessId) + await referenceCount("sales_reports", "pharmacy_id", row.id, businessId) + await referenceCount("inventory_returns", "pharmacy_id", row.id, businessId) + await referenceCount("payments", "pharmacy_id", row.id, businessId);
  if (used) throw new Error("Cannot delete this pharmacy because it is used in deliveries, sales, returns, or payments. Edit its name/notes instead.");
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
  if (!confirm(`Delete this ${label}?`)) throw new Error("Delete cancelled.");
  const { error } = await supabase.from(table).delete().eq("id", id);
  if (error) throw error;
}

async function deleteWhere(table, column, value) {
  const { error } = await supabase.from(table).delete().eq(column, value);
  if (error) throw error;
}

async function removeTeamMember(member, currentUserId) {
  if (member.user_id === currentUserId) throw new Error("You cannot remove your own owner access.");
  if (!confirm("Remove this team member?")) throw new Error("Remove cancelled.");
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

function titleCase(value) {
  return String(value || "").replace(/\b\w/g, (char) => char.toUpperCase());
}

function creatorName(data, userId) {
  const member = data.businessMembers.find((row) => row.user_id === userId);
  return member ? memberName(member) : "Staff";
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
  return member.display_name || (member.role === "owner" ? "Owner" : "Salesperson");
}

function memberEmail(member, currentUserId, currentUserEmail) {
  if (member.email) return member.email;
  if (member.user_id === currentUserId) return currentUserEmail || "Email not saved";
  return "Email not saved";
}

function saleCode(data, row) {
  return data.salesReports.find((report) => report.id === row.report_id)?.code || "";
}

function exportCsv(name, rows, keys) {
  const csv = [keys.join(","), ...rows.map((row) => keys.map((key) => JSON.stringify(row[key] ?? "")).join(","))].join("\r\n");
  downloadFile(`${name}-${today()}.csv`, csv, "text/csv");
}

function exportMonthlyReport(month, summary, stockRows, moneyRows) {
  const lines = [
    ["Monthly report", month],
    [],
    ["Summary"],
    ["Metric", "Value"],
    ...summary,
    [],
    ["Stock"],
    ["Pharmacy", "Product", "Last stock", "Sent", "Sold", "Returned", "Remaining", "Stock loss"],
    ...stockRows.map((row) => [row.pharmacy, row.product, row.last_stock, row.sent, row.sold, row.returned, row.remaining, row.stock_loss]),
    [],
    ["Pharmacy money"],
    ["Pharmacy", "Sales value", "Payment received", "Unpaid balance", "Capital cost", "Monthly capital sent", "Profit", "Cash earned"],
    ...moneyRows.map((row) => [row.pharmacy, row.omzet, row.paid, row.balance, row.modal, row.modal_delivered, row.profit, row.cash_earned]),
  ];
  downloadFile(`monthly-report-${month}.csv`, lines.map((row) => row.map((cell) => JSON.stringify(cell ?? "")).join(",")).join("\r\n"), "text/csv");
}

function auditDetails(details) {
  if (!details || typeof details !== "object") return "";
  return Object.entries(details).map(([key, value]) => `${key}: ${value}`).join(", ");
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
  if (/not found|does not exist|Could not find/i.test(text)) {
    return `${text} Run supabase/schema.sql in the Supabase SQL Editor, then refresh.`;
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
