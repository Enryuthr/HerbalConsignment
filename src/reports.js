export const emptyData = () => ({
  products: [],
  pharmacies: [],
  deliveryBatches: [],
  deliveryItems: [],
  salesReports: [],
  salesItems: [],
  inventoryReturns: [],
  payments: [],
  supplierPayments: [],
  expenses: [],
  businessMembers: [],
  businessInvites: [],
  auditLogs: [],
  stockCounts: [],
  monthlyReviews: [],
  pharmacyFollowups: [],
});

export const DASHBOARD_INSIGHT_LIMIT = 20;

const jakartaDateFormatter = new Intl.DateTimeFormat("en", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" });
const idCollator = new Intl.Collator("id-ID", { numeric: true, sensitivity: "base" });
const REPORT_CTX = Symbol("reportContext");

export function dataFingerprint(data) {
  if (!data || typeof data !== "object") return "";
  try { return JSON.stringify(data); } catch { return ""; }
}

export function today(date = new Date()) {
  const parts = jakartaDateFormatter.formatToParts(date);
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${value.year}-${value.month}-${value.day}`;
}

export function monthEnd(month) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month || "")) throw new Error("Pilih bulan yang valid.");
  const [year, value] = month.split("-").map(Number);
  return new Date(Date.UTC(year, value, 0)).toISOString().slice(0, 10);
}

export function paymentResultingBalance(currentBalance, proposedPayment, originalPayment = 0) {
  return Number(currentBalance || 0) + Number(originalPayment || 0) - Number(proposedPayment || 0);
}

export function makeCode(prefix, rows) {
  const max = Math.max(0, ...rows.map((row) => Number(String(row.code || "").match(new RegExp(`^${prefix}(\\d+)$`))?.[1] || 0)));
  return `${prefix}${String(max + 1).padStart(3, "0")}`;
}

export function normalizeData(data) {
  return {
    products: (data.products || []).map((row) => ({
      ...row,
      purchase_price: Number(row.purchase_price || 0),
      selling_price: Number(row.selling_price || 0),
    })),
    pharmacies: data.pharmacies || [],
    deliveryBatches: (data.deliveryBatches || []).filter((row) => !row.voided_at),
    deliveryItems: (data.deliveryItems || []).map((row) => ({ ...row, quantity_sent: Number(row.quantity_sent || 0), purchase_price: row.purchase_price == null ? row.purchase_price : Number(row.purchase_price || 0) })),
    salesReports: (data.salesReports || []).filter((row) => !row.voided_at),
    salesItems: (data.salesItems || []).map((row) => ({ ...row, quantity_sold: Number(row.quantity_sold || 0), purchase_price: row.purchase_price == null ? row.purchase_price : Number(row.purchase_price || 0), selling_price: row.selling_price == null ? row.selling_price : Number(row.selling_price || 0) })),
    inventoryReturns: (data.inventoryReturns || []).filter((row) => !row.voided_at).map((row) => ({ ...row, quantity_returned: Number(row.quantity_returned || 0), purchase_price: row.purchase_price == null ? row.purchase_price : Number(row.purchase_price || 0) })),
    payments: (data.payments || []).filter((row) => !row.voided_at).map((row) => ({ ...row, amount_paid: Number(row.amount_paid || 0) })),
    supplierPayments: (data.supplierPayments || []).filter((row) => !row.voided_at).map((row) => ({ ...row, amount: Number(row.amount || 0) })),
    expenses: (data.expenses || []).filter((row) => !row.voided_at).map((row) => ({ ...row, amount: Number(row.amount || 0) })),
    businessMembers: data.businessMembers || [],
    businessInvites: data.businessInvites || [],
    auditLogs: data.auditLogs || [],
    stockCounts: data.stockCounts || [],
    monthlyReviews: data.monthlyReviews || [],
    pharmacyFollowups: data.pharmacyFollowups || [],
  };
}

export function productById(data, id) {
  if (data?.[REPORT_CTX]) return data[REPORT_CTX].productMap.get(id);
  return data.products.find((row) => row.id === id);
}

export function pharmacyById(data, id) {
  if (data?.[REPORT_CTX]) return data[REPORT_CTX].pharmacyMap.get(id);
  return data.pharmacies.find((row) => row.id === id);
}

function withReportContext(rawData) {
  if (rawData?.[REPORT_CTX]) return rawData;
  const data = normalizeData(rawData);
  const deliveryRows = deliveries(data);
  const saleRows = sales(data);
  const sortedStockEvents = [
    ...deliveryRows.map((row) => ({ ...row, incoming: true, quantity: row.quantity_sent })),
    ...saleRows.map((row) => ({ ...row, quantity: row.quantity_sold })),
    ...data.inventoryReturns.map((row) => ({ ...row, quantity: row.quantity_returned })),
  ].filter((row) => row.date)
    .sort((a, b) => a.date.localeCompare(b.date) || Number(Boolean(b.incoming)) - Number(Boolean(a.incoming)) || (a.incoming && b.incoming ? (a.expires_on || "9999-12-31").localeCompare(b.expires_on || "9999-12-31") : 0) || String(a.id).localeCompare(String(b.id)));
  Object.defineProperty(data, REPORT_CTX, {
    value: {
      productMap: new Map(data.products.map((row) => [row.id, row])),
      pharmacyMap: new Map(data.pharmacies.map((row) => [row.id, row])),
      deliveryRows,
      saleRows,
      sortedStockEvents,
      lotValuesCache: new Map(),
    },
    enumerable: false,
  });
  return data;
}

export function productName(data, id) {
  const item = productById(data, id);
  return item ? item.name : "Produk dihapus";
}

export function pharmacyName(data, id) {
  const item = pharmacyById(data, id);
  return item ? item.name : "Apotek dihapus";
}

export function dateInRange(date, filters = {}) {
  if (filters.startDate && filters.endDate && filters.startDate > filters.endDate) return false;
  if (filters.month) return date <= `${filters.month}-31`;
  return (!filters.startDate || date >= filters.startDate) && (!filters.endDate || date <= filters.endDate);
}

function dateInSelectedPeriod(date, filters = {}) {
  if (filters.month) return date?.startsWith(filters.month);
  return dateInRange(date, filters);
}

export function deliveries(data) {
  if (data?.[REPORT_CTX]) return data[REPORT_CTX].deliveryRows;
  const batches = new Map((data.deliveryBatches || []).filter((row) => !row.voided_at).map((row) => [row.id, row]));
  return (data.deliveryItems || []).flatMap((item) => {
    const batch = batches.get(item.batch_id);
    return batch ? [{ ...item, quantity_sent: Number(item.quantity_sent || 0), date: batch.date, pharmacy_id: batch.pharmacy_id, notes: batch.notes }] : [];
  });
}

export function sales(data) {
  if (data?.[REPORT_CTX]) return data[REPORT_CTX].saleRows;
  const reports = new Map((data.salesReports || []).filter((row) => !row.voided_at).map((row) => [row.id, row]));
  return (data.salesItems || []).flatMap((item) => {
    const report = reports.get(item.report_id);
    return report ? [{ ...item, quantity_sold: Number(item.quantity_sold || 0), date: report.date, pharmacy_id: report.pharmacy_id, notes: report.notes }] : [];
  });
}

export function saleOmzet(data, sale) {
  return sale.quantity_sold * priceFor(data, sale, "selling_price");
}

export function saleProfit(data, sale) {
  return sale.quantity_sold * (priceFor(data, sale, "selling_price") - priceFor(data, sale, "purchase_price"));
}

export function inventoryReturnLoss(data, item) {
  return ["damaged", "expired"].includes(item.reason) ? item.quantity_returned * priceFor(data, item, "purchase_price") : 0;
}

export function inventoryMovementRows(rawData, filters = {}) {
  const data = withReportContext(rawData);
  const batchCodes = new Map(data.deliveryBatches.map((row) => [row.id, row.code || ""]));
  const reportCodes = new Map(data.salesReports.map((row) => [row.id, row.code || ""]));
  return [
    ...deliveries(data).map((item) => ({
      id: `delivery-${item.id}`,
      date: item.date,
      type: "Delivery",
      ref: batchCodes.get(item.batch_id) || "",
      pharmacy_id: item.pharmacy_id,
      product_id: item.product_id,
      pharmacy: pharmacyName(data, item.pharmacy_id),
      product: productName(data, item.product_id),
      qty_in: item.quantity_sent,
      qty_out: 0,
      unit_cost: priceFor(data, item, "purchase_price"),
      value: item.quantity_sent * priceFor(data, item, "purchase_price"),
      owner_id: item.owner_id,
    })),
    ...sales(data).map((item) => ({
      id: `sale-${item.id}`,
      date: item.date,
      type: "Sale",
      ref: reportCodes.get(item.report_id) || "",
      pharmacy_id: item.pharmacy_id,
      product_id: item.product_id,
      pharmacy: pharmacyName(data, item.pharmacy_id),
      product: productName(data, item.product_id),
      qty_in: 0,
      qty_out: item.quantity_sold,
      unit_cost: priceFor(data, item, "purchase_price"),
      value: item.quantity_sold * priceFor(data, item, "purchase_price"),
      owner_id: item.owner_id,
    })),
    ...data.inventoryReturns.map((item) => ({
      id: `return-${item.id}`,
      date: item.date,
      type: "Return",
      ref: item.code || "",
      pharmacy_id: item.pharmacy_id,
      product_id: item.product_id,
      pharmacy: pharmacyName(data, item.pharmacy_id),
      product: productName(data, item.product_id),
      qty_in: 0,
      qty_out: item.quantity_returned,
      unit_cost: priceFor(data, item, "purchase_price"),
      value: item.quantity_returned * priceFor(data, item, "purchase_price"),
      owner_id: item.owner_id,
    })),
  ]
    .filter((row) => dateInSelectedPeriod(row.date, filters))
    .filter((row) => !filters.pharmacyId || row.pharmacy_id === filters.pharmacyId)
    .filter((row) => !filters.productId || row.product_id === filters.productId)
    .sort((a, b) => byDate(a, b) || String(a.ref || "").localeCompare(String(b.ref || "")) || a.product.localeCompare(b.product));
}

export function financeCashbookRows(rawData, filters = {}) {
  const data = normalizeData(rawData);
  return [
    ...data.payments.map((item) => ({
      id: `payment-${item.id}`,
      date: item.date,
      type: "Payment in",
      ref: item.code || "",
      party: pharmacyName(data, item.pharmacy_id),
      pharmacy_id: item.pharmacy_id,
      cash_in: item.amount_paid,
      cash_out: 0,
      notes: item.notes,
    })),
    ...data.expenses.map((item) => ({
      id: `expense-${item.id}`,
      date: item.date,
      type: "Expense",
      ref: item.code || "",
      party: item.category,
      pharmacy_id: "",
      cash_in: 0,
      cash_out: item.amount,
      notes: item.notes,
    })),
    ...data.supplierPayments.map((item) => ({
      id: `supplier-${item.id}`,
      date: item.date,
      type: "Supplier payment",
      ref: item.reference || item.code || "",
      party: item.supplier,
      pharmacy_id: "",
      cash_in: 0,
      cash_out: item.amount,
      notes: item.notes,
    })),
  ]
    .filter((row) => dateInSelectedPeriod(row.date, filters))
    .filter((row) => !filters.pharmacyId || !row.pharmacy_id || row.pharmacy_id === filters.pharmacyId)
    .sort((a, b) => byDate(a, b) || String(a.ref || "").localeCompare(String(b.ref || "")));
}

export function stockSpendingLimit(rawData, planningMonth, installment = null) {
  const history = new Map();
  for (const row of financeCashbookRows(rawData)) {
    const month = row.date?.slice(0, 7);
    if (!month || month >= planningMonth || row.type === "Supplier payment") continue;
    const activity = history.get(month) || { receipts: 0, expenses: 0 };
    activity.receipts += row.cash_in;
    activity.expenses += row.cash_out;
    history.set(month, activity);
  }

  const firstMonth = [...history.keys()].sort().find((month) => history.get(month).receipts > 0);
  if (!firstMonth) return null;
  const last = new Date(`${planningMonth}-01T00:00:00Z`);
  last.setUTCMonth(last.getUTCMonth() - 1);
  const cursor = new Date(`${firstMonth}-01T00:00:00Z`);
  let totalReceipts = 0;
  let monthCount = 0;
  let highestExpenses = 0;
  while (cursor <= last) {
    const activity = history.get(cursor.toISOString().slice(0, 7));
    totalReceipts += activity?.receipts ?? 0;
    monthCount += 1;
    highestExpenses = Math.max(highestExpenses, activity?.expenses ?? 0);
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  const averageReceipts = totalReceipts / monthCount;
  const installmentDue = installment && (!installment.endMonth || planningMonth <= installment.endMonth) ? installment.amount : 0;
  return {
    firstMonth,
    lastMonth: last.toISOString().slice(0, 7),
    limit: Math.max(0, Math.floor(averageReceipts - highestExpenses - installmentDue)),
  };
}

export function stockReportRows(rawData, filters = {}, filterPharmacy = true) {
  const data = withReportContext(rawData);
  const rows = filters.month ? monthlyStockReportRows(data, filters.month) : allTimeStockReportRows(data, filters);
  return rows
    .filter((row) => !filterPharmacy || !filters.pharmacyId || row.pharmacy_id === filters.pharmacyId)
    .sort((a, b) => a.pharmacy.localeCompare(b.pharmacy) || a.product.localeCompare(b.product));
}

// Sales and returns lack lot IDs. Estimate the remaining lots by expiry, then delivery date.
export function remainingStockLots(rawData, { endDate, before } = {}) {
  const data = rawData?.[REPORT_CTX] ? rawData : normalizeData(rawData);
  const sourceEvents = data?.[REPORT_CTX]?.sortedStockEvents || [
    ...deliveries(data).map((row) => ({ ...row, incoming: true, quantity: row.quantity_sent })),
    ...sales(data).map((row) => ({ ...row, quantity: row.quantity_sold })),
    ...data.inventoryReturns.map((row) => ({ ...row, quantity: row.quantity_returned })),
  ].filter((row) => row.date)
    .sort((a, b) => a.date.localeCompare(b.date) || Number(Boolean(b.incoming)) - Number(Boolean(a.incoming)) || (a.incoming && b.incoming ? (a.expires_on || "9999-12-31").localeCompare(b.expires_on || "9999-12-31") : 0) || String(a.id).localeCompare(String(b.id)));
  const lots = new Map(), deficits = new Map();
  for (const row of sourceEvents) {
    if ((endDate && row.date > endDate) || (before && row.date >= before)) break;
    const key = stockKey(row);
    if (!lots.has(key)) lots.set(key, []);
    const positions = lots.get(key);
    if (row.incoming) {
      const debt = Math.min(row.quantity, deficits.get(key) || 0);
      deficits.set(key, (deficits.get(key) || 0) - debt);
      positions.push({ ...row, remaining: row.quantity - debt });
    } else {
      let quantity = row.quantity;
      positions.sort((a, b) => (a.expires_on || "9999-12-31").localeCompare(b.expires_on || "9999-12-31") || a.date.localeCompare(b.date) || String(a.id).localeCompare(String(b.id)));
      for (const lot of positions) {
        const used = Math.min(lot.remaining, quantity);
        lot.remaining -= used;
        quantity -= used;
        if (!quantity) break;
      }
      if (quantity) deficits.set(key, (deficits.get(key) || 0) + quantity);
    }
  }
  return [...lots.values()].flat().filter((lot) => lot.remaining > 0);
}

const stockKey = (row) => `${row.pharmacy_id}|${row.product_id}`;

function stockAgeSummary(data, asOf, pharmacyId) {
  const minimumMonths = 3;
  const earlierDate = new Date(`${asOf.slice(0, 7)}-01T00:00:00Z`);
  earlierDate.setUTCMonth(earlierDate.getUTCMonth() - minimumMonths);
  const earlierMonth = earlierDate.toISOString().slice(0, 7);
  const earlierEnd = monthEnd(earlierMonth);
  const sameDay = `${earlierMonth}-${asOf.slice(-2)}`;
  // An anniversary falling past the end of the month is reached on its last day.
  const cutoff = asOf === monthEnd(asOf.slice(0, 7)) || sameDay > earlierEnd ? earlierEnd : sameDay;
  const positions = new Map();
  const deliveryMonths = new Set();
  let totalStockUnits = 0;
  let totalStockPurchaseValue = 0;
  let totalStockSellingValue = 0;
  for (const lot of remainingStockLots(data, { endDate: asOf })) {
    if (pharmacyId && lot.pharmacy_id !== pharmacyId) continue;
    const purchasePrice = priceFor(data, lot, "purchase_price");
    const sellingPrice = priceFor(data, lot, "selling_price");
    const lotPurchaseValue = lot.remaining * purchasePrice;
    const lotSellingValue = lot.remaining * sellingPrice;
    totalStockUnits += lot.remaining;
    totalStockPurchaseValue += lotPurchaseValue;
    totalStockSellingValue += lotSellingValue;
    if (lot.date > cutoff) continue;
    const lotUnpricedUnits = purchasePrice > 0 ? 0 : lot.remaining;
    const key = stockKey(lot);
    const position = positions.get(key) || {
      id: key, pharmacy_id: lot.pharmacy_id, product_id: lot.product_id,
      pharmacy: pharmacyName(data, lot.pharmacy_id), product: productName(data, lot.product_id),
      oldestDelivery: lot.date, units: 0, purchaseValue: 0, sellingValue: 0, unpricedUnits: 0, byDeliveryMonth: {},
    };
    const month = lot.date.slice(0, 7);
    const shipment = position.byDeliveryMonth[month] || { oldestDelivery: lot.date, units: 0, purchaseValue: 0, sellingValue: 0, unpricedUnits: 0 };
    shipment.units += lot.remaining;
    shipment.purchaseValue += lotPurchaseValue;
    shipment.sellingValue += lotSellingValue;
    shipment.unpricedUnits += lotUnpricedUnits;
    if (lot.date < shipment.oldestDelivery) shipment.oldestDelivery = lot.date;
    position.byDeliveryMonth[month] = shipment;
    deliveryMonths.add(month);
    position.units += lot.remaining;
    position.purchaseValue += lotPurchaseValue;
    position.sellingValue += lotSellingValue;
    position.unpricedUnits += lotUnpricedUnits;
    if (lot.date < position.oldestDelivery) position.oldestDelivery = lot.date;
    positions.set(key, position);
  }
  const rows = [...positions.values()].sort((a, b) => a.oldestDelivery.localeCompare(b.oldestDelivery) || b.units - a.units || a.pharmacy.localeCompare(b.pharmacy) || a.product.localeCompare(b.product));
  return {
    asOf, cutoff, minimumMonths, rows,
    deliveryMonths: [...deliveryMonths].sort(),
    units: sum(rows, "units"),
    purchaseValue: sum(rows, "purchaseValue"),
    sellingValue: sum(rows, "sellingValue"),
    unpricedUnits: sum(rows, "unpricedUnits"),
    totalStockUnits,
    totalStockPurchaseValue,
    totalStockSellingValue,
  };
}

export function groupAgedStock(rows, groupBy, deliveryMonth, sort = "highest") {
  const groups = new Map();
  for (const row of rows) {
    const shipment = deliveryMonth ? row.byDeliveryMonth[deliveryMonth] : row;
    if (!shipment) continue;
    const id = row[`${groupBy}_id`];
    const group = groups.get(id) || { id, label: row[groupBy], units: 0, purchaseValue: 0, sellingValue: 0, unpricedUnits: 0, rows: [] };
    const purchaseValue = Number(shipment.purchaseValue || 0);
    const sellingValue = Number(shipment.sellingValue || 0);
    const unpricedUnits = Number(shipment.unpricedUnits || 0);
    group.units += shipment.units;
    group.purchaseValue += purchaseValue;
    group.sellingValue += sellingValue;
    group.unpricedUnits += unpricedUnits;
    group.rows.push(deliveryMonth ? { ...row, ...shipment, purchaseValue, sellingValue, unpricedUnits } : { ...row, purchaseValue, sellingValue, unpricedUnits });
    groups.set(id, group);
  }
  const compare = (a, b, key) => {
    if (sort === "value_highest") {
      return (b.purchaseValue - a.purchaseValue) || (b.sellingValue - a.sellingValue) || (b.units - a.units) || idCollator.compare(a[key], b[key]);
    }
    if (sort === "value_lowest") {
      return (a.purchaseValue - b.purchaseValue) || (a.sellingValue - b.sellingValue) || (a.units - b.units) || idCollator.compare(a[key], b[key]);
    }
    const direction = sort === "lowest" ? 1 : -1;
    const countOrder = sort === "name" ? 0 : direction * (a.units - b.units);
    return countOrder || idCollator.compare(a[key], b[key]);
  };
  const detailKey = groupBy === "product" ? "pharmacy" : "product";
  const result = [...groups.values()];
  for (const group of result) group.rows.sort((a, b) => compare(a, b, detailKey));
  return result.sort((a, b) => compare(a, b, "label"));
}

function stockPurchaseValues(data, period) {
  const cache = data?.[REPORT_CTX]?.lotValuesCache;
  const cacheKey = cache ? `${period?.endDate || ""}|${period?.before || ""}` : "";
  if (cache && cache.has(cacheKey)) return cache.get(cacheKey);
  const values = new Map();
  for (const lot of remainingStockLots(data, period)) {
    const key = stockKey(lot);
    values.set(key, (values.get(key) || 0) + lot.remaining * priceFor(data, lot, "purchase_price"));
  }
  if (cache) cache.set(cacheKey, values);
  return values;
}

function allTimeStockReportRows(data, filters) {
  const rows = new Map();
  deliveries(data).filter((item) => dateInRange(item.date, filters)).forEach((item) => {
    const row = getStockRow(data, rows, item.pharmacy_id, item.product_id);
    const modal = item.quantity_sent * priceFor(data, item, "purchase_price");
    row.sent += item.quantity_sent;
    row.modal += modal;
    row.modal_delivered += modal;
  });
  sales(data).filter((item) => dateInRange(item.date, filters)).forEach((item) => {
    const row = getStockRow(data, rows, item.pharmacy_id, item.product_id);
    const modal = item.quantity_sold * priceFor(data, item, "purchase_price");
    row.sold += item.quantity_sold;
    row.omzet += saleOmzet(data, item);
    row.profit += saleProfit(data, item);
    row.modal_sold += modal;
  });
  data.inventoryReturns.filter((item) => dateInRange(item.date, filters)).forEach((item) => {
    const row = getStockRow(data, rows, item.pharmacy_id, item.product_id);
    row.returned += item.quantity_returned;
    row.stock_loss += inventoryReturnLoss(data, item);
  });
  if (!rows.size) return [];
  const closing = stockPurchaseValues(data, { endDate: filters.endDate });
  const opening = filters.startDate ? stockPurchaseValues(data, { before: filters.startDate }) : new Map();
  return [...rows.values()].map((row) => withMoney(data, row, (closing.get(stockKey(row)) || 0) - (opening.get(stockKey(row)) || 0)));
}

export function monthlyStockReportRows(rawData, month) {
  const data = withReportContext(rawData);
  const rows = new Map();
  const start = `${month}-01`;
  const end = `${month}-31`;
  deliveries(data).filter((item) => item.date <= end).forEach((item) => {
    const row = getStockRow(data, rows, item.pharmacy_id, item.product_id);
    if (item.date < start) {
      row.last_stock += item.quantity_sent;
    } else {
      row.sent += item.quantity_sent;
      row.modal_delivered += item.quantity_sent * priceFor(data, item, "purchase_price");
    }
  });
  sales(data).filter((item) => item.date <= end).forEach((item) => {
    const row = getStockRow(data, rows, item.pharmacy_id, item.product_id);
    if (item.date < start) {
      row.last_stock -= item.quantity_sold;
    } else {
      row.sold += item.quantity_sold;
      row.omzet += saleOmzet(data, item);
      row.profit += saleProfit(data, item);
      row.modal_sold += item.quantity_sold * priceFor(data, item, "purchase_price");
    }
  });
  data.inventoryReturns.filter((item) => item.date <= end).forEach((item) => {
    const row = getStockRow(data, rows, item.pharmacy_id, item.product_id);
    if (item.date < start) {
      row.last_stock -= item.quantity_returned;
    } else {
      row.returned += item.quantity_returned;
      row.stock_loss += inventoryReturnLoss(data, item);
    }
  });
  if (!rows.size) return [];
  const opening = stockPurchaseValues(data, { before: start });
  const closing = stockPurchaseValues(data, { endDate: end });
  return [...rows.values()].filter((row) => row.last_stock || row.sent || row.sold || row.returned).map((row) => {
    const key = stockKey(row);
    return withMoney(data, { ...row, modal: (opening.get(key) || 0) + row.modal_delivered }, closing.get(key) || 0);
  });
}

function getStockRow(data, rows, pharmacy_id, product_id) {
  const key = `${pharmacy_id}|${product_id}`;
  if (!rows.has(key)) {
    rows.set(key, {
      pharmacy_id,
      product_id,
      pharmacy: pharmacyName(data, pharmacy_id),
      product: productName(data, product_id),
      last_stock: 0,
      sent: 0,
      sold: 0,
      returned: 0,
      remaining: 0,
      inventory_value: 0,
      omzet: 0,
      modal: 0,
      modal_delivered: 0,
      modal_sold: 0,
      modal_remaining: 0,
      stock_loss: 0,
      profit: 0,
    });
  }
  return rows.get(key);
}

function withMoney(data, row, purchaseValue) {
  const remaining = row.last_stock + row.sent - row.sold - row.returned;
  return {
    ...row,
    remaining,
    inventory_value: remaining * priceFor(data, row, "selling_price"),
    modal_remaining: purchaseValue,
  };
}

export function pharmacyStock(rawData, pharmacyId, endDate) {
  const units = new Map();
  if (!pharmacyId) return units;
  const data = normalizeData(rawData);
  function add(rows, quantity, sign) {
    for (const row of rows) {
      if (row.pharmacy_id === pharmacyId && (!endDate || row.date <= endDate)) {
        units.set(row.product_id, (units.get(row.product_id) || 0) + sign * row[quantity]);
      }
    }
  }
  add(deliveries(data), "quantity_sent", 1);
  add(sales(data), "quantity_sold", -1);
  add(data.inventoryReturns, "quantity_returned", -1);
  return units;
}

export function availableStock(data, pharmacy_id, product_id, endDate) {
  return pharmacyStock(data, pharmacy_id, endDate).get(product_id) || 0;
}

export function validateInventoryReturn(rawData, item) {
  const quantity = Number(item.quantity_returned);
  if (!Number.isInteger(quantity) || quantity <= 0) throw new Error("Jumlah retur harus berupa bilangan bulat lebih dari nol.");
  const data = normalizeData(rawData);
  const daily = new Map();
  const add = (rows, qtyKey, sign) => {
    for (const row of rows) {
      if (row.pharmacy_id === item.pharmacy_id && row.product_id === item.product_id && row.date) {
        daily.set(row.date, (daily.get(row.date) || 0) + sign * Number(row[qtyKey] || 0));
      }
    }
  };
  add(deliveries(data), "quantity_sent", 1);
  add(sales(data), "quantity_sold", -1);
  add(data.inventoryReturns, "quantity_returned", -1);
  const dates = [...new Set([...daily.keys(), ...(item.date ? [item.date] : [])])].sort();
  let running = 0;
  let minFuture = Infinity;
  for (const date of dates) {
    running += daily.get(date) || 0;
    if (!item.date || date >= item.date) minFuture = Math.min(minFuture, running);
  }
  const available = Math.max(0, Number.isFinite(minFuture) ? minFuture : running);
  if (quantity > available) throw new Error(`Hanya ${available} unit yang tersedia untuk diretur.`);
  return quantity;
}

function priceFor(data, row, key) {
  return row[key] == null ? productById(data, row.product_id)?.[key] || 0 : Number(row[key] || 0);
}

function byDate(a, b) {
  return String(b.date || "").localeCompare(String(a.date || ""));
}

function balanceReportRowsFromStock(data, stockRows, filters = {}, filterPharmacy = true) {
  const rows = new Map();
  data.pharmacies.forEach((item) => rows.set(item.id, balanceRow(data, item.id)));
  stockRows.forEach((item) => {
    const row = getBalanceRow(data, rows, item.pharmacy_id);
    row.inventory_value += item.inventory_value;
    row.modal += item.modal;
    row.modal_delivered += item.modal_delivered;
    row.modal_sold += item.modal_sold;
    row.modal_remaining += item.modal_remaining;
  });
  sales(data).filter((item) => dateInRange(item.date, filters)).forEach((item) => {
    getBalanceRow(data, rows, item.pharmacy_id).omzet += saleOmzet(data, item);
  });
  const paidToDate = new Map();
  (data.payments || []).filter((item) => dateInRange(item.date, filters)).forEach((item) => {
    getBalanceRow(data, rows, item.pharmacy_id);
    paidToDate.set(item.pharmacy_id, (paidToDate.get(item.pharmacy_id) || 0) + Number(item.amount_paid || 0));
  });
  (data.payments || []).filter((item) => dateInSelectedPeriod(item.date, filters)).forEach((item) => {
    getBalanceRow(data, rows, item.pharmacy_id).paid += Number(item.amount_paid || 0);
  });
  return [...rows.values()]
    .map((row) => ({ ...row, balance: row.omzet - (paidToDate.get(row.pharmacy_id) || 0) }))
    .filter((row) => !filterPharmacy || !filters.pharmacyId || row.pharmacy_id === filters.pharmacyId)
    .filter((row) => row.inventory_value || row.omzet || row.modal || row.modal_delivered || row.modal_sold || row.modal_remaining || row.paid || row.balance || Boolean(pharmacyById(data, row.pharmacy_id)))
    .sort((a, b) => a.pharmacy.localeCompare(b.pharmacy));
}

export function balanceReportRows(rawData, filters = {}, filterPharmacy = true) {
  const data = withReportContext(rawData);
  return balanceReportRowsFromStock(data, stockReportRows(data, filters, filterPharmacy), filters, filterPharmacy);
}

function balanceRow(data, pharmacy_id) {
  return { pharmacy_id, pharmacy: pharmacyName(data, pharmacy_id), inventory_value: 0, omzet: 0, modal: 0, modal_delivered: 0, modal_sold: 0, modal_remaining: 0, paid: 0 };
}

function getBalanceRow(data, rows, pharmacy_id) {
  if (!rows.has(pharmacy_id)) rows.set(pharmacy_id, balanceRow(data, pharmacy_id));
  return rows.get(pharmacy_id);
}

export function totalExpenses(data, filters = {}) {
  const source = data?.[REPORT_CTX] ? data : normalizeData(data);
  return source.expenses.filter((item) => dateInSelectedPeriod(item.date, filters)).reduce((total, item) => total + item.amount, 0);
}

export function totalSupplierPayments(data, filters = {}) {
  const source = data?.[REPORT_CTX] ? data : normalizeData(data);
  return source.supplierPayments.filter((item) => dateInSelectedPeriod(item.date, filters)).reduce((total, item) => total + item.amount, 0);
}

function totalsFromRows(data, stockRows, balanceRows, filters = {}) {
  const sharedExpenses = totalExpenses(data, filters);
  const expenses = filters.pharmacyId ? 0 : sharedExpenses;
  const supplierPayments = totalSupplierPayments(data, filters);
  const stockLoss = sum(stockRows, "stock_loss");
  return {
    sent: sum(stockRows, "sent"),
    sold: sum(stockRows, "sold"),
    returned: sum(stockRows, "returned"),
    remaining: sum(stockRows, "remaining"),
    inventory_value: sum(stockRows, "inventory_value"),
    omzet: sum(stockRows, "omzet"),
    modal: sum(stockRows, "modal"),
    modal_delivered: sum(stockRows, "modal_delivered"),
    modal_sold: sum(stockRows, "modal_sold"),
    modal_remaining: sum(stockRows, "modal_remaining"),
    stock_loss: stockLoss,
    gross_profit: sum(stockRows, "profit"),
    paid: sum(balanceRows, "paid"),
    expenses,
    unallocated_expenses: sharedExpenses,
    supplier_payments: supplierPayments,
    profit: sum(stockRows, "profit") - expenses - stockLoss,
    unpaid: sum(balanceRows, "balance"),
    outstanding: balanceRows.reduce((total, row) => total + Math.max(0, row.balance), 0),
    credits: balanceRows.reduce((total, row) => total + Math.max(0, -row.balance), 0),
    cash_earned: sum(balanceRows, "paid") - sum(stockRows, "modal_sold") - expenses,
  };
}

export function totals(rawData, filters = {}) {
  const data = withReportContext(rawData);
  const stockRows = stockReportRows(data, filters, true);
  const balanceRows = balanceReportRowsFromStock(data, stockRows, filters, true);
  return totalsFromRows(data, stockRows, balanceRows, filters);
}

function dashboardMonthlyAverage(data, pharmacyId, currentMonth) {
  const end = new Date(`${currentMonth}-01T00:00:00Z`);
  end.setUTCDate(0);
  const endDate = end.toISOString().slice(0, 10);
  const lastMonth = endDate.slice(0, 7);
  const activity = [...deliveries(data), ...sales(data), ...data.inventoryReturns, ...data.payments,
    ...(!pharmacyId ? [...data.expenses, ...data.supplierPayments] : [])];
  const firstMonth = activity.map((row) => (!pharmacyId || row.pharmacy_id === pharmacyId) ? row.date : null)
    .filter((date) => date && date <= endDate).sort()[0]?.slice(0, 7);
  if (!firstMonth) return null;
  const [year, month] = firstMonth.split("-").map(Number);
  const count = (end.getUTCFullYear() - year) * 12 + end.getUTCMonth() + 2 - month;
  const period = totals(data, { startDate: `${firstMonth}-01`, endDate, pharmacyId });
  return {
    firstMonth, lastMonth, count,
    omzet: period.omzet / count, sold: period.sold / count,
    profit: period.profit / count, paid: period.paid / count,
    modal_delivered: period.modal_delivered / count,
    expenses: pharmacyId ? null : period.expenses / count,
  };
}

export function dashboardOverview(rawData, filters = {}, currentDate = today()) {
  const data = withReportContext(rawData);
  const currentMonth = currentDate.slice(0, 7);
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(filters.month || "") ? filters.month : currentMonth;
  const pharmacyId = filters.pharmacyId || "";
  const selected = { month, pharmacyId };
  let stockRows = [];
  let balances = [];
  const months = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(`${month}-01T00:00:00Z`);
    date.setUTCMonth(date.getUTCMonth() - 5 + index);
    const key = date.toISOString().slice(0, 7);
    const monthFilter = { month: key, pharmacyId };
    const monthStock = stockReportRows(data, monthFilter, true);
    const monthBalances = balanceReportRowsFromStock(data, monthStock, monthFilter, true);
    if (index === 5) {
      stockRows = monthStock;
      balances = monthBalances;
    }
    const t = totalsFromRows(data, monthStock, monthBalances, monthFilter);
    return {
      ...t, month: key,
      expenses: pharmacyId ? null : t.expenses,
      supplier_payments: pharmacyId ? null : t.supplier_payments,
      cash_out: pharmacyId ? null : t.supplier_payments + t.expenses,
      net_cash: pharmacyId ? null : t.paid - t.supplier_payments - t.expenses,
      margin: t.omzet > 0 ? t.profit / t.omzet : null,
    };
  });
  const outstandingPharmacies = dashboardRanking(balances.filter((row) => row.balance > 0), "pharmacy_id", (id) => pharmacyName(data, id), (row) => row.balance, Infinity);
  const deliveryCount = data.deliveryBatches.filter((row) => dateInSelectedPeriod(row.date, selected) && (!pharmacyId || row.pharmacy_id === pharmacyId)).length;
  const summary = { ...months.at(-1), deliveryCount };
  return {
    month, pharmacyId, months, summary, outstandingPharmacies,
    monthlyAverage: dashboardMonthlyAverage(data, pharmacyId, currentMonth),
    agedStock: stockAgeSummary(data, month < currentMonth ? monthEnd(month) : currentDate, pharmacyId),
    rankings: {
      products: dashboardRanking(stockRows, "product_id", (id) => productName(data, id), (row) => row.sold),
      productProfit: dashboardRanking(stockRows, "product_id", (id) => productName(data, id), (row) => row.profit - row.stock_loss),
      pharmacies: dashboardRanking(stockRows, "pharmacy_id", (id) => pharmacyName(data, id), (row) => row.omzet),
      outstanding: outstandingPharmacies.slice(0, DASHBOARD_INSIGHT_LIMIT),
      expenses: pharmacyId ? null : dashboardRanking(data.expenses.filter((row) => dateInSelectedPeriod(row.date, selected)), "category", (id) => id || "Lainnya", (row) => row.amount),
    },
    lowStock: stockRows.filter((row) => row.remaining > 0 && row.remaining <= 5).sort((a, b) => a.remaining - b.remaining || a.pharmacy.localeCompare(b.pharmacy) || a.product.localeCompare(b.product)),
    unsoldStock: stockRows.filter((row) => row.remaining > 0 && row.sold === 0).sort((a, b) => b.remaining - a.remaining || a.pharmacy.localeCompare(b.pharmacy) || a.product.localeCompare(b.product)),
  };
}

function dashboardRanking(rows, key, label, value, limit = DASHBOARD_INSIGHT_LIMIT) {
  const grouped = new Map();
  rows.forEach((row) => grouped.set(row[key], (grouped.get(row[key]) || 0) + value(row)));
  return [...grouped].filter(([, amount]) => amount !== 0)
    .map(([id, amount]) => ({ id, label: label(id), value: amount }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label) || String(a.id).localeCompare(String(b.id)))
    .slice(0, limit);
}

export function dashboardInsight(rawData, filters = {}, type = "topProducts") {
  const data = withReportContext(rawData);
  const stockRows = stockReportRows(data, filters, true);
  const allSaleRows = sales(data);
  const selectedSaleRows = allSaleRows.filter((item) => dateInSelectedPeriod(item.date, filters)).filter((item) => !filters.pharmacyId || item.pharmacy_id === filters.pharmacyId);
  const insights = {
    topProducts: () => countBy(selectedSaleRows, "product_id", (id) => productName(data, id), "quantity_sold"),
    topNetMargin: () => {
      const totals = new Map();
      stockRows.forEach((row) => {
        const value = row.profit - row.stock_loss;
        if (value) totals.set(row.product_id, (totals.get(row.product_id) || 0) + value);
      });
      return [...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, DASHBOARD_INSIGHT_LIMIT).map(([id, value]) => ({ label: productName(data, id), value }));
    },
    lowStock: () => stockRows.filter((row) => row.remaining > 0 && row.remaining <= 5).sort((a, b) => a.remaining - b.remaining).slice(0, DASHBOARD_INSIGHT_LIMIT).map((row) => ({ label: `${row.product} (${row.pharmacy})`, value: row.remaining })),
    topUnpaid: () => balanceReportRows(data, filters, true).filter((row) => row.balance > 0).sort((a, b) => b.balance - a.balance).slice(0, DASHBOARD_INSIGHT_LIMIT).map((row) => ({ label: row.pharmacy, value: row.balance })),
    monthlyOmzet: () => monthlyOmzetTrend(data, filters),
    monthlyProfit: () => monthlyProfitTrend(data, filters),
    expenseBreakdown: () => expenseBreakdown(data, filters),
    bestPharmacy: () => sumBy(selectedSaleRows, "pharmacy_id", (id) => pharmacyName(data, id), (row) => saleOmzet(data, row)),
    slowMoving: () => stockRows.filter((row) => row.remaining > 0 && row.sold === 0).sort((a, b) => b.remaining - a.remaining).slice(0, DASHBOARD_INSIGHT_LIMIT).map((row) => ({ label: `${row.product} (${row.pharmacy})`, value: row.remaining })),
  };
  return (insights[type] || insights.topProducts)();
}

function countBy(rows, key, label, valueKey) {
  return sumBy(rows, key, label, (row) => Number(row[valueKey] || 0));
}

function sumBy(rows, key, label, value) {
  const totals = new Map();
  rows.forEach((row) => totals.set(row[key], (totals.get(row[key]) || 0) + value(row)));
  return [...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, DASHBOARD_INSIGHT_LIMIT).map(([id, total]) => ({ label: label(id), value: total }));
}

function monthlyOmzetTrend(data, filters = {}) {
  const rows = new Map();
  sales(data)
    .filter((sale) => !filters.pharmacyId || sale.pharmacy_id === filters.pharmacyId)
    .forEach((sale) => rows.set(sale.date.slice(0, 7), (rows.get(sale.date.slice(0, 7)) || 0) + saleOmzet(data, sale)));
  return [...rows.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-6).map(([label, value]) => ({ label, value }));
}

function monthlyProfitTrend(rawData, filters) {
  const data = normalizeData(rawData);
  const activity = [...sales(data), ...data.inventoryReturns, ...(filters.pharmacyId ? [] : data.expenses)]
    .filter((item) => !filters.pharmacyId || item.pharmacy_id === filters.pharmacyId);
  const months = [...new Set(activity.map((item) => item.date.slice(0, 7)))].sort().slice(-6);
  return months.map((label) => {
    const t = totals(data, { month: label, pharmacyId: filters.pharmacyId });
    return { label, value: t.profit, omzet: t.omzet, modal_sold: t.modal_sold, stock_loss: t.stock_loss, expenses: t.expenses };
  });
}

function expenseBreakdown(data, filters) {
  const rows = new Map();
  normalizeData(data).expenses.filter((item) => dateInSelectedPeriod(item.date, filters)).forEach((item) => rows.set(item.category, (rows.get(item.category) || 0) + item.amount));
  return [...rows.entries()].sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value }));
}

export function sum(rows, key) {
  return rows.reduce((total, row) => total + Number(row[key] || 0), 0);
}
