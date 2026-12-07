import assert from "node:assert/strict";
import { dashboardOverview, DASHBOARD_INSIGHT_LIMIT, groupAgedStock, today, totals } from "../src/reports.js";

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
const averageData = { ...data, payments: [...data.payments, { date: "2026-04-01", pharmacy_id: "b", amount_paid: 90000 }] };
const average = dashboardOverview(averageData, { month: "2025-12" }, "2026-04-02").monthlyAverage;
assert.deepEqual([average.firstMonth, average.lastMonth, average.count], ["2025-11", "2026-03", 5]);
const completed = ["2025-11", "2025-12", "2026-01", "2026-02", "2026-03"].map((month) => totals(data, { month }));
for (const key of ["omzet", "sold", "profit", "paid", "modal_delivered", "expenses"]) {
  assert.equal(average[key], completed.reduce((sum, row) => sum + row[key], 0) / 5, `Average ${key} includes the empty month and excludes April`);
}
const pharmacyAverage = dashboardOverview(averageData, { pharmacyId: "b" }, "2026-04-02").monthlyAverage;
assert.deepEqual([pharmacyAverage.firstMonth, pharmacyAverage.count, pharmacyAverage.paid, pharmacyAverage.expenses], ["2026-01", 3, 0, null]);
assert.equal(dashboardOverview(averageData, { pharmacyId: "b" }, "2026-01-15").monthlyAverage, null);
assert.deepEqual(overview.months.map((row) => row.month), ["2025-08", "2025-09", "2025-10", "2025-11", "2025-12", "2026-01"]);
for (const row of overview.months) {
  const t = totals(data, { month: row.month });
  for (const key of ["omzet", "sold", "sent", "returned", "remaining", "modal_delivered", "modal_remaining", "modal_sold", "gross_profit", "stock_loss", "expenses", "profit", "paid", "supplier_payments", "unpaid"]) assert.equal(row[key], t[key], `${row.month}: ${key} must reconcile to reports`);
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
assert.deepEqual(overview.outstandingPharmacies.map((row) => [row.id, row.value]), [["a", 13500], ["b", 4000]], "List positive balances through month-end in descending order");
assert.equal(overview.rankings.expenses.reduce((total, row) => total + row.value, 0), overview.summary.expenses);
assert.equal(overview.months[0].omzet, 0);
assert.equal(overview.months[0].margin, null);
assert.equal(overview.months[3].sent, 110);
assert.equal(overview.summary.deliveryCount, 0, "Opening stock does not count as a delivery in the selected month");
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
assert.deepEqual(pharmacy.outstandingPharmacies.map((row) => row.id), ["a"], "The list follows the dashboard pharmacy filter");
assert.deepEqual(dashboardOverview(data, { month: "2026-01", pharmacyId: "c" }).outstandingPharmacies, [], "A credit never appears in the unpaid list");
assert.deepEqual(dashboardOverview(data, { month: "2026-01", startDate: "2026-02-01", endDate: "2026-02-28" }), overview);
const deliveryData = {
  ...data,
  deliveryBatches: [
    ...data.deliveryBatches,
    { id: "d-a", date: "2026-01-12", pharmacy_id: "a" },
    { id: "d-b", date: "2026-01-12", pharmacy_id: "b" },
    { id: "d-void", date: "2026-01-12", pharmacy_id: "a", voided_at: "2026-01-13" },
    { id: "d-next", date: "2026-02-01", pharmacy_id: "a" },
  ],
  deliveryItems: [
    ...data.deliveryItems,
    { id: "d-ap", batch_id: "d-a", product_id: "p", quantity_sent: 5, purchase_price: 1100 },
    { id: "d-aq", batch_id: "d-a", product_id: "q", quantity_sent: 2, purchase_price: 700 },
    { id: "d-bp", batch_id: "d-b", product_id: "p", quantity_sent: 3, purchase_price: null },
    { id: "d-vp", batch_id: "d-void", product_id: "p", quantity_sent: 100 },
    { id: "d-np", batch_id: "d-next", product_id: "p", quantity_sent: 100 },
  ],
};
const deliverySummary = dashboardOverview(deliveryData, { month: "2026-01" }).summary;
assert.deepEqual([deliverySummary.deliveryCount, deliverySummary.sent, deliverySummary.modal_delivered], [2, 10, 21900], "Count each shipment once and value its items using recorded or fallback purchase prices");
const pharmacyDeliverySummary = dashboardOverview(deliveryData, { month: "2026-01", pharmacyId: "a" }).summary;
assert.deepEqual([pharmacyDeliverySummary.deliveryCount, pharmacyDeliverySummary.sent, pharmacyDeliverySummary.modal_delivered], [1, 7, 6900], "Shipment count, units, and value all follow the pharmacy filter");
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
const debtorPharmacies = Array.from({ length: 25 }, (_, index) => ({ id: `ap${index}`, name: `Apotek ${index}` }));
const manyDebtors = dashboardOverview({
  products: [data.products[0]],
  pharmacies: debtorPharmacies,
  salesReports: debtorPharmacies.map((row) => ({ id: row.id, pharmacy_id: row.id, date: "2026-01-01" })),
  salesItems: debtorPharmacies.map((row, index) => ({ report_id: row.id, product_id: "p", quantity_sold: index + 1, selling_price: 1000 })),
}, { month: "2026-01" });
assert.equal(manyDebtors.rankings.outstanding.length, DASHBOARD_INSIGHT_LIMIT);
assert.equal(manyDebtors.outstandingPharmacies.length, debtorPharmacies.length, "The card list includes pharmacies beyond the chart limit");
assert.equal(manyDebtors.outstandingPharmacies.reduce((total, row) => total + row.value, 0), manyDebtors.summary.outstanding);

const agingData = {
  products: data.products, pharmacies: data.pharmacies,
  deliveryBatches: [
    { id: "older", date: "2026-08-01", pharmacy_id: "a" },
    { id: "boundary", date: "2026-08-31", pharmacy_id: "a" },
    { id: "newer", date: "2026-10-01", pharmacy_id: "a" },
    { id: "old-other", date: "2026-07-31", pharmacy_id: "b" },
    { id: "void-old", date: "2026-07-01", pharmacy_id: "a", voided_at: "2026-07-02" },
  ],
  deliveryItems: [
    { batch_id: "older", product_id: "p", quantity_sent: 5 },
    { batch_id: "boundary", product_id: "p", quantity_sent: 10 },
    { batch_id: "newer", product_id: "p", quantity_sent: 12 },
    { batch_id: "old-other", product_id: "q", quantity_sent: 6 },
    { batch_id: "void-old", product_id: "p", quantity_sent: 100 },
  ],
  salesReports: [{ id: "age-sale", date: "2026-11-15", pharmacy_id: "a" }, { id: "future-sale", date: "2026-12-05", pharmacy_id: "a" }],
  salesItems: [{ report_id: "age-sale", product_id: "p", quantity_sold: 3 }, { report_id: "future-sale", product_id: "p", quantity_sold: 10 }],
  inventoryReturns: [{ id: "age-return", date: "2026-11-20", pharmacy_id: "a", product_id: "p", quantity_returned: 1, reason: "damaged" }],
};
const agingFilter = { month: "2026-11" };
const aging = dashboardOverview(agingData, agingFilter, "2026-12-01").agedStock;
assert.equal(aging.asOf, "2026-11-30");
assert.equal(aging.cutoff, "2026-08-31");
assert.equal(aging.minimumMonths, 3);
assert.equal(aging.units, 17);
assert.deepEqual(aging.rows.map((row) => [row.pharmacy_id, row.product_id, row.oldestDelivery, row.units]), [
  ["b", "q", "2026-07-31", 6], ["a", "p", "2026-08-01", 11],
], "Combine only aged units that remain at each pharmacy, sorted by oldest delivery");
const beforeAnniversary = dashboardOverview(agingData, agingFilter, "2026-11-29").agedStock;
assert.equal(beforeAnniversary.units, 7, "An August 31 delivery reaches three months on November 30");
const scopedAging = dashboardOverview(agingData, { ...agingFilter, pharmacyId: "a" }, "2026-12-01").agedStock;
assert.equal(scopedAging.units, 11);
assert.equal(scopedAging.rows[0].pharmacy, "Apotek A");
const futureAging = dashboardOverview(agingData, { month: "2027-01" }, "2026-12-01").agedStock;
assert.equal(futureAging.asOf, "2026-12-01");
assert.equal(futureAging.units, 17, "Future sales and future month-end never affect stock as of today");
const rotated = { ...agingData, salesItems: agingData.salesItems.map((row) => row.report_id === "age-sale" ? { ...row, quantity_sold: 15 } : row) };
assert.equal(dashboardOverview(rotated, { ...agingFilter, pharmacyId: "a" }, "2026-12-01").agedStock.units, 0, "Fresh stock remaining after selling the older stock is not flagged");
const fefo = { ...agingData, deliveryItems: agingData.deliveryItems.map((row) => row.batch_id === "newer" ? { ...row, expires_on: "2026-12-31" } : row) };
assert.equal(dashboardOverview(fefo, { ...agingFilter, pharmacyId: "a" }, "2026-12-01").agedStock.units, 15, "Sales and returns follow existing expiry-first allocation");

const breakdownData = { ...agingData,
  deliveryBatches: [...agingData.deliveryBatches,
    { id: "june-a", date: "2026-06-15", pharmacy_id: "a" },
    { id: "june-a-later", date: "2026-06-21", pharmacy_id: "a" },
    { id: "june-b", date: "2026-06-18", pharmacy_id: "b" },
  ],
  deliveryItems: [...agingData.deliveryItems,
    { batch_id: "june-a", product_id: "p", quantity_sent: 7 },
    { batch_id: "june-a-later", product_id: "p", quantity_sent: 4 },
    { batch_id: "june-a", product_id: "q", quantity_sent: 2 },
    { batch_id: "june-b", product_id: "p", quantity_sent: 4 },
  ],
};
const breakdown = dashboardOverview(breakdownData, agingFilter, "2026-12-01").agedStock;
assert.deepEqual(breakdown.deliveryMonths, ["2026-06", "2026-07", "2026-08"]);
assert.equal(breakdown.units, 34);
const summarizeGroups = (groups) => groups.map(({ id, units }) => [id, units]);
assert.deepEqual(summarizeGroups(groupAgedStock(breakdown.rows, "product")), [["p", 26], ["q", 8]], "Group by product ID even when two products share a name");
assert.deepEqual(summarizeGroups(groupAgedStock(breakdown.rows, "pharmacy")), [["a", 24], ["b", 10]]);
const juneProducts = groupAgedStock(breakdown.rows, "product", "2026-06");
assert.deepEqual(summarizeGroups(juneProducts), [["p", 11], ["q", 2]]);
assert.deepEqual(juneProducts[0].rows.map((row) => [row.pharmacy_id, row.units]), [["a", 7], ["b", 4]], "June quantities reflect sales and returns while excluding later deliveries");
assert.deepEqual(summarizeGroups(groupAgedStock(breakdown.rows, "pharmacy", "2026-06")), [["a", 9], ["b", 4]]);
const smallestJuneProducts = groupAgedStock(breakdown.rows, "product", "2026-06", "lowest");
assert.deepEqual(summarizeGroups(smallestJuneProducts), [["q", 2], ["p", 11]]);
assert.deepEqual(smallestJuneProducts[1].rows.map((row) => row.pharmacy_id), ["b", "a"], "Sort detail rows by the same scoped quantities as the groups");
const smallestJunePharmacies = groupAgedStock(breakdown.rows, "pharmacy", "2026-06", "lowest");
assert.deepEqual(summarizeGroups(smallestJunePharmacies), [["b", 4], ["a", 9]]);
assert.deepEqual(smallestJunePharmacies[1].rows.map((row) => row.product_id), ["q", "p"]);
const namedRows = breakdown.rows.map((row) => ({
  ...row,
  product: row.product_id === "p" ? "Produk 10" : "Produk 2",
  pharmacy: row.pharmacy_id === "a" ? "Apotek 10" : "Apotek 2",
}));
const namedJuneProducts = groupAgedStock(namedRows, "product", "2026-06", "name");
assert.deepEqual(summarizeGroups(namedJuneProducts), [["q", 2], ["p", 11]]);
assert.deepEqual(namedJuneProducts[1].rows.map((row) => row.pharmacy_id), ["b", "a"]);
assert.deepEqual(summarizeGroups(groupAgedStock(namedRows, "pharmacy", "2026-06", "name")), [["b", 4], ["a", 9]]);
const [augustProduct] = groupAgedStock(breakdown.rows, "product", "2026-08");
assert.equal(augustProduct.rows[0].oldestDelivery, "2026-08-01");
assert.deepEqual(groupAgedStock(breakdown.rows, "product", "2026-10"), []);
console.log("Dashboard month windows, reconciliation, cash, rankings, credits and allocation tests passed");
