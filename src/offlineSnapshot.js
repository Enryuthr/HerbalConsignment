const MAX_AGE = 7 * 86400000;

async function snapshotRequest(mode, action, database = globalThis.indexedDB) {
  if (!database) throw new Error("Penyimpanan offline tidak tersedia.");
  const db = await new Promise((resolve, reject) => {
    const request = database.open("herbal_offline", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("snapshots");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Penyimpanan offline sedang digunakan tab lain."));
  });
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction("snapshots", mode);
      const request = action(transaction.objectStore("snapshots"));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error || request.error);
      transaction.onabort = () => reject(transaction.error || new Error("Penyimpanan offline dibatalkan."));
    });
  } finally { db.close(); }
}

export function usableSnapshot(value, userId, now = Date.now()) {
  return Boolean(value?.version === 1 && value.userId === userId && typeof value.business?.id === "string" && value.business.id && ["owner", "salesperson"].includes(value.role) && Number.isFinite(value.savedAt) && now - value.savedAt <= MAX_AGE && value.savedAt <= now + 300000 && !Array.isArray(value.data) && Array.isArray(value.data?.products) && Array.isArray(value.data?.pharmacies) && Object.values(value.data).every((rows) => Array.isArray(rows) && rows.every((row) => row && typeof row === "object" && !Array.isArray(row) && (!row.business_id || row.business_id === value.business.id))));
}

function stripOwnerPricing(rows, stripSupplier = false) {
  return (rows || []).map((row) => {
    if (!row || typeof row !== "object") return row;
    const { purchase_price, supplier_name, ...rest } = row;
    return stripSupplier ? rest : ("supplier_name" in row ? { ...rest, supplier_name } : rest);
  });
}

export function offlineDataForRole(data, role, userId) {
  const filtered = { ...data, auditLogs: [], businessInvites: [] };
  if (role === "owner") return filtered;
  return {
    ...filtered,
    products: stripOwnerPricing(data.products, true),
    deliveryItems: stripOwnerPricing(data.deliveryItems),
    salesItems: stripOwnerPricing(data.salesItems),
    inventoryReturns: stripOwnerPricing(data.inventoryReturns),
    expenses: [],
    supplierPayments: [],
    monthlyReviews: [],
    stockCounts: [],
    businessMembers: (data.businessMembers || []).filter((member) => member.user_id === userId),
  };
}

export async function saveOfflineSnapshot(userId, context, data, savedAt = Date.now()) {
  try {
    const snapshot = { version: 1, userId, business: context.business, role: context.role, data: offlineDataForRole(data, context.role, userId), savedAt };
    if (!usableSnapshot(snapshot, userId)) return false;
    await snapshotRequest("readwrite", (store) => store.put(snapshot, userId));
    return true;
  } catch { return false; }
}

export async function loadOfflineSnapshot(userId, context = null) {
  try {
    const value = await snapshotRequest("readonly", (store) => store.get(userId));
    if (!usableSnapshot(value, userId) || (context && (context.accessDenied || context.business?.id !== value.business.id || !["owner", "salesperson"].includes(context.role)))) return null;
    const role = value.role === "salesperson" || context?.role === "salesperson" ? "salesperson" : "owner";
    const snapshot = { ...value, role, data: offlineDataForRole(value.data, role, userId) };
    // A staff snapshot stays staff until a complete owner dataset is fetched.
    if (role !== value.role && !await saveOfflineSnapshot(userId, snapshot, snapshot.data, snapshot.savedAt)) await clearOfflineSnapshot(userId);
    return snapshot;
  }
  catch { return null; }
}

export async function clearOfflineSnapshot(userId) {
  try { await snapshotRequest("readwrite", (store) => store.delete(userId)); } catch { /* Logout must still work when browser storage is blocked. */ }
}
