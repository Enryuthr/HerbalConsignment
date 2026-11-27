import assert from "node:assert/strict";
import { normalizeData, stockReportRows } from "../src/reports.js";

const data = {
  products: [{ id: "p1", name: "Produk", purchase_price: 100, selling_price: 150 }],
  pharmacies: [{ id: "a1", name: "Apotek" }],
  deliveryBatches: [{ id: "d1", date: "2026-09-01", pharmacy_id: "a1" }],
  deliveryItems: [{ id: "di1", batch_id: "d1", product_id: "p1", quantity_sent: 5 }],
  salesReports: [{ id: "s1", date: "2026-09-02", pharmacy_id: "a1", voided_at: "2026-09-03T00:00:00Z" }],
  salesItems: [{ id: "si1", report_id: "s1", product_id: "p1", quantity_sold: 4 }],
};

const row = stockReportRows(normalizeData(data))[0];
assert.equal(row.remaining, 5);
assert.equal(row.sold, 0);
assert.equal(row.omzet, 0);

console.log("voided sale behavior test passed");
