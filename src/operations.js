import { normalizeData, inventoryMovementRows, sales, stockReportRows, balanceReportRows, saleOmzet, totals, today, remainingStockLots, monthEnd } from "./reports.js";

export { monthEnd };

const stockKey = (row) => `${row.pharmacy_id}:${row.product_id}`;
const byDate = (a, b) => String(a.date).localeCompare(String(b.date)) || String(a.id).localeCompare(String(b.id));

export function stockReconciliation(rawData, asOf = today()) {
  const data = normalizeData(rawData);
  const movements = inventoryMovementRows(data, { endDate: asOf });
  const positions = stockReportRows(data, { endDate: asOf }, false);
  const daily = new Map();
  for (const row of movements) {
    const key = stockKey(row);
    if (!daily.has(key)) daily.set(key, new Map());
    const days = daily.get(key);
    days.set(row.date, (days.get(row.date) || 0) + row.qty_in - row.qty_out);
  }
  const issues = [];
  for (const row of positions) {
    let balance = 0, lowest = 0, firstNegative = "";
    for (const [date, quantity] of [...(daily.get(stockKey(row)) || [])].sort(([a], [b]) => a.localeCompare(b))) {
      balance += quantity;
      lowest = Math.min(lowest, balance);
      if (balance < 0 && !firstNegative) firstNegative = date;
    }
    if (lowest < 0) issues.push({ ...row, type: "negative", date: firstNegative, variance: lowest, message: "Riwayat stok di bawah nol" });
  }
  const latest = new Map();
  for (const count of [...(data.stockCounts || [])].filter((row) => row.date <= asOf).sort((a, b) => a.date.localeCompare(b.date) || String(a.created_at || "").localeCompare(String(b.created_at || "")) || String(a.id).localeCompare(String(b.id)))) latest.set(stockKey(count), count);
  for (const count of latest.values()) if (!positions.some((row) => stockKey(row) === stockKey(count))) positions.push({ pharmacy_id: count.pharmacy_id, product_id: count.product_id, pharmacy: data.pharmacies.find((row) => row.id === count.pharmacy_id)?.name || "Apotek tidak tersedia", product: data.products.find((row) => row.id === count.product_id)?.name || "Produk tidak tersedia", remaining: 0 });
  for (const row of positions) {
    const count = latest.get(stockKey(row));
    if (!count) continue;
    const expected = [...(daily.get(stockKey(row)) || [])].filter(([date]) => date <= count.date).reduce((sum, [, quantity]) => sum + quantity, 0);
    const variance = Number(count.quantity_counted) - expected;
    if (variance !== 0) issues.push({ ...row, type: "physical", date: count.date, expected, counted: Number(count.quantity_counted), variance, message: "Hasil hitung fisik berbeda" });
  }
  return { issues, positions, checked: positions.filter((row) => latest.has(stockKey(row))).length, unchecked: positions.filter((row) => row.remaining > 0 && !latest.has(stockKey(row))).length };
}

export function monthlyReviewChecks(rawData, month) {
  const data = normalizeData(rawData);
  const end = monthEnd(month);
  const saleRows = sales(data).filter((row) => row.date?.startsWith(month));
  const returns = data.inventoryReturns.filter((row) => row.date?.startsWith(month));
  const costsToCheck = [...saleRows, ...returns].filter((row) => row.purchase_price == null || Number(row.purchase_price) <= 0);
  const expenses = data.expenses.filter((row) => row.date?.startsWith(month));
  return { totals: totals(data, { month }), costsToCheck, expenseCount: expenses.length, stock: stockReconciliation(data, end), ongoing: month >= today().slice(0, 7) };
}

export async function reviewSourceHash(rawData, month) {
  const data = normalizeData(rawData);
  const end = monthEnd(month);
  const headerIds = (rows) => new Set(rows.filter((row) => row.date <= end).map((row) => row.id));
  const deliveryIds = headerIds(data.deliveryBatches), saleIds = headerIds(data.salesReports);
  const usedProducts = new Set();
  for (const row of data.deliveryItems || []) if (deliveryIds.has(row.batch_id) && row.product_id) usedProducts.add(row.product_id);
  for (const row of data.salesItems || []) if (saleIds.has(row.report_id) && row.product_id) usedProducts.add(row.product_id);
  for (const row of data.inventoryReturns || []) if (row.date <= end && row.product_id) usedProducts.add(row.product_id);
  for (const row of data.stockCounts || []) if (row.date <= end && row.product_id) usedProducts.add(row.product_id);
  const source = {};
  for (const key of ["products", "deliveryBatches", "deliveryItems", "salesReports", "salesItems", "inventoryReturns", "payments", "supplierPayments", "expenses", "stockCounts"]) {
    source[key] = (data[key] || []).filter((row) => key === "products" ? usedProducts.has(row.id) : (key === "deliveryItems" ? deliveryIds.has(row.batch_id) : key === "salesItems" ? saleIds.has(row.report_id) : row.date <= end))
      .map((row) => Object.fromEntries(Object.entries(row).filter(([field]) => key === "products" ? ["id", "purchase_price", "selling_price"].includes(field) : !["created_at", "updated_at", "notes"].includes(field)).sort(([a], [b]) => a.localeCompare(b))))
      .sort((a, b) => String(a.id).localeCompare(String(b.id)));
  }
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(source)));
  return [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, "0")).join("");
}

export function pharmacyStatement(rawData, pharmacyId, asOf = today()) {
  const data = normalizeData(rawData);
  const grouped = new Map();
  for (const row of sales(data).filter((row) => row.pharmacy_id === pharmacyId && row.date <= asOf)) {
    const report = data.salesReports.find((item) => item.id === row.report_id);
    const prior = grouped.get(row.report_id) || { id: row.report_id, date: row.date, ref: report?.code || "", type: "Penjualan", debit: 0, credit: 0 };
    prior.debit += saleOmzet(data, row);
    grouped.set(row.report_id, prior);
  }
  const entries = [...grouped.values(), ...data.payments.filter((row) => row.pharmacy_id === pharmacyId && row.date <= asOf)
    .map((row) => ({ id: row.id, date: row.date, ref: row.code, type: "Pembayaran", debit: 0, credit: row.amount_paid }))]
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || Number(b.debit > 0) - Number(a.debit > 0) || String(a.id).localeCompare(String(b.id)));
  let balance = 0;
  const rows = entries.map((row) => ({ ...row, balance: balance += row.debit - row.credit }));
  return { pharmacy: data.pharmacies.find((row) => row.id === pharmacyId), rows, balance, outstanding: Math.max(0, balance), credit: Math.max(0, -balance), asOf };
}

function oldestUnpaidSaleDate(data, pharmacyId, asOf) {
  const reports = new Map();
  for (const row of sales(data).filter((item) => item.pharmacy_id === pharmacyId && item.date <= asOf)) {
    const report = data.salesReports.find((item) => item.id === row.report_id);
    const existing = reports.get(row.report_id) || { id: row.report_id, date: row.date, created_at: report?.created_at || "", debit: 0 };
    existing.debit += saleOmzet(data, row);
    reports.set(row.report_id, existing);
  }
  const ordered = [...reports.values()].sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.created_at).localeCompare(String(b.created_at)) || String(a.id).localeCompare(String(b.id)));
  let remainingPaid = data.payments.filter((item) => item.pharmacy_id === pharmacyId && item.date <= asOf).reduce((sum, item) => sum + Number(item.amount_paid || 0), 0);
  for (const entry of ordered) {
    if (remainingPaid >= entry.debit) {
      remainingPaid -= entry.debit;
      continue;
    }
    return entry.date;
  }
  return "";
}

export function collectionRows(rawData, asOf = today()) {
  const data = normalizeData(rawData);
  const asOfMs = Date.parse(`${asOf}T00:00:00Z`);
  return balanceReportRows(data, { endDate: asOf }, false).map((row) => {
    const followup = (data.pharmacyFollowups || []).find((item) => item.pharmacy_id === row.pharmacy_id);
    const outstanding = Math.max(0, row.balance);
    const oldestUnpaidDate = outstanding > 0 ? oldestUnpaidSaleDate(data, row.pharmacy_id, asOf) : "";
    const agingDays = oldestUnpaidDate && Number.isFinite(asOfMs) ? Math.max(0, Math.round((asOfMs - Date.parse(`${oldestUnpaidDate}T00:00:00Z`)) / 86400000)) : null;
    const followupDue = row.balance > 0 && Boolean(followup?.next_followup && followup.next_followup <= asOf);
    const agreedDue = row.balance > 0 && Boolean(followup?.due_date && followup.due_date <= asOf);
    return { ...row, followup, outstanding, credit: Math.max(0, -row.balance), followupDue, agreedDue, oldestUnpaidDate, agingDays };
  }).sort((a, b) => Number(b.agreedDue || b.followupDue) - Number(a.agreedDue || a.followupDue) || b.outstanding - a.outstanding || (b.agingDays ?? -1) - (a.agingDays ?? -1) || a.pharmacy.localeCompare(b.pharmacy));
}

// Aggregate sales do not identify physical lots; these are expected FEFO balances, checked by stock counts.
export function lotStockRows(rawData, asOf = today()) {
  return remainingStockLots(normalizeData(rawData), { endDate: asOf }).map((row) => {
    const days = row.expires_on ? Math.round((Date.parse(`${row.expires_on}T00:00:00Z`) - Date.parse(`${asOf}T00:00:00Z`)) / 86400000) : null;
    return { ...row, days, status: days == null ? "Tanggal belum dicatat" : days < 0 ? "Kedaluwarsa" : days === 0 ? "Kedaluwarsa hari ini" : days <= 30 ? "Dalam 30 hari" : days <= 60 ? "Dalam 60 hari" : days <= 90 ? "Dalam 90 hari" : "Lebih dari 90 hari" };
  }).sort((a, b) => (a.expires_on || "9999-12-31").localeCompare(b.expires_on || "9999-12-31") || byDate(a, b));
}
