import assert from "node:assert/strict";
import { documentPayload, moneyPayload } from "../src/data.js";

assert.deepEqual(documentPayload({
  id: "delivery-1",
  date: "2026-09-15",
  pharmacy_id: "pharmacy-1",
  notes: "Tetap utuh",
  items: [{ product_id: "product-1", quantity_sent: "3" }],
}, "business-1", "quantity_sent"), {
  id: "delivery-1",
  business_id: "business-1",
  date: "2026-09-15",
  pharmacy_id: "pharmacy-1",
  notes: "Tetap utuh",
  items: [{ product_id: "product-1", quantity: 3 }],
});

assert.deepEqual(moneyPayload("supplier_payment", {
  date: "2026-09-15",
  amount: "125000",
  supplier: "Pemasok A",
  reference: "INV-7",
  notes: "Transfer",
}, "business-1"), {
  id: null,
  business_id: "business-1",
  date: "2026-09-15",
  amount: 125000,
  pharmacy_id: null,
  category: "",
  supplier: "Pemasok A",
  reference: "INV-7",
  notes: "Transfer",
});

console.log("database payload tests passed");
