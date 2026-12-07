import assert from "node:assert/strict";
import { availableStock, balanceReportRows, dashboardInsight, financeCashbookRows, inventoryMovementRows, inventoryReturnLoss, pharmacyStock, stockReportRows, stockSpendingLimit, totals, validateInventoryReturn } from "../src/reports.js";

const data = {
  products: [{ id: "p1", code: "P001", name: "Oil", purchase_price: 10000, selling_price: 15000 }],
  pharmacies: [{ id: "ph1", code: "PH001", name: "Benwaras" }],
  deliveryBatches: [
    { id: "db1", code: "DB001", date: "2026-05-20", pharmacy_id: "ph1" },
    { id: "db2", code: "DB002", date: "2026-06-02", pharmacy_id: "ph1" },
  ],
  deliveryItems: [
    { id: "di1", batch_id: "db1", product_id: "p1", quantity_sent: 10 },
    { id: "di2", batch_id: "db2", product_id: "p1", quantity_sent: 5 },
  ],
  salesReports: [
    { id: "sr1", code: "S001", date: "2026-05-25", pharmacy_id: "ph1" },
    { id: "sr2", code: "S002", date: "2026-06-10", pharmacy_id: "ph1" },
  ],
  salesItems: [
    { id: "si1", report_id: "sr1", product_id: "p1", quantity_sold: 2 },
    { id: "si2", report_id: "sr2", product_id: "p1", quantity_sold: 4 },
  ],
  inventoryReturns: [{ id: "r1", code: "R001", date: "2026-06-11", pharmacy_id: "ph1", product_id: "p1", quantity_returned: 2, reason: "damaged", purchase_price: 10000 }],
  payments: [
    { id: "pay0", code: "PAY000", date: "2026-05-31", pharmacy_id: "ph1", amount_paid: 70000 },
    { id: "pay1", code: "PAY001", date: "2026-06-12", pharmacy_id: "ph1", amount_paid: 30000 },
  ],
  supplierPayments: [{ id: "sp1", code: "SPAY001", date: "2026-06-04", supplier: "Supplier A", reference: "INV-1", amount: 20000 }],
  expenses: [{ id: "e1", code: "E001", date: "2026-06-03", category: "Gasoline", amount: 5000 }],
};

const filters = { month: "2026-06" };
const stock = stockReportRows(data, filters)[0];
const total = totals(data, filters);
const balance = balanceReportRows(data, filters)[0];
const movements = inventoryMovementRows(data, filters);
const cashbook = financeCashbookRows(data, filters);

assert.equal(stock.last_stock, 8);
assert.equal(stock.sent, 5);
assert.equal(stock.sold, 4);
assert.equal(stock.returned, 2);
assert.equal(stock.remaining, 7);
assert.equal(stock.modal, 130000);
assert.equal(stock.modal_delivered, 50000);
assert.equal(stock.modal_sold, 40000);
assert.equal(stock.modal_remaining, 70000);
assert.equal(stock.stock_loss, 20000);
assert.equal(stock.inventory_value, 105000);
assert.equal(total.stock_loss, 20000);
assert.equal(total.gross_profit, 20000);
assert.equal(total.omzet, 60000);
assert.equal(total.paid, 30000);
assert.equal(total.unpaid, -10000);
assert.equal(total.outstanding, 0);
assert.equal(total.credits, 10000);
assert.equal(total.expenses, 5000);
assert.equal(total.supplier_payments, 20000);
assert.equal(total.profit, -5000);
assert.equal(total.cash_earned, -15000);
assert.deepEqual(dashboardInsight(data, {}, "topNetMargin"), [{ label: "Oil", value: 10000 }]);
const monthlyTopProductData = {
  ...data,
  products: [...data.products, { id: "p2", code: "P002", name: "Herbal", purchase_price: 8000, selling_price: 12000 }],
  salesReports: [...data.salesReports, { id: "sr3", code: "S003", date: "2026-05-26", pharmacy_id: "ph1" }],
  salesItems: [...data.salesItems, { id: "si3", report_id: "sr3", product_id: "p2", quantity_sold: 20 }],
};
assert.deepEqual(dashboardInsight(monthlyTopProductData, filters, "topProducts"), [{ label: "Oil", value: 4 }]);
assert.equal(balance.paid, 30000);
assert.equal(balance.balance, -10000);
assert.equal(movements.length, 3);
assert.equal(movements[0].type, "Return");
assert.equal(movements[0].qty_out, 2);
assert.equal(movements[1].type, "Sale");
assert.equal(movements[1].qty_out, 4);
assert.equal(movements[2].type, "Delivery");
assert.equal(movements[2].qty_in, 5);
assert.equal(inventoryMovementRows(data, { ...filters, productId: "missing" }).length, 0);
assert.equal(availableStock(data, "ph1", "p1"), 7);
assert.equal(availableStock(data, "ph1", "p1", "2026-05-19"), 0);
assert.equal(pharmacyStock(data, "ph1", "2026-05-25").get("p1"), 8);
assert.equal(pharmacyStock(data, "other", "2026-06-12").size, 0);
assert.equal(validateInventoryReturn(data, { pharmacy_id: "ph1", product_id: "p1", quantity_returned: 7 }), 7);
assert.throws(() => validateInventoryReturn(data, { pharmacy_id: "ph1", product_id: "p1", date: "2026-05-19", quantity_returned: 1 }), /Hanya 0 unit/);
assert.throws(() => validateInventoryReturn(data, { pharmacy_id: "ph1", product_id: "p1", quantity_returned: 8 }), /Hanya 7 unit yang tersedia untuk diretur/);
assert.equal(inventoryReturnLoss(data, { product_id: "p1", quantity_returned: 2, reason: "expired", purchase_price: 10000 }), 20000);
assert.equal(inventoryReturnLoss(data, { product_id: "p1", quantity_returned: 2, reason: "restocked", purchase_price: 10000 }), 0);
assert.equal(cashbook.length, 3);
assert.equal(cashbook.reduce((total, row) => total + row.cash_in - row.cash_out, 0), 5000);
assert.equal(cashbook.some((row) => row.type === "Supplier payment" && row.cash_out === 20000), true);
assert.equal(cashbook.some((row) => row.type === "Stock capital"), false);

const oldExpenseData = {
  ...data,
  expenses: [...data.expenses, { id: "e-old", code: "E000", date: "2026-05-30", category: "Old expense", amount: 100000 }],
};
assert.equal(totals(oldExpenseData, filters).profit, -5000);

const priorReturnData = {
  ...data,
  inventoryReturns: [...data.inventoryReturns, { id: "r-old", code: "R000", date: "2026-05-26", pharmacy_id: "ph1", product_id: "p1", quantity_returned: 1, reason: "expired", purchase_price: 10000 }],
};
assert.equal(stockReportRows(priorReturnData, filters)[0].remaining, 6);
assert.equal(stockReportRows(priorReturnData, filters)[0].modal, 120000);
assert.equal(totals(priorReturnData, filters).stock_loss, 20000);
assert.equal(totals(priorReturnData, filters).profit, -5000);

const repricedData = {
  ...data,
  products: [{ ...data.products[0], purchase_price: 12000, selling_price: 20000 }],
  deliveryItems: data.deliveryItems.map((row) => ({ ...row, purchase_price: 10000 })),
  salesItems: data.salesItems.map((row) => ({ ...row, purchase_price: 10000, selling_price: 15000 })),
  inventoryReturns: data.inventoryReturns.map((row) => ({ ...row, purchase_price: 10000 })),
};
const repricedStock = stockReportRows(repricedData, filters)[0];
const repricedTotal = totals(repricedData, filters);
const repricedBalance = balanceReportRows(repricedData, filters)[0];

assert.equal(repricedStock.modal_delivered, 50000);
assert.equal(repricedStock.stock_loss, 20000);
assert.equal(repricedTotal.gross_profit, 20000);
assert.equal(repricedTotal.profit, -5000);
assert.equal(repricedTotal.cash_earned, -15000);
assert.equal(repricedBalance.paid, 30000);
assert.equal(repricedBalance.balance, -10000);

const mixedCosts = {
  ...data,
  deliveryBatches: [{ id: "first", date: "2026-06-01", pharmacy_id: "ph1" }],
  deliveryItems: [{ id: "first-item", batch_id: "first", product_id: "p1", quantity_sent: 5, purchase_price: 10000, expires_on: "2027-02-01" }],
  salesReports: [data.salesReports[1]],
  salesItems: [{ ...data.salesItems[1], purchase_price: 15000, selling_price: 18000 }],
  inventoryReturns: [],
};
const closing = stockReportRows(mixedCosts, filters)[0];
assert.equal(closing.remaining, 1);
assert.equal(closing.modal_remaining, 10000, "A cost change cannot turn one remaining unit into negative purchase value");
assert.equal(closing.modal_sold, 60000, "HPP stays tied to the saved sale price snapshot");
mixedCosts.deliveryBatches.push({ id: "sooner", date: "2026-06-02", pharmacy_id: "ph1" });
mixedCosts.deliveryItems.push({ id: "second-item", batch_id: "sooner", product_id: "p1", quantity_sent: 2, purchase_price: 20000, expires_on: "2027-01-01" });
mixedCosts.inventoryReturns.push({ id: "return", date: "2026-06-11", pharmacy_id: "ph1", product_id: "p1", quantity_returned: 1, reason: "damaged", purchase_price: 15000 });
const July = stockReportRows(mixedCosts, { month: "2026-07" })[0];
assert.equal(July.last_stock, 2);
assert.equal(July.modal, 20000);
assert.equal(July.modal_remaining, 20000, "The earliest-expiry lot is consumed before the older delivery");
assert.equal(totals(mixedCosts, { startDate: "2026-06-10", endDate: "2026-06-11" }).modal_remaining, -70000, "Custom ranges retain net stock movement");

const monthlyProfitData = {
  ...repricedData,
  pharmacies: [...data.pharmacies, { id: "ph2", name: "Apotek lain" }],
  salesReports: [...data.salesReports, { id: "sr-other", date: "2026-09-10", pharmacy_id: "ph2" }, { id: "sr-void", date: "2026-10-10", pharmacy_id: "ph1", voided_at: "2026-10-11" }],
  salesItems: [...repricedData.salesItems, { id: "si-other", report_id: "sr-other", product_id: "p1", quantity_sold: 1, purchase_price: 10000, selling_price: 12000 }, { id: "si-void", report_id: "sr-void", product_id: "p1", quantity_sold: 100 }],
  inventoryReturns: [...data.inventoryReturns, { id: "r-only", date: "2026-08-10", pharmacy_id: "ph1", product_id: "p1", quantity_returned: 1, reason: "expired", purchase_price: 10000 }, { id: "r-void", date: "2026-10-10", pharmacy_id: "ph1", product_id: "p1", quantity_returned: 100, reason: "damaged", voided_at: "2026-10-11" }],
  expenses: [...data.expenses, { id: "e-only", date: "2026-07-10", amount: 7000 }, { id: "e-sep", date: "2026-09-10", amount: 9000 }, { id: "e-void", date: "2026-10-10", amount: 1000000, voided_at: "2026-10-11" }],
};
const monthlyProfit = dashboardInsight(monthlyProfitData, {}, "monthlyProfit");
assert.deepEqual(monthlyProfit, [
  { label: "2026-05", value: 10000, omzet: 30000, modal_sold: 20000, stock_loss: 0, expenses: 0 },
  { label: "2026-06", value: -5000, omzet: 60000, modal_sold: 40000, stock_loss: 20000, expenses: 5000 },
  { label: "2026-07", value: -7000, omzet: 0, modal_sold: 0, stock_loss: 0, expenses: 7000 },
  { label: "2026-08", value: -10000, omzet: 0, modal_sold: 0, stock_loss: 10000, expenses: 0 },
  { label: "2026-09", value: -7000, omzet: 12000, modal_sold: 10000, stock_loss: 0, expenses: 9000 },
], "Monthly profit must use transaction prices, include cost-only months, and exclude voided documents");
assert.deepEqual(dashboardInsight(monthlyProfitData, { month: "2026-05" }, "monthlyProfit"), monthlyProfit, "The trend spans activity months independently of the summary period");
assert.equal(monthlyProfit.reduce((sum, row) => sum + row.value, 0), totals(monthlyProfitData).profit, "Monthly results must reconcile to business profit without subtracting cash payments");
assert.deepEqual(dashboardInsight(monthlyProfitData, { pharmacyId: "ph1" }, "monthlyProfit").map((row) => [row.label, row.value, row.expenses]), [["2026-05", 10000, 0], ["2026-06", 0, 0], ["2026-08", -10000, 0]], "Pharmacy profit must exclude other pharmacies and unallocated business expenses, and retain zero profit");
const expenseOnlyData = { expenses: Array.from({ length: 9 }, (_, index) => ({ id: `e-${index}`, date: `2026-${String(index + 1).padStart(2, "0")}-01`, amount: 1000 })) };
assert.deepEqual(dashboardInsight(expenseOnlyData, {}, "monthlyProfit").map((row) => [row.label, row.value]), ["04", "05", "06", "07", "08", "09"].map((month) => [`2026-${month}`, -1000]), "Show the latest six activity months in chronological order even without sales");
assert.deepEqual(dashboardInsight({}, {}, "monthlyProfit"), []);

const stockHistory = {
  payments: [
    { code: "PAY001", date: "2026-07-10", amount_paid: 30000000 },
    { code: "PAY002", date: "2026-08-10", amount_paid: 20000000 },
    { code: "PAY003", date: "2026-08-20", amount_paid: 9000000 },
    { code: "PAY004", date: "2026-09-10", amount_paid: 36000000 },
    { code: "PAY005", date: "2026-08-15", amount_paid: 80000000, voided_at: "2026-08-16" },
    { code: "PAY006", date: "2026-10-10", amount_paid: 32000000 },
  ],
  expenses: [
    { code: "E001", date: "2026-07-11", amount: 900000 },
    { code: "E002", date: "2026-09-11", amount: 1200000 },
    { code: "E003", date: "2026-09-12", amount: 50000000, voided_at: "2026-09-13" },
    { code: "E004", date: "2026-10-11", amount: 2000000 },
  ],
  supplierPayments: [
    { code: "SP001", date: "2026-06-10", amount: 75000000 },
    { code: "SP002", date: "2026-09-22", amount: 25000000 },
  ],
};
assert.deepEqual(stockSpendingLimit(stockHistory, "2026-10"), {
  firstMonth: "2026-07", lastMonth: "2026-09", limit: 30466666,
}, "Average all completed-month receipts, subtract the highest expenses, and round down to whole rupiah");
assert.deepEqual(stockSpendingLimit(stockHistory, "2026-11"), {
  firstMonth: "2026-07", lastMonth: "2026-10", limit: 29750000,
}, "The newly closed month contributes its receipts and expenses automatically");
assert.equal(stockSpendingLimit(stockHistory, "2026-09").limit, 28600000, "Ignore the planning month's changes until it closes");
assert.equal(stockSpendingLimit(stockHistory, "2026-10", { amount: 6000000, endMonth: "2026-10" }).limit, 24466666, "The last installment month is inclusive");
assert.equal(stockSpendingLimit(stockHistory, "2026-10", { amount: 6000000, endMonth: "2026-09" }).limit, 30466666, "Expired installments free up their budget");
assert.equal(stockSpendingLimit(stockHistory, "2026-10", { amount: 32000000, endMonth: "" }).limit, 0, "Expenses and debt can exhaust the whole stock budget");
assert.equal(stockSpendingLimit({ ...stockHistory, payments: stockHistory.payments.filter((row) => row.date < "2026-09-01") }, "2026-10").limit, 18466666, "A completed month without collections counts as zero receipts");
assert.equal(stockSpendingLimit(stockHistory, "2026-07"), null, "When no completed collection month exists, there is no estimate");
assert.deepEqual(stockSpendingLimit({ payments: [{ code: "PAY007", date: "2026-12-31", amount_paid: 12000 }] }, "2027-01"), {
  firstMonth: "2026-12", lastMonth: "2026-12", limit: 12000,
});

console.log("report tests passed");
