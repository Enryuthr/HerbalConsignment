import assert from "node:assert/strict";
import { normalizeData, stockReportRows, validateInventoryReturn } from "../src/reports.js";

const data = normalizeData({
  products: [{ id: "p1", name: "Produk", purchase_price: 100, selling_price: 150 }],
  pharmacies: [{ id: "a1", name: "Apotek" }],
  deliveryBatches: [{ id: "d1", date: "2026-09-01", pharmacy_id: "a1" }],
  deliveryItems: [{ id: "di1", batch_id: "d1", product_id: "p1", quantity_sent: 5 }],
  inventoryReturns: [],
});

assert.equal(validateInventoryReturn(data, { pharmacy_id: "a1", product_id: "p1", quantity_returned: 5 }), 5);
assert.throws(() => validateInventoryReturn(data, { pharmacy_id: "a1", product_id: "p1", quantity_returned: 6 }), /Hanya 5 unit/);
assert.throws(() => validateInventoryReturn(data, { pharmacy_id: "a1", product_id: "p1", quantity_returned: 1.5 }), /bilangan bulat/);

const voided = normalizeData({ ...data, deliveryBatches: [{ ...data.deliveryBatches[0], voided_at: "2026-09-15T00:00:00Z" }] });
assert.deepEqual(stockReportRows(voided), [], "Voided parent and its child lines must have no stock effect");

console.log("inventory return and void behavior tests passed");
