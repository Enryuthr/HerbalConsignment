import { supabase } from "./supabase.js";

async function rpc(name, args) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data;
}

export function documentPayload(item, businessId, quantityKey) {
  return {
    id: item.id || null,
    business_id: businessId,
    date: item.date,
    pharmacy_id: item.pharmacy_id,
    notes: item.notes || "",
    items: item.items.map((line) => ({ product_id: line.product_id, quantity: Number(line[quantityKey]) })),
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

export function saveDelivery(item, businessId) {
  return rpc("save_delivery", { p_request_id: item.request_id, p_document: documentPayload(item, businessId, "quantity_sent") });
}

export function saveSale(item, businessId) {
  return rpc("save_sale", { p_request_id: item.request_id, p_document: documentPayload(item, businessId, "quantity_sold") });
}

export function saveInventoryReturn(item, businessId) {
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
  });
}

export function saveMoneyRecord(kind, item, businessId) {
  return rpc("save_money_record", {
    p_request_id: item.request_id,
    p_kind: kind,
    p_document: moneyPayload(kind, item, businessId),
  });
}

export function saveMasterRecord(kind, item, businessId) {
  const common = { id: item.id || null, business_id: businessId, name: item.name, notes: item.notes || "" };
  const document = kind === "product"
    ? { ...common, supplier_name: item.supplier_name || "", purchase_price: Number(item.purchase_price), selling_price: Number(item.selling_price) }
    : { ...common, address: item.address || "", contact_person: item.contact_person || "", phone_number: item.phone_number || "" };
  return rpc("save_master_record", { p_request_id: item.request_id, p_kind: kind, p_document: document });
}

export function voidDocument(kind, item) {
  return rpc("void_document", { p_request_id: crypto.randomUUID(), p_kind: kind, p_document_id: item.id });
}

export function deleteMasterRecord(kind, item) {
  return rpc("delete_master_record", { p_request_id: crypto.randomUUID(), p_kind: kind, p_document_id: item.id });
}
