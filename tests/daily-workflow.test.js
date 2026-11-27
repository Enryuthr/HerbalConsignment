import assert from "node:assert/strict";
import { emptyData } from "../src/reports.js";
import { recentPharmacies, rememberPharmacy, stepQuantity, receiptReference, confirmedReceipt, savedReceipt, lastDeliveryTemplate } from "../src/dailyWorkflow.js";

const pharmacies = ["a", "b", "c", "d"].map((id) => ({ id, name: `Apotek ${id}` }));
assert.deepEqual(recentPharmacies('["b","a","b","unknown",null,"c"]', "d", pharmacies), ["d", "b", "a"]);
assert.deepEqual(recentPharmacies("broken", "a", pharmacies), ["a"]);
assert.deepEqual(recentPharmacies('{"a":true}', "", pharmacies), []);
assert.deepEqual(rememberPharmacy(["a", "b", "c"], "b", pharmacies), ["b", "a", "c"]);
assert.deepEqual(recentPharmacies('["a","b"]', "a", [{ id: "other-business" }]), []);
assert.equal(stepQuantity("", 1), "1");
assert.equal(stepQuantity("1", -1), "1");
assert.equal(stepQuantity("8", 1, 1, 8), "8");
assert.equal(stepQuantity("7", 1, 1, 8), "8");
assert.equal(stepQuantity("1.200", -1), "1199");
assert.equal(stepQuantity("1", 1, 1, 0), "1", "No valid positive quantity exists when stock is zero");

const data = emptyData();
data.pharmacies = pharmacies;
data.products = [{ id: "p", name: "Herbal", purchase_price: 90000, selling_price: 999999 }];
data.salesReports = [{ id: "s", code: "S001", date: "2026-11-01", pharmacy_id: "a", business_id: "business", created_at: "2026-11-01T04:00:00Z" }];
data.salesItems = [{ report_id: "s", product_id: "p", quantity_sold: 2, selling_price: 18000, purchase_price: 10000 }];
data.payments = [{ id: "pay", code: "PAY001", date: "2026-11-01", pharmacy_id: "a", business_id: "business", amount_paid: 12500, updated_at: "2026-11-01T05:00:00Z" }];
const reference = receiptReference("sale", { id: "s", code: "S001" }, { requestId: "r", businessId: "business" });
assert.equal(savedReceipt(data, reference).amount, 36000, "Receipts use recorded prices rather than current master prices");
assert.equal(savedReceipt(data, reference).lines[0].quantity, 2);
assert.equal(savedReceipt(data, reference).savedAt, "2026-11-01T04:00:00Z");
assert.equal(savedReceipt(data, receiptReference("payment", { id: "pay" })).amount, 12500);
assert.equal(receiptReference("payment", { id: "pay", queued: true }), null, "Pending entries never become confirmed receipts");
assert.equal(savedReceipt(data, { ...reference, businessId: "another-business" }), null);
assert.equal(savedReceipt(data, { ...reference, id: "not-loaded" }), null, "Missing data must not be presented as a zero receipt");
data.products.push({ id: "p2", name: "Herbal lain", purchase_price: 123000 });
data.deliveryBatches = [{ id: "d", code: "D001", date: "2026-11-03", pharmacy_id: "a", business_id: "business", created_at: "2026-11-03T04:00:00Z" }];
data.deliveryItems = [{ batch_id: "d", product_id: "p", quantity_sent: 2, purchase_price: 10000 }, { batch_id: "d", product_id: "p2", quantity_sent: 3, purchase_price: 15000 }];
const deliveryReference = receiptReference("delivery", { id: "d", code: "D001" }, { requestId: "delivery-request", businessId: "business" });
const deliveryReceipt = savedReceipt(data, deliveryReference);
assert.equal(deliveryReceipt?.units, 5, "Delivery confirmation totals the quantities in the saved items");
assert.equal(deliveryReceipt.pharmacy, "Apotek a");
assert.deepEqual(deliveryReceipt.lines.map((line) => [line.product, line.quantity]), [["Herbal", 2], ["Herbal lain", 3]]);
assert.equal(deliveryReceipt.amount, undefined, "A delivery confirmation must not imply sales revenue or expose purchase values");
assert.equal(receiptReference("delivery", { id: "d", queued: true }), null);
assert.equal(savedReceipt(data, { ...deliveryReference, businessId: "other-business" }), null);
assert.equal(savedReceipt(data, { ...deliveryReference, id: "missing-delivery" }), null);
assert.equal(savedReceipt({ ...data, deliveryItems: [] }, deliveryReference), null, "Missing saved lines must not produce a zero-unit confirmation");
assert.equal(savedReceipt({ ...data, deliveryBatches: [{ ...data.deliveryBatches[0], voided_at: "2026-11-03T06:00:00Z" }] }, deliveryReference), null);
data.salesReports[0].voided_at = "2026-11-02T00:00:00Z";
assert.equal(savedReceipt(data, reference), null);
const queued = { entry: { id: "request", name: "save_money_record", args: { p_kind: "payment", p_document: { business_id: "business" } } }, result: { id: "pay", code: "PAY001" }, savedAt: "2026-11-01T05:00:00Z" };
assert.equal(confirmedReceipt(queued).kind, "payment");
assert.equal(confirmedReceipt(queued).requestId, "request");
const confirmedDelivery = confirmedReceipt({ ...queued, entry: { ...queued.entry, name: "save_delivery" }, result: { id: "d", code: "D001" } });
assert.equal(confirmedDelivery?.kind, "delivery", "An offline delivery gets its confirmation only after the server accepts it");
assert.equal(savedReceipt(data, confirmedDelivery).units, 5);
assert.equal(confirmedReceipt({ ...queued, entry: { ...queued.entry, name: "save_inventory_return" } }), null);
const templateData = { ...data, deliveryBatches: [
  { id: "old", code: "DB001", pharmacy_id: "a", date: "2026-10-01" },
  { id: "latest", code: "DB002", pharmacy_id: "a", date: "2026-11-02" },
  { id: "void", code: "DB003", pharmacy_id: "a", date: "2026-11-03", voided_at: "2026-11-03T02:00:00Z" },
  { id: "other", code: "DB004", pharmacy_id: "b", date: "2026-11-03" },
], deliveryItems: [
  { batch_id: "old", product_id: "p2", quantity_sent: 99 },
  { batch_id: "latest", product_id: "p", quantity_sent: 2, purchase_price: 123, lot_number: "OLD", expires_on: "2026-10-01" },
  { batch_id: "latest", product_id: "p", quantity_sent: 3, purchase_price: 456, lot_number: "OTHER" },
  { batch_id: "latest", product_id: "p2", quantity_sent: 4 },
  { batch_id: "other", product_id: "p", quantity_sent: 7 },
] };
const templateSnapshot = JSON.stringify(templateData);
assert.deepEqual(lastDeliveryTemplate(templateData, "a"), { code: "DB002", date: "2026-11-02", items: [{ product_id: "p", quantity_sent: 5 }, { product_id: "p2", quantity_sent: 4 }] }, "Repeat copies and merges only products and quantities from the latest active delivery at this pharmacy");
assert.equal(JSON.stringify(templateData), templateSnapshot, "Preparing a repeated delivery never changes historical records");
assert.equal(lastDeliveryTemplate(templateData, "unknown"), null);
assert.equal(lastDeliveryTemplate({ ...templateData, deliveryItems: [] }, "a"), null);
assert.equal(lastDeliveryTemplate({ ...templateData, products: [data.products[0]] }, "a"), null, "A missing product must not be silently dropped from the last delivery");
assert.equal(lastDeliveryTemplate({ ...templateData, deliveryItems: [{ batch_id: "latest", product_id: "p", quantity_sent: -1 }] }, "a"), null);
assert.equal(lastDeliveryTemplate({ ...templateData, deliveryItems: [{ batch_id: "latest", product_id: "p", quantity_sent: 1.5 }] }, "a"), null);
console.log("Recent pharmacy isolation, bounded quantities and confirmed historical-price receipts passed");
