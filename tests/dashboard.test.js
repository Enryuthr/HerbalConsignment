import assert from "node:assert/strict";
import { dashboardOverview, DASHBOARD_INSIGHT_LIMIT, today, totals } from "../src/reports.js";

const data = {
  products: [{ id: "p", name: "Herbal", purchase_price: 5000, selling_price: 9999 }, { id: "q", name: "Herbal", purchase_price: 800, selling_price: 500 }],
  pharmacies: [{ id: "a", name: "Apotek A" }, { id: "b", name: "Apotek B" }, { id: "c", name: "Apotek Kredit" }],
  deliveryBatches: [{ id: "d", date: "2025-11-01", pharmacy_id: "a" }],
  deliveryItems: [{ id: "dp", batch_id: "d", product_id: "p", quantity_sent: 100, purchase_price: 1000 }, { id: "dq", batch_id: "d", product_id: "q", quantity_sent: 10, purchase_price: 800 }],
  salesReports: [{ id: "dec", date: "2025-12-31", pharmacy_id: "a" }, { id: "jan-a", date: "2026-01-01", pharmacy_id: "a" }, { id: "jan-b", date: "2026-01-10", pharmacy_id: "b" }, { id: "future", date: "2026-02-01", pharmacy_id: "a" }, { id: "void", date: "2026-01-15", pharmacy_id: "a", voided_at: "2026-01-16" }],
  salesItems: [
    { id: "dec-p", report_id: "dec", product_id: "p", quantity_sold: 4, purchase_price: 1000, selling_price: 2000 },
    { id: "jan-p", report_id: "jan-a", product_id: "p", quantity_sold: 3, purchase_price: 1000, selling_price: 2000 },
    { id: "jan-q", report_id: "jan-a", product_id: "q", quantity_sold: 1, purchase_price: 800, selling_price: 500 },
    { id: "jan-b-p", report_id: "jan-b", product_id: "p", quantity_sold: 2, purchase_price: 1000, selling_price: 2000 },
    { id: "future-p", report_id: "future", product_id: "p", quantity_sold: 5, purchase_price: 1000, selling_price: 2000 },
    { id: "void-p", report_id: "void", product_id: "p", quantity_sold: 100 },
  ],
  inventoryReturns: [
    { id: "rp", date: "2026-01-11", pharmacy_id: "a", product_id: "p", reason: "expired", quantity_returned: 1, purchase_price: 1000 },
    { id: "rq", date: "2026-01-11", pharmacy_id: "a", product_id: "q", reason: "damaged", quantity_returned: 2, purchase_price: 800 },
    { id: "rv", date: "2026-01-11", pharmacy_id: "a", product_id: "p", reason: "damaged", quantity_returned: 100, voided_at: "2026-01-12" },
  ],
  expenses: [{ id: "ed", date: "2025-12-01", category: "Gasoline", amount: 1000 }, { id: "ej", date: "2026-01-01", category: "Gasoline", amount: 700 }, { id: "ev", date: "2026-01-01", category: "Gasoline", amount: 9000, voided_at: "2026-01-02" }],
  payments: [{ id: "pa", date: "2026-01-12", pharmacy_id: "a", amount_paid: 1000 }, { id: "pc", date: "2026-01-12", pharmacy_id: "c", amount_paid: 20000 }],
  supplierPayments: [{ id: "sd", date: "2025-12-01", amount: 100 }, { id: "sj", date: "2026-01-01", amount: 2000 }, { id: "sv", date: "2026-01-01", amount: 50000, voided_at: "2026-01-02" }],
};
const overview = dashboardOverview(data, { month: "2026-01" });
assert.deepEqual(overview.months.map((row) => row.month), ["2025-08", "2025-09", "2025-10", "2025-11", "2025-12", "2026-01"]);
for (const row of overview.months) {
  const t = totals(data, { month: row.month });
  for (const key of ["omzet", "sold", "sent", "returned", "remaining", "modal_remaining", "modal_sold", "gross_profit", "stock_loss", "expenses", "profit", "paid", "supplier_payments", "unpaid"]) assert.equal(row[key], t[key], `${row.month}: ${key} must reconcile to reports`);
  assert.equal(row.profit, row.omzet - row.modal_sold - row.stock_loss - row.expenses);
  assert.equal(row.net_cash, row.paid - row.supplier_payments - row.expenses);
}
assert.equal(overview.summary.omzet, 10500, "Use recorded prices and report dates, excluding future and voided sales");
assert.equal(overview.summary.profit, 1400);
assert.equal(overview.summary.cash_out, 2700);
assert.equal(overview.summary.net_cash, 18300);
assert.notEqual(overview.summary.net_cash, overview.summary.cash_earned, "Cash movement must not subtract HPP as a second cash payment");
assert.equal(overview.summary.outstanding, 17500);
assert.equal(overview.summary.credits, 20000);
assert.equal(overview.summary.unpaid, -2500);
assert.equal(overview.summary.outstanding - overview.summary.credits, overview.summary.unpaid);
assert.equal(overview.summary.margin, 1400 / 10500);
assert.deepEqual(overview.rankings.products.map((row) => [row.id, row.value]), [["p", 5], ["q", 1]], "Keep distinct product IDs even when names match");
assert.deepEqual(overview.rankings.productProfit.map((row) => [row.id, row.value]), [["p", 4000], ["q", -1900]]);
assert.equal(overview.rankings.pharmacies.reduce((total, row) => total + row.value, 0), overview.summary.omzet);
assert.equal(overview.rankings.outstanding.reduce((total, row) => total + row.value, 0), overview.summary.outstanding);
assert.equal(overview.rankings.expenses.reduce((total, row) => total + row.value, 0), overview.summary.expenses);
assert.equal(overview.months[0].omzet, 0);
assert.equal(overview.months[0].margin, null);
assert.equal(overview.months[3].sent, 110);
assert.equal(overview.lowStock.some((row) => row.remaining <= 0 || row.remaining > 5), false);
assert.equal(overview.unsoldStock.some((row) => row.sold !== 0 || row.remaining <= 0), false);

const pharmacy = dashboardOverview(data, { month: "2026-01", pharmacyId: "a" });
assert.equal(pharmacy.summary.omzet, 6500);
assert.equal(pharmacy.summary.profit, 100);
assert.equal(pharmacy.summary.outstanding, 13500);
assert.equal(pharmacy.summary.credits, 0);
for (const row of pharmacy.months) {
  assert.equal(row.expenses, null);
  assert.equal(row.supplier_payments, null);
  assert.equal(row.cash_out, null);
  assert.equal(row.net_cash, null);
  assert.equal(row.profit, totals(data, { month: row.month, pharmacyId: "a" }).profit);
}
assert.equal(pharmacy.rankings.expenses, null);
assert.deepEqual(pharmacy.rankings.pharmacies.map((row) => row.id), ["a"]);
assert.deepEqual(dashboardOverview(data, { month: "2026-01", startDate: "2026-02-01", endDate: "2026-02-28" }), overview);
const costOnly = dashboardOverview({ expenses: [{ id: "cost", date: "2026-01-10", category: "Gasoline", amount: 5000 }] }, { month: "2026-01" });
assert.equal(costOnly.summary.profit, -5000);
assert.equal(costOnly.summary.margin, null);
assert.equal(costOnly.summary.net_cash, -5000);
assert.equal(costOnly.months.length, 6);
const empty = dashboardOverview({}, { month: "2026-01" });
assert.equal(empty.summary.profit, 0);
assert.equal(empty.summary.outstanding, 0);
assert.equal(empty.summary.credits, 0);
assert.equal(dashboardOverview({}, { month: "" }).month, today().slice(0, 7));
assert.equal(dashboardOverview({}, { month: "2026-13" }).month, today().slice(0, 7));
const many = dashboardOverview({ products: Array.from({ length: 25 }, (_, index) => ({ id: `p${index}`, name: `Produk ${index}`, purchase_price: 1, selling_price: 2 })), salesReports: [{ id: "s", date: "2026-01-01", pharmacy_id: "a" }], salesItems: Array.from({ length: 25 }, (_, index) => ({ report_id: "s", product_id: `p${index}`, quantity_sold: index + 1 })) }, { month: "2026-01" });
assert.equal(many.rankings.products.length, DASHBOARD_INSIGHT_LIMIT);
assert.equal(many.rankings.products[0].value, 25);
assert.equal(many.rankings.products.at(-1).value, 6);
console.log("Dashboard month windows, reconciliation, cash, rankings, credits and allocation tests passed");
