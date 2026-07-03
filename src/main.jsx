import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  BarChart3,
  Building2,
  CircleDollarSign,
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
  WalletCards,
  X,
} from "lucide-react";
import { hasSupabaseConfig, supabase } from "./supabase.js";
import {
  balanceReportRows,
  dashboardInsight,
  deliveries,
  emptyData,
  makeCode,
  normalizeData,
  pharmacyName,
  productName,
  sales,
  stockReportRows,
  today,
  totals,
} from "./reports.js";
import "../styles.css";

const THEME_KEY = "herbal_theme";
const APP_VERSION = "2026-06-25.2";
const money = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
const tabs = ["Dashboard", "Products", "Pharmacies", "Deliveries", "Sales", "Payments", "Expenses", "Reports"];
const tabIcons = {
  Dashboard: LayoutDashboard,
  Products: Package,
  Pharmacies: Building2,
  Deliveries: Truck,
  Sales: CircleDollarSign,
  Payments: WalletCards,
  Expenses: ReceiptText,
  Reports: BarChart3,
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
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [loadError, setLoadError] = useState("");
  const [filters, setFilters] = useState({ month: today().slice(0, 7), pharmacyId: "", startDate: "", endDate: "" });
  const [insight, setInsight] = useState("topProducts");

  async function refresh() {
    setLoading(true);
    try {
      setData(normalizeData(await loadAll()));
      setLoadError("");
    } catch (error) {
      setLoadError(friendlySupabaseError(error));
      toast(setMessage, error.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  const hasData = Object.values(data).some((rows) => rows.length);

  async function run(action, success = "Saved.") {
    try {
      const value = await action();
      await refresh();
      toast(setMessage, success);
      return { ok: true, value };
    } catch (error) {
      toast(setMessage, error.message);
      return { ok: false, error };
    }
  }

  return (
    <div className="app">
      <AppSidebar user={user} activeTab={activeTab} setActiveTab={setActiveTab} />
      <main className="content">
        <Topbar activeTab={activeTab} loading={loading} hasData={hasData} message={message} theme={theme} toggleTheme={toggleTheme} />
        {loadError && <section className="error-panel"><strong>Supabase load failed.</strong><span>{loadError}</span></section>}
        <section className="tab-page" hidden={activeTab !== "Dashboard"}><Dashboard data={data} filters={filters} setFilters={setFilters} insight={insight} setInsight={setInsight} /></section>
        <section className="tab-page" hidden={activeTab !== "Products"}><Products data={data} run={run} userId={user.id} /></section>
        <section className="tab-page" hidden={activeTab !== "Pharmacies"}><Pharmacies data={data} run={run} userId={user.id} /></section>
        <section className="tab-page" hidden={activeTab !== "Deliveries"}><Deliveries data={data} run={run} userId={user.id} /></section>
        <section className="tab-page" hidden={activeTab !== "Sales"}><Sales data={data} run={run} userId={user.id} /></section>
        <section className="tab-page" hidden={activeTab !== "Payments"}><Payments data={data} run={run} userId={user.id} /></section>
        <section className="tab-page" hidden={activeTab !== "Expenses"}><Expenses data={data} run={run} userId={user.id} /></section>
        <section className="tab-page" hidden={activeTab !== "Reports"}><Reports data={data} filters={filters} setFilters={setFilters} /></section>
      </main>
    </div>
  );
}

function AppSidebar({ user, activeTab, setActiveTab }) {
  return <aside className="sidebar">
    <div className="brand-block">
      <div className="brand-mark"><Leaf /></div>
      <div>
        <h1>Herbal Consignment</h1>
        <p>{user.email}</p>
      </div>
    </div>
    <nav aria-label="Primary navigation">
      {tabs.map((tab) => {
        const Icon = tabIcons[tab];
        return <button key={tab} className={activeTab === tab ? "active" : ""} onClick={() => setActiveTab(tab)}><Icon /> <span>{tab}</span></button>;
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
  const heroCards = [
    { label: "Sales value", value: money.format(t.omzet), icon: CircleDollarSign, tone: "green" },
    { label: "Net profit", value: money.format(t.profit), icon: BarChart3, tone: Number(t.profit) < 0 ? "red" : "green" },
    { label: "Unpaid balance", value: money.format(t.unpaid), icon: ReceiptText, tone: "amber" },
  ];
  const cards = [
    { label: filters.month ? "Stock sent this month" : "Total stock sent", value: t.sent, icon: Truck, tone: "neutral" },
    { label: filters.month ? "Sold this month" : "Total quantity sold", value: t.sold, icon: CircleDollarSign, tone: "green" },
    { label: "Total remaining stock", value: t.remaining, icon: Package, tone: "neutral" },
    { label: "Payment received", value: money.format(t.paid), icon: WalletCards, tone: "green" },
    { label: "Capital cost", value: money.format(t.modal), icon: WalletCards, tone: "neutral" },
    { label: "Monthly capital sent", value: money.format(t.modal_delivered), icon: Truck, tone: "neutral" },
    { label: "Gross profit", value: money.format(t.gross_profit), icon: BarChart3, tone: "green" },
    { label: "Expenses", value: money.format(t.expenses), icon: ReceiptText, tone: "red" },
    { label: "Cash earned", value: money.format(t.cash_earned), icon: WalletCards, tone: "green" },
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
      <section className="hero-metrics">{heroCards.map((card) => <Metric key={card.label} featured {...card} />)}</section>
      <section className="cards">{cards.map((card) => <Metric key={card.label} {...card} />)}</section>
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
    </>
  );
}

function Products({ data, run, userId }) {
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
      form={<ProductForm data={data} edit={edit} clear={closeForm} onSave={(item) => run(() => saveProduct(item, userId), "Product saved.")} />}
      table={<Table headers={["ID", "Product", "Supplier", "Modal", "Selling", "Notes", "Action"]} rows={rows} render={(row) => [
        row.code, row.name, row.supplier_name, money.format(row.purchase_price), money.format(row.selling_price), row.notes,
        <RowActions onEdit={() => openForm(row)} onDelete={() => run(() => removeProduct(row.id), "Product deleted.")} />,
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
  async function save() {
    if (edit && form.pharmacy_id !== edit.pharmacy_id) {
      const from = pharmacyName(data, edit.pharmacy_id);
      const to = pharmacyName(data, form.pharmacy_id);
      if (!confirm(`Move this whole delivery from ${from} to ${to}?`)) return { ok: false };
    }
    return onSave(form);
  }
  return <FormGrid onSubmit={() => submit(save, cancel)}>
    <Field label="Product name" value={form.name} set={(name) => setForm({ ...form, name })} required />
    <Field label="Supplier" value={form.supplier_name} set={(supplier_name) => setForm({ ...form, supplier_name })} />
    <Field label="Purchase price / modal" type="number" value={form.purchase_price} set={(purchase_price) => setForm({ ...form, purchase_price })} required />
    <Field label="Selling price" type="number" value={form.selling_price} set={(selling_price) => setForm({ ...form, selling_price })} required />
    <Field label="Notes" value={form.notes} set={(notes) => setForm({ ...form, notes })} wide textarea />
    <Actions editing={Boolean(edit)} clear={cancel} disabled={saving} />
  </FormGrid>;
}

function Pharmacies({ data, run, userId }) {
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
      form={<PharmacyForm data={data} edit={edit} clear={closeForm} onSave={(item) => run(() => savePharmacy(item, userId), "Pharmacy saved.")} />}
      table={<Table headers={["ID", "Pharmacy", "Address", "Contact", "Phone", "Notes", "Action"]} rows={rows} render={(row) => [
        row.code, row.name, row.address, row.contact_person, row.phone_number, row.notes,
        <RowActions onEdit={() => openForm(row)} onDelete={() => run(() => removePharmacy(row.id), "Pharmacy deleted.")} />,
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

function Deliveries({ data, run, userId }) {
  const [filter, setFilter] = useState("");
  const [edit, setEdit] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const rows = data.deliveryBatches
    .filter((row) => !filter || row.pharmacy_id === filter)
    .sort(byCode);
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
      title="Consignment Delivery"
      actionLabel="Add delivery"
      formTitle={edit ? "Edit delivery" : "Add delivery"}
      formOpen={formOpen}
      onAdd={() => openForm()}
      closeForm={closeForm}
      form={<DeliveryForm data={data} edit={edit} clear={closeForm} onSave={(item) => run(() => saveDelivery(item, userId), "Delivery saved.")} />}
      filter={<Lookup label="Filter deliveries by pharmacy" value={filter} set={setFilter} options={data.pharmacies} placeholder="All pharmacies" />}
      table={<Table className="delivery-table" headers={["ID", "Date", "Pharmacy", "Products sent", "Notes", "Action"]} rows={rows} render={(row) => [
        row.code,
        row.date,
        pharmacyName(data, row.pharmacy_id),
        <ItemList items={deliveryItemsForBatch(data, row.id).map((item) => `${productName(data, item.product_id)}: ${item.quantity_sent}`)} />,
        row.notes,
        <RowActions onEdit={() => openForm(row)} onDelete={() => run(() => removeDelivery(row.id), "Delivery deleted.")} />,
      ]} />}
    />
  );
}

function DeliveryForm({ data, edit, clear, onSave }) {
  const [form, setForm] = useState(blankDelivery(data));
  const [saving, submit] = useSubmitLock();
  useEffect(() => {
    if (edit) setForm(deliveryForEdit(data, edit));
  }, [edit?.id]);
  function cancel() {
    setForm(blankDelivery(data));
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

function Sales({ data, run, userId }) {
  const [filter, setFilter] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const saleRows = sales(data).filter((row) => !filter || row.pharmacy_id === filter).sort((a, b) => byText(saleCode(data, a), saleCode(data, b)) || byText(productName(data, a.product_id), productName(data, b.product_id)));
  return (
    <CrudPage
      title="Sales Report"
      actionLabel="Add sale"
      formTitle="Add sale"
      formOpen={formOpen}
      onAdd={() => setFormOpen(true)}
      closeForm={() => setFormOpen(false)}
      form={<SaleForm data={data} onSave={async (item) => {
        const result = await run(() => saveSale(item, userId), "Sales report saved.");
        if (result.ok) setFormOpen(false);
        return result;
      }} />}
      filter={<Lookup label="Filter sales by pharmacy" value={filter} set={setFilter} options={data.pharmacies} placeholder="All pharmacies" />}
      table={<Table headers={["ID", "Date", "Pharmacy", "Product", "Qty sold", "Omzet", "Profit", "Notes", "Action"]} rows={saleRows} render={(row) => {
        const product = data.products.find((item) => item.id === row.product_id);
        return [saleCode(data, row), row.date, pharmacyName(data, row.pharmacy_id), productName(data, row.product_id), row.quantity_sold, money.format(row.quantity_sold * (product?.selling_price || 0)), money.format(row.quantity_sold * ((product?.selling_price || 0) - (product?.purchase_price || 0))), row.notes, <DeleteButton onClick={() => run(() => removeSaleItem(row), "Sale deleted.")} />];
      }} />}
    />
  );
}

function SaleForm({ data, onSave }) {
  const [form, setForm] = useState(blankSale(data));
  const [saving, submit] = useSubmitLock();
  const products = form.pharmacy_id ? data.products.filter((product) => stockAt(data, form.pharmacy_id, product.id) > 0) : data.products;
  return <FormGrid onSubmit={() => submit(() => onSave(form), () => setForm(blankSale(data)))}>
    <Field label="Date" type="date" value={form.date} set={(date) => setForm({ ...form, date })} required />
    <Lookup label="Pharmacy" value={form.pharmacy_id} set={(pharmacy_id) => setForm({ ...form, pharmacy_id })} options={data.pharmacies} required />
    <Lines label="Products" rows={form.items} products={products} qtyKey="quantity_sold" set={(items) => setForm({ ...form, items })} />
    <Field label="Notes" value={form.notes} set={(notes) => setForm({ ...form, notes })} wide textarea />
    <Actions disabled={saving} />
  </FormGrid>;
}

function Payments({ data, run, userId }) {
  const [formOpen, setFormOpen] = useState(false);
  const rows = data.payments.slice().sort(byCode);
  return <CrudPage title="Payment Record" actionLabel="Add payment" formTitle="Add payment" formOpen={formOpen} onAdd={() => setFormOpen(true)} closeForm={() => setFormOpen(false)} form={<PaymentForm data={data} onSave={async (item) => {
    const result = await run(() => savePayment(item, userId), "Payment saved.");
    if (result.ok) setFormOpen(false);
    return result;
  }} />} table={<Table headers={["ID", "Date", "Pharmacy", "Amount paid", "Notes", "Action"]} rows={rows} render={(row) => [row.code, row.date, pharmacyName(data, row.pharmacy_id), money.format(row.amount_paid), row.notes, <DeleteButton onClick={() => run(() => remove("payments", row.id, "payment"), "Payment deleted.")} />]} />} />;
}

function PaymentForm({ data, onSave }) {
  const [form, setForm] = useState(blankPayment(data));
  const [saving, submit] = useSubmitLock();
  return <FormGrid onSubmit={() => submit(() => onSave(form), () => setForm(blankPayment(data)))}>
    <Field label="Date" type="date" value={form.date} set={(date) => setForm({ ...form, date })} required />
    <Lookup label="Pharmacy" value={form.pharmacy_id} set={(pharmacy_id) => setForm({ ...form, pharmacy_id })} options={data.pharmacies} required />
    <Field label="Amount paid" type="number" value={form.amount_paid} set={(amount_paid) => setForm({ ...form, amount_paid })} required />
    <Field label="Notes" value={form.notes} set={(notes) => setForm({ ...form, notes })} wide textarea />
    <Actions disabled={saving} />
  </FormGrid>;
}

function Expenses({ data, run, userId }) {
  const [formOpen, setFormOpen] = useState(false);
  const rows = data.expenses.slice().sort(byCode);
  return <CrudPage title="Expense Record" actionLabel="Add expense" formTitle="Add expense" formOpen={formOpen} onAdd={() => setFormOpen(true)} closeForm={() => setFormOpen(false)} form={<ExpenseForm data={data} onSave={async (item) => {
    const result = await run(() => saveExpense(item, userId), "Expense saved.");
    if (result.ok) setFormOpen(false);
    return result;
  }} />} table={<Table headers={["ID", "Date", "Category", "Amount", "Notes", "Action"]} rows={rows} render={(row) => [row.code, row.date, row.category, money.format(row.amount), row.notes, <DeleteButton onClick={() => run(() => remove("expenses", row.id, "expense"), "Expense deleted.")} />]} />} />;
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
            <button onClick={() => exportCsv("stock-report", stockRows, ["pharmacy", "product", "last_stock", "sent", "sold", "remaining", "inventory_value", "omzet", "modal", "modal_delivered", "modal_sold", "modal_remaining", "profit"])}>Stock CSV</button>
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
      <Table mobileCards={false} headers={["Pharmacy", "Product", "Last stock", "Sent", "Sold", "Remaining"]} rows={stockRows} render={(row) => [row.pharmacy, row.product, row.last_stock, row.sent, row.sold, row.remaining]} />
      <h3>Pharmacy Money</h3>
      <Table mobileCards={false} headers={["Pharmacy", "Sales value", "Payment received", "Unpaid balance", "Capital cost", "Profit", "Cash earned"]} rows={moneyRows} render={(row) => [row.pharmacy, money.format(row.omzet), money.format(row.paid), money.format(row.balance), money.format(row.modal), money.format(row.profit), money.format(row.cash_earned)]} />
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
  return <ShellMessage title="Herbal Consignment" text="Sign in to sync your business data." theme={theme} toggleTheme={toggleTheme}>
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

function CrudPage({ title, form, table, search, query, setQuery, filter, actionLabel = "Add", formTitle = title, formOpen = false, onAdd, closeForm }) {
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
    {(search || filter) && <section className="filters">{search && <Field label={search} type="search" value={query} set={setQuery} />}{filter}</section>}
    {table}
  </>;
}

function Dialog({ title, open, onClose, children }) {
  if (!open) return null;
  return <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose?.(); }}>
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
  </div>;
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

function Field({ label, value, set, type = "text", required = false, wide = false, textarea = false }) {
  const Tag = textarea ? "textarea" : "input";
  return <label className={wide ? "wide" : ""}>{label}<Tag type={type} value={value || ""} onChange={(event) => set(event.target.value)} required={required} /></label>;
}

function Lookup({ label, value, set, options, placeholder = "Choose", required = false }) {
  const selectedRow = options.find((row) => row.id === value);
  const selected = selectedRow?.name || "";
  const [query, setQuery] = useState(selected);
  const [open, setOpen] = useState(false);
  useEffect(() => setQuery(selected), [selected]);
  const sorted = options.slice().sort(byName);
  const suggestions = sorted
    .filter((row) => matchesLookup(row, query))
    .slice(0, 8);
  function exactOption(text) {
    if (!text.trim()) return null;
    if (selectedRow && exactLookup(selectedRow, text)) return selectedRow;
    return sorted.find((row) => exactLookup(row, text));
  }
  function firstMatch(text) {
    if (!text.trim()) return null;
    return exactOption(text) || sorted.find((row) => startsLookup(row, text));
  }
  function choose(row) {
    set(row.id);
    setQuery(row.name);
    setOpen(false);
  }
  return <label className="lookup">{label}
    <div className="lookup-control">
      <input
        value={query}
        placeholder={placeholder}
        required={required}
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onChange={(event) => {
          const text = event.target.value;
          setQuery(text);
          setOpen(true);
        }}
        onBlur={() => {
          const match = firstMatch(query);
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

function startsLookup(row, text) {
  const typed = lookupText(text);
  return [row.name, row.code, lookupLabel(row)].some((value) => lookupText(value).startsWith(typed));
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
      <Lookup label="Product" value={row.product_id} set={(product_id) => update(index, { product_id })} options={products} required />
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

function Metric({ label, value, icon: Icon, tone = "neutral", featured = false }) {
  return <article className={`metric tone-${tone}${featured ? " featured" : ""}`}>
    <div className="metric-head">
      <span>{label}</span>
      {Icon && <Icon />}
    </div>
    <strong>{value}</strong>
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

async function loadAll() {
  const [products, pharmacies, deliveryBatches, deliveryItems, salesReports, salesItems, payments, expenses] = await Promise.all([
    select("products"),
    select("pharmacies"),
    select("delivery_batches"),
    select("delivery_items"),
    select("sales_reports"),
    select("sales_items"),
    select("payments"),
    select("expenses"),
  ]);
  return {
    products,
    pharmacies,
    deliveryBatches,
    deliveryItems,
    salesReports,
    salesItems,
    payments,
    expenses,
  };
}

async function select(table) {
  const { data, error } = await supabase.from(table).select("*").order("created_at");
  if (error) throw error;
  return data || [];
}

async function saveProduct(item, owner_id) {
  await upsert("products", { ...item, code: item.id ? item.code : await nextCode("products", "P"), owner_id, purchase_price: Number(item.purchase_price), selling_price: Number(item.selling_price) });
}

async function savePharmacy(item, owner_id) {
  await upsert("pharmacies", { ...item, code: item.id ? item.code : await nextCode("pharmacies", "PH"), owner_id });
}

async function saveDelivery(item, owner_id) {
  const items = mergeLines(item.items, "quantity_sent");
  const batch = await upsert("delivery_batches", { id: item.id, owner_id, code: item.id ? item.code : await nextCode("delivery_batches", "DB"), date: item.date, pharmacy_id: item.pharmacy_id, notes: item.notes }, true);
  const { error } = await supabase.from("delivery_items").delete().eq("batch_id", batch.id);
  if (error) throw error;
  await insertRows("delivery_items", items.map((line) => ({ owner_id, batch_id: batch.id, product_id: line.product_id, quantity_sent: Number(line.quantity_sent) })));
}

async function saveSale(item, owner_id) {
  const items = mergeLines(item.items, "quantity_sold");
  const report = await upsert("sales_reports", { owner_id, code: item.id ? item.code : await nextCode("sales_reports", "S"), date: item.date, pharmacy_id: item.pharmacy_id, notes: item.notes }, true);
  const { error } = await supabase.from("sales_items").delete().eq("report_id", report.id);
  if (error) throw error;
  await insertRows("sales_items", items.map((line) => ({ owner_id, report_id: report.id, product_id: line.product_id, quantity_sold: Number(line.quantity_sold) })));
}

async function savePayment(item, owner_id) {
  await upsert("payments", { ...item, code: item.id ? item.code : await nextCode("payments", "PAY"), owner_id, amount_paid: Number(item.amount_paid) });
}

async function saveExpense(item, owner_id) {
  await upsert("expenses", { ...item, code: item.id ? item.code : await nextCode("expenses", "E"), owner_id, amount: Number(item.amount) });
}

async function upsert(table, row, single = false) {
  const query = supabase.from(table).upsert(row, { onConflict: "owner_id,code" }).select();
  const { data, error } = single ? await query.single() : await query;
  if (error) throw error;
  return single ? data : data?.[0];
}

async function insertRows(table, rows) {
  if (!rows.length) return;
  const { error } = await supabase.from(table).insert(rows);
  if (error) throw error;
}

async function nextCode(table, prefix) {
  const { data, error } = await supabase.from(table).select("code");
  if (error) throw error;
  return makeCode(prefix, data || []);
}

function mergeLines(lines, qtyKey) {
  const rows = new Map();
  for (const line of lines) {
    if (!line.product_id) continue;
    rows.set(line.product_id, {
      product_id: line.product_id,
      [qtyKey]: Number(rows.get(line.product_id)?.[qtyKey] || 0) + Number(line[qtyKey] || 0),
    });
  }
  return [...rows.values()].filter((row) => row[qtyKey] > 0);
}

async function removeProduct(id) {
  const used = await referenceCount("delivery_items", "product_id", id) + await referenceCount("sales_items", "product_id", id);
  if (used) throw new Error("Cannot delete this product because it is used in deliveries or sales. Edit its name/notes instead.");
  await remove("products", id, "product");
}

async function removePharmacy(id) {
  const used = await referenceCount("delivery_batches", "pharmacy_id", id) + await referenceCount("sales_reports", "pharmacy_id", id) + await referenceCount("payments", "pharmacy_id", id);
  if (used) throw new Error("Cannot delete this pharmacy because it is used in deliveries, sales, or payments. Edit its name/notes instead.");
  await remove("pharmacies", id, "pharmacy");
}

async function referenceCount(table, column, value) {
  const { count, error } = await supabase.from(table).select("id", { count: "exact", head: true }).eq(column, value);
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

async function removeDelivery(id) {
  await remove("delivery_batches", id, "delivery");
}

async function removeSaleItem(item) {
  // ponytail: delete the clicked product line; the report may contain other lines.
  await remove("sales_items", item.id, "sale");
  if (!await referenceCount("sales_items", "report_id", item.report_id)) {
    await deleteWhere("sales_reports", "id", item.report_id);
  }
}

function blankProduct(data) {
  return { code: makeCode("P", data.products), name: "", supplier_name: "", purchase_price: "", selling_price: "", notes: "" };
}

function blankPharmacy(data) {
  return { code: makeCode("PH", data.pharmacies), name: "", address: "", contact_person: "", phone_number: "", notes: "" };
}

function blankDelivery(data) {
  return { code: makeCode("DB", data.deliveryBatches), date: today(), pharmacy_id: "", notes: "", items: [{ product_id: "", quantity_sent: 1 }] };
}

function blankSale(data) {
  return { code: makeCode("S", data.salesReports), date: today(), pharmacy_id: "", notes: "", items: [{ product_id: "", quantity_sold: 1 }] };
}

function blankPayment(data) {
  return { code: makeCode("PAY", data.payments), date: today(), pharmacy_id: "", amount_paid: "", notes: "" };
}

function blankExpense(data) {
  return { code: makeCode("E", data.expenses), date: today(), category: "", amount: "", notes: "" };
}

function deliveryForEdit(data, batch) {
  return { ...batch, items: deliveryItemsForBatch(data, batch.id).map((item) => ({ product_id: item.product_id, quantity_sent: item.quantity_sent })) };
}

function stockAt(data, pharmacy_id, product_id) {
  const sent = deliveries(data).filter((row) => row.pharmacy_id === pharmacy_id && row.product_id === product_id).reduce((total, row) => total + row.quantity_sent, 0);
  const sold = sales(data).filter((row) => row.pharmacy_id === pharmacy_id && row.product_id === product_id).reduce((total, row) => total + row.quantity_sold, 0);
  return sent - sold;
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

function saleCode(data, row) {
  return data.salesReports.find((report) => report.id === row.report_id)?.code || "";
}

function exportCsv(name, rows, keys) {
  const csv = [keys.join(","), ...rows.map((row) => keys.map((key) => JSON.stringify(row[key] ?? "")).join(","))].join("\r\n");
  downloadFile(`${name}-${today()}.csv`, csv, "text/csv");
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

function friendlySupabaseError(error) {
  const text = error?.message || String(error);
  if (/not found|does not exist|Could not find/i.test(text)) {
    return `${text} Run supabase/schema.sql in the Supabase SQL Editor, then refresh.`;
  }
  return text;
}

createRoot(document.getElementById("root")).render(<App />);
