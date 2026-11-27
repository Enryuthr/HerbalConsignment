import assert from "node:assert/strict";
import { emptyData } from "../src/reports.js";
import { monthEnd, stockReconciliation, monthlyReviewChecks, reviewSourceHash, pharmacyStatement, collectionRows, lotStockRows } from "../src/operations.js";

const data = { ...emptyData(), products: [{ id: "p", name: "Produk", purchase_price: 10, selling_price: 20 }], pharmacies: [{ id: "a", name: "Apotek A" }, { id: "b", name: "Apotek B" }],
  deliveryBatches: [{ id: "d", date: "2026-01-01", pharmacy_id: "a" }, { id: "later", date: "2026-01-05", pharmacy_id: "a" }],
  deliveryItems: [{ id: "di", batch_id: "d", product_id: "p", quantity_sent: 10, purchase_price: 10, lot_number: "L1", expires_on: "2026-02-01" }, { id: "di2", batch_id: "later", product_id: "p", quantity_sent: 5, purchase_price: 10, lot_number: "L2", expires_on: "2026-04-01" }],
  salesReports: [{ id: "s", date: "2026-01-03", pharmacy_id: "a", code: "S1" }],
  salesItems: [{ id: "si", report_id: "s", product_id: "p", quantity_sold: 4, purchase_price: 10, selling_price: 20 }],
  payments: [{ id: "pay", date: "2026-01-04", pharmacy_id: "a", amount_paid: 100 }, { id: "payb", date: "2026-01-04", pharmacy_id: "b", amount_paid: 30 }],
  stockCounts: [{ id: "count", date: "2026-01-04", pharmacy_id: "a", product_id: "p", quantity_counted: 4 }],
  pharmacyFollowups: [{ pharmacy_id: "a", next_followup: "2026-01-06" }] };
assert.equal(monthEnd("2024-02"), "2024-02-29");
assert.equal(monthEnd("2026-12"), "2026-12-31");
assert.throws(() => monthEnd("2026-13"));
const reconciliation = stockReconciliation(data, "2026-01-10");
assert.equal(reconciliation.checked, 1);
assert.equal(reconciliation.issues[0].expected, 6, "A later delivery must not change a past stock count");
assert.equal(reconciliation.issues[0].variance, -2);
assert.equal(stockReconciliation({ ...data, stockCounts: [{ ...data.stockCounts[0], id: "z", created_at: "2026-01-04T10:00:00Z", quantity_counted: 2 }, { ...data.stockCounts[0], id: "a", created_at: "2026-01-04T11:00:00Z", quantity_counted: 6 }] }, "2026-01-10").issues.length, 0, "The latest count on the same day is chosen by creation time, not random UUID order");
assert.equal(stockReconciliation({ ...data, stockCounts: [{ id: "c", date: "2026-01-04", pharmacy_id: "b", product_id: "p", quantity_counted: 3 }] }, "2026-01-10").issues[0].variance, 3, "Unrecorded physical stock is detected");
const negative = { ...data, stockCounts: [], salesItems: [{ ...data.salesItems[0], quantity_sold: 12 }] };
assert.equal(stockReconciliation(negative, "2026-01-10").issues[0].variance, -2, "Historical negative stock remains visible to owners after replenishment");
const voided = { ...negative, salesReports: [{ ...data.salesReports[0], voided_at: "2026-01-06" }] };
assert.equal(stockReconciliation(voided, "2026-01-10").issues.length, 0);
const review = monthlyReviewChecks(data, "2026-01");
assert.equal(review.expenseCount, 0);
assert.equal(review.totals.profit, 40);
assert.equal(review.costsToCheck.length, 0);
assert.equal(monthlyReviewChecks({ ...data, salesItems: [{ ...data.salesItems[0], purchase_price: null }] }, "2026-01").costsToCheck.length, 1);
const hash = await reviewSourceHash(data, "2026-01");
assert.match(hash, /^[a-f0-9]{64}$/);
assert.equal(hash, await reviewSourceHash({ ...data, products: [{ ...data.products[0], name: "Renamed" }], deliveryItems: [...data.deliveryItems].reverse() }, "2026-01"));
assert.notEqual(hash, await reviewSourceHash({ ...data, payments: [{ ...data.payments[0], amount_paid: 101 }, data.payments[1]] }, "2026-01"));
assert.equal(hash, await reviewSourceHash({ ...data, expenses: [{ id: "future", date: "2026-02-01", amount: 999 }] }, "2026-01"));
const statement = pharmacyStatement(data, "a", "2026-01-10");
assert.equal(statement.rows.length, 2);
assert.equal(statement.balance, -20);
assert.equal(statement.outstanding, 0);
assert.equal(statement.credit, 20);
assert.equal(collectionRows(data, "2026-01-10").find((row) => row.pharmacy_id === "b").credit, 30);
assert.equal(collectionRows({ ...data, payments: [] }, "2026-01-10")[0].followupDue, true);
assert.equal(collectionRows(data, "2026-01-10")[0].agreedDue, false, "No overdue classification is invented without an agreed due date");
const lots = lotStockRows(data, "2026-01-10");
assert.deepEqual(lots.map((row) => row.remaining), [6, 5]);
assert.equal(lots[0].status, "Dalam 30 hari");
assert.equal(lotStockRows(data, "2026-03-01")[0].status, "Kedaluwarsa");
assert.equal(lotStockRows(negative, "2026-01-10").reduce((sum, row) => sum + row.remaining, 0), 3, "Later receipt first covers the earlier deficit");
assert.equal(lotStockRows({ ...data, deliveryItems: data.deliveryItems.map(({ expires_on, ...row }) => row) }, "2026-01-10")[0].status, "Tanggal belum dicatat");
assert.equal(lotStockRows(voided, "2026-01-10").reduce((sum, row) => sum + row.remaining, 0), 15);
console.log("Stock reconciliation, monthly review hashes, collection statements and FEFO expiry tests passed");
