import { pharmacyName, productName, saleOmzet } from "./reports.js";

export function recentPharmacies(raw, selectedId, pharmacies) {
  let saved;
  try { saved = JSON.parse(raw || "[]"); } catch { saved = []; }
  return rememberPharmacy(Array.isArray(saved) ? saved : [], selectedId, pharmacies);
}

export function rememberPharmacy(ids, selectedId, pharmacies) {
  const allowed = new Set(pharmacies.map((row) => row.id));
  return [...new Set([selectedId, ...ids].filter((id) => typeof id === "string" && allowed.has(id)))].slice(0, 3);
}

export function stepQuantity(value, change, min = 1, max = Infinity) {
  const amount = Number(String(value ?? "").replace(/\D/g, "") || 0);
  if (Number(max) < Number(min)) return String(value ?? "");
  return String(Math.min(Number(max), Math.max(Number(min), amount + change)));
}

export function lastDeliveryTemplate(data, pharmacyId) {
  if (!data.pharmacies.some((row) => row.id === pharmacyId)) return null;
  const batch = data.deliveryBatches.filter((row) => row.pharmacy_id === pharmacyId && !row.voided_at).sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")) || String(b.created_at || "").localeCompare(String(a.created_at || "")) || String(b.code || "").localeCompare(String(a.code || ""), undefined, { numeric: true }))[0];
  if (!batch) return null;
  const products = new Set(data.products.map((row) => row.id));
  const items = new Map();
  for (const line of data.deliveryItems.filter((row) => row.batch_id === batch.id)) {
    const quantity = Number(line.quantity_sent) + (items.get(line.product_id) || 0);
    if (!products.has(line.product_id) || !Number.isSafeInteger(Number(line.quantity_sent)) || Number(line.quantity_sent) <= 0 || !Number.isSafeInteger(quantity)) return null;
    items.set(line.product_id, quantity);
  }
  if (!items.size) return null;
  return { code: batch.code, date: batch.date, items: [...items].map(([product_id, quantity_sent]) => ({ product_id, quantity_sent })) };
}

export function receiptReference(kind, result, { requestId, businessId, savedAt = new Date().toISOString() } = {}) {
  if (!["sale", "payment", "delivery"].includes(kind) || !result?.id || result.queued) return null;
  return { kind, id: result.id, code: result.code, requestId, businessId, savedAt };
}

export function confirmedReceipt(confirmation) {
  if (!confirmation) return null;
  const { entry, result, savedAt } = confirmation;
  const kind = entry.name === "save_delivery" ? "delivery" : entry.name === "save_sale" ? "sale" : entry.name === "save_money_record" && entry.args.p_kind === "payment" ? "payment" : "";
  return receiptReference(kind, result, { requestId: entry.id, businessId: entry.args.p_document.business_id, savedAt });
}

export function savedReceipt(data, reference) {
  if (!reference) return null;
  const sale = reference.kind === "sale";
  const delivery = reference.kind === "delivery";
  if (!sale && !delivery && reference.kind !== "payment") return null;
  const record = (delivery ? data.deliveryBatches : sale ? data.salesReports : data.payments).find((row) => row.id === reference.id);
  if (!record || record.voided_at || (reference.businessId && record.business_id && reference.businessId !== record.business_id)) return null;
  const lines = delivery ? data.deliveryItems.filter((row) => row.batch_id === record.id).map((row) => ({ product: productName(data, row.product_id), quantity: Number(row.quantity_sent) })) : sale ? data.salesItems.filter((row) => row.report_id === record.id).map((row) => ({ product: productName(data, row.product_id), quantity: Number(row.quantity_sold), amount: saleOmzet(data, row) })) : [];
  if ((sale || delivery) && !lines.length) return null;
  return { ...reference, code: record.code || reference.code, pharmacyId: record.pharmacy_id, pharmacy: pharmacyName(data, record.pharmacy_id), date: record.date, savedAt: record.updated_at || record.created_at || reference.savedAt, notes: record.notes || "", lines, ...(delivery ? { units: lines.reduce((sum, row) => sum + row.quantity, 0) } : { amount: sale ? lines.reduce((sum, row) => sum + row.amount, 0) : Number(record.amount_paid) }) };
}
