import assert from "node:assert/strict";
import { availableStock, balanceReportRows, dashboardInsight, financeCashbookRows, inventoryMovementRows, inventoryReturnLoss, stockReportRows, totals, validateInventoryReturn } from "../src/reports.js";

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
assert.equal(total.expenses, 5000);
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
assert.equal(validateInventoryReturn(data, { pharmacy_id: "ph1", product_id: "p1", quantity_returned: 7 }), 7);
assert.throws(() => validateInventoryReturn(data, { pharmacy_id: "ph1", product_id: "p1", quantity_returned: 8 }), /Hanya 7 unit yang tersedia untuk diretur/);
assert.equal(inventoryReturnLoss(data, { product_id: "p1", quantity_returned: 2, reason: "expired", purchase_price: 10000 }), 20000);
assert.equal(inventoryReturnLoss(data, { product_id: "p1", quantity_returned: 2, reason: "restocked", purchase_price: 10000 }), 0);
assert.equal(cashbook.length, 3);
assert.equal(cashbook.reduce((total, row) => total + row.cash_in - row.cash_out, 0), -25000);
assert.equal(cashbook.some((row) => row.type === "Stock capital" && row.cash_out === 50000), true);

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

console.log("report tests passed");
