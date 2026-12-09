import { supabase } from "./supabase.js";
import { createOutbox } from "./outbox.js";

const newRequestId = () => globalThis.crypto?.randomUUID?.() || "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
  const value = Math.random() * 16 | 0;
  return (char === "x" ? value : (value & 3) | 8).toString(16);
});

let writeScope = "";
let writeVerified = false;
const send = async (name, args) => {
  const { data, error, status } = await supabase.rpc(name, args);
  if (error) {
    if (status != null && error.status == null) error.status = status;
    throw error;
  }
  return data;
};
export const pendingWrites = createOutbox({
  storage: () => globalThis.localStorage,
  send,
  isOnline: () => globalThis.navigator?.onLine !== false,
  isActive: (scope) => writeVerified && scope === writeScope,
  onChange: (scope) => { if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("herbal-pending-change", { detail: scope })); },
});

export function setWriteContext(userId, businessId, verified = true) {
  writeScope = userId && businessId ? `${userId}:${businessId}` : "";
  writeVerified = Boolean(writeScope && verified);
}

async function rpc(name, args, repair = false) {
  const allowQueue = !args.p_document?.id && (
    ["save_delivery", "save_sale", "save_inventory_return"].includes(name)
    || (name === "save_money_record" && args.p_kind === "payment")
    || (name === "save_business_check" && args.p_kind === "followup")
  );
  return pendingWrites.submit(writeScope, name, args, allowQueue, repair);
}

export function documentPayload(item, businessId, quantityKey) {
  return {
    id: item.id || null,
    business_id: businessId,
    date: item.date,
    pharmacy_id: item.pharmacy_id,
    notes: item.notes || "",
    items: item.items.map((line) => ({ product_id: line.product_id, quantity: Number(line[quantityKey]), ...(quantityKey === "quantity_sent" && ("lot_number" in line || "expires_on" in line) ? { lot_number: line.lot_number || "", expires_on: line.expires_on || "" } : {}) })),
  };
}

export function moneyPayload(kind, item, businessId) {
  return {
    id: item.id || null,
    business_id: businessId,
    date: item.date,
    amount: Number(kind === "payment" ? item.amount_paid : item.amount),
    pharmacy_id: item.pharmacy_id || null,
    category: item.category || "",
    supplier: item.supplier || "",
    reference: item.reference || "",
    notes: item.notes || "",
  };
}

export function saveDelivery(item, businessId, repair = false) {
  return rpc("save_delivery", { p_request_id: item.request_id, p_document: documentPayload(item, businessId, "quantity_sent") }, repair);
}

export function saveSale(item, businessId, repair = false) {
  return rpc("save_sale", { p_request_id: item.request_id, p_document: documentPayload(item, businessId, "quantity_sold") }, repair);
}

export function saveInventoryReturn(item, businessId, repair = false) {
  return rpc("save_inventory_return", {
    p_request_id: item.request_id,
    p_document: {
      business_id: businessId,
      date: item.date,
      pharmacy_id: item.pharmacy_id,
      product_id: item.product_id,
      quantity: Number(item.quantity_returned),
      reason: item.reason,
      notes: item.notes || "",
    },
  }, repair);
}

export function saveMoneyRecord(kind, item, businessId, repair = false) {
  return rpc("save_money_record", {
    p_request_id: item.request_id,
    p_kind: kind,
    p_document: moneyPayload(kind, item, businessId),
  }, repair);
}

export function saveMasterRecord(kind, item, businessId) {
  const common = { id: item.id || null, business_id: businessId, name: item.name, notes: item.notes || "" };
  const document = kind === "product"
    ? { ...common, supplier_name: item.supplier_name || "", purchase_price: Number(item.purchase_price), selling_price: Number(item.selling_price) }
    : { ...common, address: item.address || "", contact_person: item.contact_person || "", phone_number: item.phone_number || "" };
  return rpc("save_master_record", { p_request_id: item.request_id, p_kind: kind, p_document: document });
}

export function voidDocument(kind, item) {
  return rpc("void_document", { p_request_id: newRequestId(), p_kind: kind, p_document_id: item.id });
}

export function deleteMasterRecord(kind, item) {
  return rpc("delete_master_record", { p_request_id: newRequestId(), p_kind: kind, p_document_id: item.id });
}

export function saveBusinessCheck(kind, item, businessId, repair = false) {
  return rpc("save_business_check", { p_request_id: item.request_id, p_kind: kind, p_document: { ...item, business_id: businessId } }, repair);
}
