import assert from "node:assert/strict";
import { balanceReportRows, financeCashbookRows, inventoryMovementRows, stockReportRows, totals } from "../src/reports.js";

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
  payments: [{ id: "pay1", code: "PAY001", date: "2026-06-12", pharmacy_id: "ph1", amount_paid: 30000 }],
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
assert.equal(stock.remaining, 9);
assert.equal(stock.modal, 130000);
assert.equal(stock.modal_delivered, 50000);
assert.equal(stock.modal_sold, 40000);
assert.equal(stock.modal_remaining, 90000);
assert.equal(total.gross_profit, 20000);
assert.equal(total.paid, 30000);
assert.equal(total.expenses, 5000);
assert.equal(total.profit, 15000);
assert.equal(total.cash_earned, -15000);
assert.equal(balance.balance, 60000);
assert.equal(movements.length, 2);
assert.equal(movements[0].type, "Sale");
assert.equal(movements[0].qty_out, 4);
assert.equal(movements[1].type, "Delivery");
assert.equal(movements[1].qty_in, 5);
assert.equal(inventoryMovementRows(data, { ...filters, productId: "missing" }).length, 0);
assert.equal(cashbook.length, 3);
assert.equal(cashbook.reduce((total, row) => total + row.cash_in - row.cash_out, 0), -25000);
assert.equal(cashbook.some((row) => row.type === "Stock capital" && row.cash_out === 50000), true);

const oldExpenseData = {
  ...data,
  expenses: [...data.expenses, { id: "e-old", code: "E000", date: "2026-05-30", category: "Old expense", amount: 100000 }],
};
assert.equal(totals(oldExpenseData, filters).profit, 15000);

const repricedData = {
  ...data,
  products: [{ ...data.products[0], purchase_price: 12000, selling_price: 20000 }],
  deliveryItems: data.deliveryItems.map((row) => ({ ...row, purchase_price: 10000 })),
  salesItems: data.salesItems.map((row) => ({ ...row, purchase_price: 10000, selling_price: 15000 })),
};
const repricedStock = stockReportRows(repricedData, filters)[0];
const repricedTotal = totals(repricedData, filters);
const repricedBalance = balanceReportRows(repricedData, filters)[0];

assert.equal(repricedStock.modal_delivered, 50000);
assert.equal(repricedTotal.gross_profit, 20000);
assert.equal(repricedBalance.balance, 60000);

console.log("report tests passed");
