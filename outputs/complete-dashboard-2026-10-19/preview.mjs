import assert from "node:assert/strict";
import { readFileSync, readdirSync, copyFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { dashboardOverview, emptyData } from "../../src/reports.js";

const data = emptyData();
data.products = Array.from({ length: 25 }, (_, index) => ({ id: `p${index}`, code: `P${index}`, name: `Produk herbal ${String(index + 1).padStart(2, "0")} dengan nama cukup panjang`, purchase_price: 12000, selling_price: 18000 }));
data.pharmacies = [{ id: "a", name: "Apotek Bakti Sehat dengan nama cabang yang panjang" }, { id: "b", name: "Apotek Cempaka" }, { id: "c", name: "Apotek dengan saldo kredit" }];
data.deliveryBatches = [{ id: "da", date: "2026-06-01", pharmacy_id: "a" }, { id: "db", date: "2026-06-01", pharmacy_id: "b" }];
data.deliveryItems = data.products.flatMap((product, index) => [{ id: `da-${index}`, batch_id: "da", product_id: product.id, quantity_sent: 100, purchase_price: 10000 }, { id: `db-${index}`, batch_id: "db", product_id: product.id, quantity_sent: 10, purchase_price: 10000 }]);
for (const month of ["2026-05", "2026-07", "2026-08", "2026-09", "2026-10"]) {
  data.salesReports.push({ id: month, date: `${month}-10`, pharmacy_id: "a" });
  data.salesItems.push(...data.products.map((product, index) => ({ id: `${month}-${index}`, report_id: month, product_id: product.id, quantity_sold: index % 4 + 1, purchase_price: 10000, selling_price: index > 20 ? 5000 : 18000 })));
}
data.salesReports.push({ id: "b-sep", date: "2026-09-12", pharmacy_id: "b" });
data.salesItems.push(...data.products.slice(20).map((product, index) => ({ id: `b-${index}`, report_id: "b-sep", product_id: product.id, quantity_sold: 1, purchase_price: 10000, selling_price: 5000 })));
data.inventoryReturns = [{ id: "return", date: "2026-09-12", pharmacy_id: "a", product_id: "p0", quantity_returned: 2, reason: "expired", purchase_price: 10000 }];
data.expenses = [{ id: "jul", date: "2026-07-12", category: "Gasoline", amount: 15000 }, { id: "aug", date: "2026-08-12", category: "Gasoline", amount: 30000 }, { id: "sep", date: "2026-09-12", category: "Gasoline", amount: 750000 }, { id: "oct", date: "2026-10-12", category: "Gasoline", amount: 20000 }, { id: "food", date: "2026-10-13", category: "Food & Drink", amount: 10000 }];
data.payments = [{ id: "pay-a", date: "2026-09-15", pharmacy_id: "a", amount_paid: 100000 }, { id: "pay-b", date: "2026-10-15", pharmacy_id: "b", amount_paid: 10000 }, { id: "pay-credit", date: "2026-10-15", pharmacy_id: "c", amount_paid: 2000000 }];
data.supplierPayments = [{ id: "supplier", date: "2026-10-15", amount: 200000 }];
const model = dashboardOverview(data, { month: "2026-10" });
assert.equal(model.months.length, 6);
assert.equal(model.months[1].omzet, 0);
assert.equal(model.rankings.products.length, 20);
assert.equal(model.summary.credits, 2000000);
assert.ok(model.months.find((row) => row.month === "2026-09").profit < 0);

let source = readFileSync(new URL("../../src/main.jsx", import.meta.url), "utf8");
assert.ok(source.includes('createRoot(document.getElementById("root")).render(<App />);'));
source = source.replace('import { hasSupabaseConfig, supabase } from "./supabase.js";', 'const hasSupabaseConfig = false; const supabase = { auth: { signOut: async () => {} } };')
  .replace('import { deleteMasterRecord, saveDelivery, saveInventoryReturn, saveMasterRecord, saveMoneyRecord, saveSale, voidDocument } from "./data.js";', 'const deleteMasterRecord = null, saveDelivery = null, saveInventoryReturn = null, saveMasterRecord = null, saveMoneyRecord = null, saveSale = null, voidDocument = null;')
  .replace('createRoot(document.getElementById("root")).render(<App />);', `
const fixture = ${JSON.stringify(data)};
function DashboardPreview() {
  const [filters, setFilters] = useState({ month: "2026-10", pharmacyId: "" });
  const [theme, setTheme] = useState("light");
  const [mode, setMode] = useState("complete");
  const [pharmacyId, setPharmacyId] = useState("");
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  const props = { data: mode === "empty" ? emptyData() : fixture, filters, setFilters, loading: mode === "loading", loadError: mode === "error" ? "Connexion indisponible" : "", openQuick: () => {}, openPharmacy: setPharmacyId };
  return <div className="app"><AppSidebar user={{ email: "contoh@example.test" }} tabs={ownerTabs} activeTab="Dashboard" setActiveTab={() => {}} /><main className="content" id="workspace"><Topbar activeTab="Dashboard" hasData theme={theme} toggleTheme={() => setTheme(theme === "light" ? "dark" : "light")} /><details className="panel"><summary>Pratinjau dengan data contoh</summary><div className="workspace-actions"><button onClick={() => setMode("complete")}>Data lengkap</button><button onClick={() => setMode("empty")}>Tanpa transaksi</button><button onClick={() => setMode("error")}>Gagal memuat</button><button onClick={() => setMode("loading")}>Memuat</button></div></details><Dashboard {...props} />{pharmacyId && <Dialog title="Detail apotek" open onClose={() => setPharmacyId("")}><PharmacyDetail {...props} pharmacyId={pharmacyId} Table={Table} Metric={Metric} /></Dialog>}</main></div>;
}
createRoot(document.getElementById("root")).render(<DashboardPreview />);`);
assert.ok(!source.includes('from "./supabase.js"') && !source.includes('from "./data.js"'), "The preview must not connect to the backend");
await build({ stdin: { contents: source, resolveDir: fileURLToPath(new URL("../../src", import.meta.url)), loader: "jsx" }, bundle: true, format: "esm", platform: "browser", outfile: fileURLToPath(new URL("preview.js", import.meta.url)), loader: { ".css": "empty" }, define: { "process.env.NODE_ENV": '"production"' } });
const css = readdirSync(new URL("../../dist/assets/", import.meta.url)).find((file) => file.endsWith(".css"));
copyFileSync(new URL(`../../dist/assets/${css}`, import.meta.url), new URL("preview.css", import.meta.url));
console.log("Dashboard preview built from actual components with synthetic records, 20 ranked products, credits, empty months, and negative profit; no database access.");
