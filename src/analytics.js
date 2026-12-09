import {
  normalizeData,
  deliveries,
  sales,
  stockReportRows,
  balanceReportRows,
  pharmacyStock,
  pharmacyName,
  productName,
  saleOmzet,
  totals,
  today,
  monthEnd,
  remainingStockLots,
} from "./reports.js";
import { collectionRows, lotStockRows } from "./operations.js";
import { dashboardMonthLabel, displayName, shiftMonth } from "./locale.js";

export const RESTOCK_TARGET_OPTIONS = [30, 45, 60];

const money = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
const numbers = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });
const oneDecimal = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 });

function parseIsoMs(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(String(isoDate))) return NaN;
  return Date.parse(`${isoDate}T00:00:00Z`);
}

function addDays(isoDate, deltaDays) {
  const ms = parseIsoMs(isoDate);
  if (!Number.isFinite(ms)) return isoDate;
  return new Date(ms + deltaDays * 86400000).toISOString().slice(0, 10);
}

function daysBetween(startIso, endIso) {
  const start = parseIsoMs(startIso);
  const end = parseIsoMs(endIso);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return 0;
  return Math.round((end - start) / 86400000);
}

function clampedSameDay(targetMonth, dayNum) {
  const end = monthEnd(targetMonth);
  const maxDay = Number(end.slice(-2));
  const clamped = Math.max(1, Math.min(Number(dayNum) || 1, maxDay));
  return `${targetMonth}-${String(clamped).padStart(2, "0")}`;
}

function threeMonthCutoff(asOf) {
  const earlierDate = new Date(`${asOf.slice(0, 7)}-01T00:00:00Z`);
  earlierDate.setUTCMonth(earlierDate.getUTCMonth() - 3);
  const earlierMonth = earlierDate.toISOString().slice(0, 7);
  const earlierEnd = monthEnd(earlierMonth);
  const sameDay = `${earlierMonth}-${asOf.slice(-2)}`;
  return asOf === monthEnd(asOf.slice(0, 7)) || sameDay > earlierEnd ? earlierEnd : sameDay;
}

function velocityStats(remainingRaw, soldInWindow, earliestDate, asOf, lookbackDays, targetDays) {
  const remaining = Math.max(0, Number(remainingRaw || 0));
  const sold = Math.max(0, Number(soldInWindow || 0));
  const daysActive = earliestDate ? Math.max(1, daysBetween(earliestDate, asOf) + 1) : lookbackDays;
  const effectiveDays = Math.min(lookbackDays, Math.max(30, daysActive));
  const dailyRate = sold / effectiveDays;
  const monthlyRate = dailyRate * 30;
  const daysLeft = dailyRate > 0 ? Math.round(remaining / dailyRate) : null;
  const targetQty = sold > 0 ? Math.ceil((sold * targetDays) / effectiveDays) : 0;
  const suggestedQty = sold > 0 ? Math.max(0, targetQty - remaining) : 0;
  const urgency = dailyRate <= 0
    ? "idle"
    : remaining === 0
      ? "out"
      : daysLeft <= 14
        ? "soon"
        : suggestedQty > 0
          ? "restock"
          : "ok";
  return {
    remaining,
    soldInWindow: sold,
    effectiveDays,
    dailyRate,
    monthlyRate,
    daysLeft,
    targetQty,
    suggestedQty,
    urgency,
  };
}

export function formatDaysLeft(daysLeft, remaining = 0) {
  if (daysLeft == null) return remaining > 0 ? "Belum terjual 90 hr" : "—";
  if (remaining <= 0) return "Habis";
  if (daysLeft <= 0) return "<1 hr";
  if (daysLeft > 90) return ">90 hr";
  return `~${numbers.format(daysLeft)} hr`;
}

export function formatMonthlyRate(monthlyRate) {
  if (!monthlyRate || monthlyRate <= 0) return "0/bln";
  return `${oneDecimal.format(monthlyRate)}/bln`;
}

export function pharmacyVelocityAndRestock(rawData, pharmacyId, { asOf = today(), lookbackDays = 90, targetDays = 30 } = {}) {
  const safeTarget = RESTOCK_TARGET_OPTIONS.includes(Number(targetDays)) ? Number(targetDays) : 30;
  if (!pharmacyId) {
    return { pharmacyId: "", asOf, lookbackDays, targetDays: safeTarget, hasSalesHistory: false, rows: [], suggestedItems: [] };
  }
  const data = normalizeData(rawData);
  const windowStart = addDays(asOf, -(lookbackDays - 1));
  const stockMap = pharmacyStock(data, pharmacyId, asOf);
  const activeProducts = new Map(data.products.map((row) => [row.id, row]));
  const earliestByProduct = new Map();
  const soldByProduct = new Map();
  const touchedProducts = new Set();

  for (const [productId, qty] of stockMap.entries()) {
    if (qty > 0) touchedProducts.add(productId);
  }
  for (const row of deliveries(data)) {
    if (row.pharmacy_id !== pharmacyId || !row.date || row.date > asOf) continue;
    touchedProducts.add(row.product_id);
    const prev = earliestByProduct.get(row.product_id);
    if (!prev || row.date < prev) earliestByProduct.set(row.product_id, row.date);
  }
  for (const row of sales(data)) {
    if (row.pharmacy_id !== pharmacyId || !row.date || row.date > asOf) continue;
    touchedProducts.add(row.product_id);
    const prev = earliestByProduct.get(row.product_id);
    if (!prev || row.date < prev) earliestByProduct.set(row.product_id, row.date);
    if (row.date >= windowStart) {
      soldByProduct.set(row.product_id, (soldByProduct.get(row.product_id) || 0) + Number(row.quantity_sold || 0));
    }
  }

  const rows = [...touchedProducts]
    .map((productId) => {
      const productObj = activeProducts.get(productId);
      const stats = velocityStats(
        stockMap.get(productId) || 0,
        soldByProduct.get(productId) || 0,
        earliestByProduct.get(productId) || "",
        asOf,
        lookbackDays,
        safeTarget,
      );
      return {
        pharmacy_id: pharmacyId,
        product_id: productId,
        product: productObj?.name || productName(data, productId),
        activeProduct: Boolean(productObj),
        ...stats,
      };
    })
    .filter((row) => row.remaining > 0 || row.soldInWindow > 0)
    .sort((a, b) => (a.daysLeft ?? Infinity) - (b.daysLeft ?? Infinity) || b.monthlyRate - a.monthlyRate || a.product.localeCompare(b.product));

  const suggestedItems = rows
    .filter((row) => row.activeProduct && row.suggestedQty > 0)
    .map((row) => ({
      product_id: row.product_id,
      quantity_sent: row.suggestedQty,
      product: row.product,
      remaining: row.remaining,
      monthlyRate: row.monthlyRate,
      daysLeft: row.daysLeft,
      targetQty: row.targetQty,
    }));

  return {
    pharmacyId,
    asOf,
    lookbackDays,
    targetDays: safeTarget,
    hasSalesHistory: rows.some((row) => row.soldInWindow > 0),
    rows,
    suggestedItems,
  };
}

export function inventoryVelocityRows(rawData, { asOf = today(), lookbackDays = 90, targetDays = 30, includeNegative = false } = {}) {
  const safeTarget = RESTOCK_TARGET_OPTIONS.includes(Number(targetDays)) ? Number(targetDays) : 30;
  const data = normalizeData(rawData);
  const windowStart = addDays(asOf, -(lookbackDays - 1));
  const baseRows = stockReportRows(data, { endDate: asOf }, false).filter((row) => includeNegative || row.remaining >= 0);

  const earliestByPair = new Map();
  const soldByPair = new Map();
  const pairKey = (pharmacyId, productId) => `${pharmacyId}|${productId}`;

  for (const row of deliveries(data)) {
    if (!row.date || row.date > asOf) continue;
    const key = pairKey(row.pharmacy_id, row.product_id);
    const prev = earliestByPair.get(key);
    if (!prev || row.date < prev) earliestByPair.set(key, row.date);
  }
  for (const row of sales(data)) {
    if (!row.date || row.date > asOf) continue;
    const key = pairKey(row.pharmacy_id, row.product_id);
    const prev = earliestByPair.get(key);
    if (!prev || row.date < prev) earliestByPair.set(key, row.date);
    if (row.date >= windowStart) {
      soldByPair.set(key, (soldByPair.get(key) || 0) + Number(row.quantity_sold || 0));
    }
  }

  return baseRows.map((row) => {
    const key = pairKey(row.pharmacy_id, row.product_id);
    const stats = velocityStats(
      row.remaining,
      soldByPair.get(key) || 0,
      earliestByPair.get(key) || "",
      asOf,
      lookbackDays,
      safeTarget,
    );
    return { ...row, ...stats };
  });
}

export function supplierReorderSummary(rawData, { asOf = today(), lookbackDays = 90, targetDays = 30 } = {}) {
  const safeTarget = RESTOCK_TARGET_OPTIONS.includes(Number(targetDays)) ? Number(targetDays) : 30;
  const data = normalizeData(rawData);
  const productMap = new Map(data.products.map((row) => [row.id, row]));
  const activePharmacies = new Set(data.pharmacies.map((row) => row.id));
  const rows = inventoryVelocityRows(data, { asOf, lookbackDays, targetDays: safeTarget, includeNegative: true });

  const byProduct = new Map();
  for (const row of rows) {
    if (row.suggestedQty <= 0 || !activePharmacies.has(row.pharmacy_id)) continue;
    const product = productMap.get(row.product_id);
    if (!product) continue;
    const existing = byProduct.get(row.product_id) || {
      product_id: row.product_id,
      product: product.name,
      supplier: String(product.supplier_name || "").trim() || "Pemasok belum diisi",
      purchase_price: Number(product.purchase_price || 0),
      totalSuggestedQty: 0,
      totalRemaining: 0,
      estimatedCost: 0,
      pharmacies: [],
    };
    existing.totalSuggestedQty += row.suggestedQty;
    existing.totalRemaining += row.remaining;
    existing.estimatedCost += row.suggestedQty * existing.purchase_price;
    existing.pharmacies.push({
      pharmacy_id: row.pharmacy_id,
      pharmacy: row.pharmacy,
      remaining: row.remaining,
      suggestedQty: row.suggestedQty,
      daysLeft: row.daysLeft,
      monthlyRate: row.monthlyRate,
    });
    byProduct.set(row.product_id, existing);
  }

  const bySupplier = new Map();
  let totalUnits = 0;
  let totalEstimatedCost = 0;
  for (const item of byProduct.values()) {
    item.pharmacies.sort((a, b) => (a.daysLeft ?? Infinity) - (b.daysLeft ?? Infinity) || b.suggestedQty - a.suggestedQty || a.pharmacy.localeCompare(b.pharmacy));
    const group = bySupplier.get(item.supplier) || {
      supplier: item.supplier,
      totalUnits: 0,
      estimatedCost: 0,
      products: [],
    };
    group.totalUnits += item.totalSuggestedQty;
    group.estimatedCost += item.estimatedCost;
    group.products.push(item);
    bySupplier.set(item.supplier, group);
    totalUnits += item.totalSuggestedQty;
    totalEstimatedCost += item.estimatedCost;
  }

  const suppliers = [...bySupplier.values()]
    .map((group) => ({
      ...group,
      products: group.products.sort((a, b) => b.estimatedCost - a.estimatedCost || b.totalSuggestedQty - a.totalSuggestedQty || a.product.localeCompare(b.product)),
    }))
    .sort((a, b) => b.estimatedCost - a.estimatedCost || b.totalUnits - a.totalUnits || a.supplier.localeCompare(b.supplier));

  return {
    asOf,
    targetDays: safeTarget,
    lookbackDays,
    totalUnits,
    totalEstimatedCost,
    productCount: byProduct.size,
    suppliers,
  };
}

function buildDelta(current, previous, { invertTone = false, isMoney = true, vsLabel = "" } = {}) {
  const curr = Number(current);
  const prev = Number(previous);
  if (!Number.isFinite(curr) || !Number.isFinite(prev)) return null;
  const diff = curr - prev;
  if (prev === 0 && curr === 0) return null;
  const suffix = vsLabel ? ` ${vsLabel}` : "";
  if (prev === 0) {
    if (curr > 0) {
      return {
        text: `Baru${suffix}`,
        shortText: "Baru",
        pct: null,
        diff,
        tone: invertTone ? "amber" : "positive",
      };
    }
    const formatted = isMoney ? money.format(Math.abs(diff)) : numbers.format(Math.abs(diff));
    return {
      text: `−${formatted}${suffix}`,
      shortText: `−${formatted}`,
      pct: null,
      diff,
      tone: invertTone ? "positive" : "negative",
    };
  }
  if (prev < 0) {
    const sign = diff === 0 ? "" : diff > 0 ? "+" : "−";
    const formatted = isMoney ? money.format(Math.abs(diff)) : numbers.format(Math.abs(diff));
    const tone = diff === 0 ? "neutral" : (diff > 0) !== invertTone ? "positive" : (invertTone ? "amber" : "negative");
    return {
      text: `${sign}${formatted}${suffix}`,
      shortText: `${sign}${formatted}`,
      pct: null,
      diff,
      tone,
    };
  }
  const pct = Math.round((diff / prev) * 100);
  if (pct === 0) {
    return {
      text: `0%${suffix}`,
      shortText: "0%",
      pct: 0,
      diff,
      tone: "neutral",
    };
  }
  const sign = pct > 0 ? "+" : "−";
  const tone = (pct > 0) !== invertTone ? "positive" : (invertTone ? "amber" : "negative");
  return {
    text: `${sign}${Math.abs(pct)}%${suffix}`,
    shortText: `${sign}${Math.abs(pct)}%`,
    pct,
    diff,
    tone,
  };
}

export function dashboardComparisonAndInsights(rawData, overview, { asOf = today() } = {}) {
  if (!overview) return null;
  const data = normalizeData(rawData);
  const { month, pharmacyId = "", summary, months = [], rankings, agedStock } = overview;
  const currentMonth = asOf.slice(0, 7);
  const prevMonth = shiftMonth(month, -1);
  const isOngoing = month === currentMonth;

  let currStart;
  let currEnd;
  let prevStart;
  let prevEnd;
  let currPeriod;
  let prevPeriod;
  let currOutstanding;
  let prevOutstanding;
  let currRemaining;
  let currModalRemaining;
  let comparisonNote;
  let vsLabel;
  let outstandingVsLabel;

  if (isOngoing) {
    const dayNum = Number(asOf.slice(-2));
    currStart = `${month}-01`;
    currEnd = asOf;
    prevStart = `${prevMonth}-01`;
    prevEnd = clampedSameDay(prevMonth, dayNum);
    const prevDayNum = Number(prevEnd.slice(-2));
    currPeriod = totals(data, { startDate: currStart, endDate: currEnd, pharmacyId });
    prevPeriod = totals(data, { startDate: prevStart, endDate: prevEnd, pharmacyId });
    const currAsOf = totals(data, { endDate: currEnd, pharmacyId });
    currOutstanding = currAsOf.outstanding;
    currRemaining = currAsOf.remaining;
    currModalRemaining = currAsOf.modal_remaining;
    prevOutstanding = totals(data, { endDate: prevEnd, pharmacyId }).outstanding;
    const currCompact = dashboardMonthLabel(month, "compact");
    const prevCompact = dashboardMonthLabel(prevMonth, "compact");
    const currSpan = dayNum === 1 ? `1 ${currCompact}` : `1–${dayNum} ${currCompact}`;
    const prevSpan = prevDayNum === 1 ? `1 ${prevCompact}` : `1–${prevDayNum} ${prevCompact}`;
    vsLabel = `vs ${prevSpan}`;
    outstandingVsLabel = `vs ${prevDayNum} ${prevCompact}`;
    comparisonNote = `Perbandingan adil: ${currSpan} dibanding ${prevSpan}`;
  } else {
    currStart = `${month}-01`;
    currEnd = monthEnd(month);
    prevStart = `${prevMonth}-01`;
    prevEnd = monthEnd(prevMonth);
    currPeriod = summary;
    prevPeriod = months.length >= 2 ? months[months.length - 2] : totals(data, { month: prevMonth, pharmacyId });
    currOutstanding = summary.outstanding;
    currRemaining = summary.remaining;
    currModalRemaining = summary.modal_remaining;
    prevOutstanding = prevPeriod.outstanding;
    const prevCompact = dashboardMonthLabel(prevMonth, "compact");
    vsLabel = `vs ${prevCompact}`;
    outstandingVsLabel = vsLabel;
    comparisonNote = `Perbandingan: ${dashboardMonthLabel(month, "medium")} dibanding ${dashboardMonthLabel(prevMonth, "medium")}`;
  }

  const deltas = {
    omzet: buildDelta(currPeriod.omzet, prevPeriod.omzet, { vsLabel }),
    profit: buildDelta(currPeriod.profit, prevPeriod.profit, { vsLabel }),
    paid: buildDelta(currPeriod.paid, prevPeriod.paid, { vsLabel }),
    outstanding: buildDelta(currOutstanding, prevOutstanding, { invertTone: true, vsLabel: outstandingVsLabel }),
  };

  const collectionRate = summary.omzet > 0 ? summary.paid / summary.omzet : null;

  // Compute biggest pharmacy revenue drop-off over the exact same fair comparison windows
  const activePharmacyIds = new Set(data.pharmacies.map((row) => row.id));
  let topDropoff = null;
  if (!pharmacyId) {
    const currByPharmacy = new Map();
    const prevByPharmacy = new Map();
    for (const row of sales(data)) {
      if (!row.date) continue;
      if (row.date >= currStart && row.date <= currEnd) {
        currByPharmacy.set(row.pharmacy_id, (currByPharmacy.get(row.pharmacy_id) || 0) + saleOmzet(data, row));
      } else if (row.date >= prevStart && row.date <= prevEnd) {
        prevByPharmacy.set(row.pharmacy_id, (prevByPharmacy.get(row.pharmacy_id) || 0) + saleOmzet(data, row));
      }
    }
    for (const [id, prevRev] of prevByPharmacy.entries()) {
      if (prevRev <= 0 || !activePharmacyIds.has(id)) continue;
      const currRev = currByPharmacy.get(id) || 0;
      const drop = prevRev - currRev;
      const dropPct = Math.round((drop / prevRev) * 100);
      if (drop > 0 && dropPct >= 25 && (!topDropoff || drop > topDropoff.drop)) {
        topDropoff = {
          pharmacy_id: id,
          pharmacy: pharmacyName(data, id),
          prevRev,
          currRev,
          drop,
          dropPct,
        };
      }
    }
  }

  // Expiry risk within 60 days (as of end of selected period or today if current month)
  const riskAsOf = month < currentMonth ? monthEnd(month) : asOf;
  const expiringLots = lotStockRows(data, riskAsOf)
    .filter((row) => (!pharmacyId || row.pharmacy_id === pharmacyId) && row.days != null && row.days <= 60);
  const expiringUnits = expiringLots.reduce((acc, row) => acc + Number(row.remaining || 0), 0);
  const productPriceMap = new Map(data.products.map((row) => [row.id, Number(row.purchase_price || 0)]));
  const expiringCapital = expiringLots.reduce((acc, row) => {
    const unitCost = row.purchase_price == null ? (productPriceMap.get(row.product_id) || 0) : Number(row.purchase_price || 0);
    return acc + Number(row.remaining || 0) * unitCost;
  }, 0);

  const highlights = [];

  const topPharmacy = !pharmacyId ? rankings?.pharmacies?.[0] : null;
  const topProduct = rankings?.products?.[0];
  if (topPharmacy || topProduct) {
    const parts = [];
    if (topPharmacy) parts.push(`Penjualan tertinggi: ${topPharmacy.label} (${money.format(topPharmacy.value)})`);
    if (topProduct) parts.push(`Produk terlaris: ${topProduct.label} (${numbers.format(topProduct.value)} unit)`);
    highlights.push({
      id: "top-mover",
      tone: "positive",
      text: parts.join(" · "),
      pharmacyId: topPharmacy?.id || "",
      pharmacyName: topPharmacy?.label || "",
    });
  }

  if (topDropoff) {
    highlights.push({
      id: "dropoff",
      tone: "amber",
      text: `Penurunan terbesar (${vsLabel}): ${topDropoff.pharmacy} turun ${topDropoff.dropPct}% (${money.format(topDropoff.prevRev)} → ${money.format(topDropoff.currRev)})`,
      pharmacyId: topDropoff.pharmacy_id,
      pharmacyName: topDropoff.pharmacy,
    });
  }

  if (expiringLots.length > 0) {
    highlights.push({
      id: "expiry-risk",
      tone: "amber",
      text: `Mendekati/lewat ED (≤60 hr): ${numbers.format(expiringUnits)} unit pada ${numbers.format(expiringLots.length)} batch (modal ${money.format(expiringCapital)})`,
    });
  } else if (agedStock?.units > 0) {
    const agedPharmacies = new Set((agedStock.rows || []).map((row) => row.pharmacy_id)).size;
    highlights.push({
      id: "aged-stock",
      tone: "neutral",
      text: `Stok mengendap ≥${agedStock.minimumMonths} bln: ${numbers.format(agedStock.units)} unit di ${numbers.format(agedPharmacies)} apotek`,
    });
  }

  const hasAnyPeriodActivity = summary.omzet > 0 || summary.paid > 0 || summary.remaining > 0 || summary.sent > 0;
  if (summary.outstanding <= 0 && hasAnyPeriodActivity) {
    highlights.push({
      id: "collections-clear",
      tone: "positive",
      text: "Semua tagihan apotek berstatus lunas pada periode ini.",
    });
  } else if (summary.outstanding > 0) {
    const topUnpaid = !pharmacyId ? rankings?.outstanding?.[0] : null;
    const ratioText = collectionRate != null ? `Rasio tertagih ${Math.round(collectionRate * 100)}%` : "";
    const unpaidText = topUnpaid ? `Tagihan terbesar: ${topUnpaid.label} (${money.format(topUnpaid.value)})` : `Sisa tagihan: ${money.format(summary.outstanding)}`;
    highlights.push({
      id: "collections",
      tone: collectionRate != null && collectionRate < 0.6 ? "amber" : "neutral",
      text: [ratioText, unpaidText].filter(Boolean).join(" · "),
      pharmacyId: topUnpaid && activePharmacyIds.has(topUnpaid.id) ? topUnpaid.id : "",
      pharmacyName: topUnpaid?.label || "",
    });
  }

  return {
    isOngoing,
    month,
    prevMonth,
    vsLabel,
    comparisonNote,
    currStart,
    currEnd,
    prevStart,
    prevEnd,
    currPeriod,
    currOutstanding,
    currRemaining,
    currModalRemaining,
    deltas,
    collectionRate,
    expiringLotsCount: expiringLots.length,
    expiringUnits,
    expiringCapital,
    topDropoff,
    highlights,
  };
}

export function pharmacyHealthScores(rawData, { asOf = today() } = {}) {
  const data = normalizeData(rawData);
  const windowStart = addDays(asOf, -89);
  const cutoff3m = threeMonthCutoff(asOf);

  const collectionMap = new Map(collectionRows(data, asOf).map((row) => [row.pharmacy_id, row]));
  const stockByPharmacy = new Map();
  const agedByPharmacy = new Map();
  const oldestStockByPharmacy = new Map();

  for (const lot of remainingStockLots(data, { endDate: asOf })) {
    const id = lot.pharmacy_id;
    stockByPharmacy.set(id, (stockByPharmacy.get(id) || 0) + lot.remaining);
    if (lot.date && lot.date <= cutoff3m) {
      agedByPharmacy.set(id, (agedByPharmacy.get(id) || 0) + lot.remaining);
    }
    if (lot.date) {
      const prev = oldestStockByPharmacy.get(id);
      if (!prev || lot.date < prev) oldestStockByPharmacy.set(id, lot.date);
    }
  }

  const sold90ByPharmacy = new Map();
  const hasDelivery = new Set();
  const hasSale = new Set();
  const lastActivity = new Map();

  const touchActivity = (pharmacyId, date) => {
    if (!pharmacyId || !date || date > asOf) return;
    const prev = lastActivity.get(pharmacyId);
    if (!prev || date > prev) lastActivity.set(pharmacyId, date);
  };

  for (const row of data.deliveryBatches) {
    if (!row.date || row.date > asOf) continue;
    hasDelivery.add(row.pharmacy_id);
    touchActivity(row.pharmacy_id, row.date);
  }
  for (const row of sales(data)) {
    if (!row.date || row.date > asOf) continue;
    hasSale.add(row.pharmacy_id);
    touchActivity(row.pharmacy_id, row.date);
    if (row.date >= windowStart) {
      sold90ByPharmacy.set(row.pharmacy_id, (sold90ByPharmacy.get(row.pharmacy_id) || 0) + Number(row.quantity_sold || 0));
    }
  }
  for (const row of data.payments) touchActivity(row.pharmacy_id, row.date);
  for (const row of data.inventoryReturns) touchActivity(row.pharmacy_id, row.date);

  const scores = new Map();
  for (const pharmacy of data.pharmacies) {
    const id = pharmacy.id;
    const collection = collectionMap.get(id);
    const outstanding = collection?.outstanding || 0;
    const agingDays = collection?.agingDays ?? null;
    const agreedDue = Boolean(collection?.agreedDue);
    const followupDue = Boolean(collection?.followupDue);
    const currentStock = stockByPharmacy.get(id) || 0;
    const agedUnits = agedByPharmacy.get(id) || 0;
    const agedShare = currentStock > 0 ? agedUnits / currentStock : 0;
    const oldestStockDate = oldestStockByPharmacy.get(id) || "";
    const daysSinceOldestStock = oldestStockDate ? daysBetween(oldestStockDate, asOf) : 0;
    const sold90 = sold90ByPharmacy.get(id) || 0;
    const sellThroughDenom = sold90 + currentStock;
    const sellThroughPct = sellThroughDenom > 0 ? Math.round((sold90 / sellThroughDenom) * 100) : null;
    const lastDate = lastActivity.get(id) || "";
    const daysSinceActivity = lastDate ? daysBetween(lastDate, asOf) : null;

    if (!hasDelivery.has(id) && !hasSale.has(id) && !lastDate && currentStock === 0 && outstanding === 0) {
      scores.set(id, {
        pharmacy_id: id,
        tier: "new",
        label: "Baru",
        reasons: ["Belum ada transaksi"],
        outstanding,
        agingDays,
        sold90,
        currentStock,
        agedUnits,
        sellThroughPct,
        lastActivityDate: lastDate,
        daysSinceActivity,
      });
      continue;
    }

    const slowReasons = [];
    const watchReasons = [];

    if (agreedDue) slowReasons.push("Melewati jatuh tempo");
    if (agingDays != null && agingDays >= 45) slowReasons.push(`Tagihan ${numbers.format(agingDays)} hr`);
    else if (agingDays != null && agingDays >= 30) watchReasons.push(`Tagihan ${numbers.format(agingDays)} hr`);

    if (followupDue && !agreedDue) watchReasons.push("Jadwal tindak lanjut tiba");

    if (currentStock > 0 && sold90 === 0 && daysSinceOldestStock >= 90) {
      slowReasons.push("Belum terjual 90 hr");
    } else if (currentStock > 0 && sold90 === 0 && daysSinceOldestStock >= 30) {
      watchReasons.push(`Belum terjual ${numbers.format(daysSinceOldestStock)} hr`);
    } else if (currentStock >= 10 && sellThroughPct != null && sellThroughPct < 20 && sold90 > 0) {
      watchReasons.push(`Laku lambat (${sellThroughPct}% / 90 hr)`);
    }

    if (agedUnits >= 5 && agedShare >= 0.5) {
      slowReasons.push(`${numbers.format(agedUnits)} unit mengendap ≥3 bln`);
    } else if (agedUnits > 0) {
      watchReasons.push(`${numbers.format(agedUnits)} unit stok ≥3 bln`);
    }

    let tier = "healthy";
    let label = "Sehat";
    let reasons = [];

    if (slowReasons.length > 0) {
      tier = "slow";
      label = "Lambat";
      reasons = [...slowReasons, ...watchReasons].slice(0, 3);
    } else if (watchReasons.length > 0) {
      tier = "watch";
      label = "Perlu perhatian";
      reasons = watchReasons.slice(0, 3);
    } else {
      reasons = [sold90 > 0 ? `${numbers.format(sold90)} unit terjual 90 hr` : "Pembayaran & stok terpantau"];
    }

    scores.set(id, {
      pharmacy_id: id,
      tier,
      label,
      reasons,
      outstanding,
      agingDays,
      sold90,
      currentStock,
      agedUnits,
      sellThroughPct,
      lastActivityDate: lastDate,
      daysSinceActivity,
    });
  }

  return scores;
}

function matchScore(tokens, fields) {
  const normalized = fields.map((value) => String(value || "").trim().toLowerCase()).filter(Boolean);
  if (!normalized.length) return 0;
  let score = 0;
  for (const token of tokens) {
    let tokenBest = 0;
    for (let i = 0; i < normalized.length; i += 1) {
      const value = normalized[i];
      if (value === token) tokenBest = Math.max(tokenBest, i === 0 ? 100 : 80);
      else if (value.startsWith(token)) tokenBest = Math.max(tokenBest, i === 0 ? 60 : 45);
      else if (value.includes(token)) tokenBest = Math.max(tokenBest, i === 0 ? 30 : 20);
    }
    if (!tokenBest) return 0;
    score += tokenBest;
  }
  return score;
}

export function globalSearch(rawData, rawQuery, { isOwner = false, asOf = today(), limitPerGroup = 5 } = {}) {
  const query = String(rawQuery || "").trim();
  if (!query) {
    return { query: "", pharmacies: [], products: [], transactions: [], total: 0 };
  }
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  const data = normalizeData(rawData);

  const stockRows = stockReportRows(data, { endDate: asOf }, false);
  const balanceMap = new Map(balanceReportRows(data, { endDate: asOf }, false).map((row) => [row.pharmacy_id, row.balance || 0]));
  const healthMap = pharmacyHealthScores(data, { asOf });

  const stockByPharmacy = new Map();
  const stockByProduct = new Map();
  const pharmaciesByProduct = new Map();

  for (const row of stockRows) {
    if (row.remaining > 0) {
      stockByPharmacy.set(row.pharmacy_id, (stockByPharmacy.get(row.pharmacy_id) || 0) + row.remaining);
      stockByProduct.set(row.product_id, (stockByProduct.get(row.product_id) || 0) + row.remaining);
      if (!pharmaciesByProduct.has(row.product_id)) pharmaciesByProduct.set(row.product_id, new Set());
      pharmaciesByProduct.get(row.product_id).add(row.pharmacy_id);
    }
  }

  const pharmacies = data.pharmacies
    .map((row) => {
      const score = matchScore(tokens, [row.code, row.name, row.contact_person, row.phone_number, row.address]);
      if (!score) return null;
      return {
        id: row.id,
        code: row.code || "",
        name: row.name,
        balance: balanceMap.get(row.id) || 0,
        stock: stockByPharmacy.get(row.id) || 0,
        health: healthMap.get(row.id) || null,
        score,
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .slice(0, limitPerGroup);

  const products = data.products
    .map((row) => {
      const score = matchScore(tokens, isOwner ? [row.code, row.name, row.supplier_name, row.notes] : [row.code, row.name, row.notes]);
      if (!score) return null;
      return {
        id: row.id,
        code: row.code || "",
        name: row.name,
        supplier_name: isOwner ? (row.supplier_name || "") : "",
        selling_price: Number(row.selling_price || 0),
        purchase_price: isOwner ? Number(row.purchase_price || 0) : null,
        totalRemaining: stockByProduct.get(row.id) || 0,
        pharmacyCount: pharmaciesByProduct.get(row.id)?.size || 0,
        score,
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .slice(0, limitPerGroup);

  // Build transactions index
  const deliveryUnits = new Map();
  for (const item of data.deliveryItems) {
    deliveryUnits.set(item.batch_id, (deliveryUnits.get(item.batch_id) || 0) + Number(item.quantity_sent || 0));
  }
  const saleTotals = new Map();
  for (const item of sales(data)) {
    const prev = saleTotals.get(item.report_id) || { units: 0, amount: 0 };
    prev.units += Number(item.quantity_sold || 0);
    prev.amount += saleOmzet(data, item);
    saleTotals.set(item.report_id, prev);
  }

  const txCandidates = [
    ...data.deliveryBatches.map((row) => {
      const pName = pharmacyName(data, row.pharmacy_id);
      const units = deliveryUnits.get(row.id) || 0;
      return {
        id: `delivery:${row.id}`,
        recordId: row.id,
        kind: "delivery",
        kindLabel: "Pengiriman",
        tab: "Deliveries",
        subtab: "",
        code: row.code || "",
        date: row.date || "",
        pharmacy_id: row.pharmacy_id,
        title: `${row.code || "Pengiriman"} · ${pName}`,
        meta: `${numbers.format(units)} unit`,
        fields: [row.code, pName, "pengiriman", row.notes, row.date],
      };
    }),
    ...data.salesReports.map((row) => {
      const pName = pharmacyName(data, row.pharmacy_id);
      const summary = saleTotals.get(row.id) || { units: 0, amount: 0 };
      return {
        id: `sale:${row.id}`,
        recordId: row.id,
        kind: "sale",
        kindLabel: "Penjualan",
        tab: "Sales",
        subtab: "",
        code: row.code || "",
        date: row.date || "",
        pharmacy_id: row.pharmacy_id,
        title: `${row.code || "Penjualan"} · ${pName}`,
        meta: `${money.format(summary.amount)} (${numbers.format(summary.units)} unit)`,
        fields: [row.code, pName, "penjualan", row.notes, row.date],
      };
    }),
    ...data.payments.map((row) => {
      const pName = pharmacyName(data, row.pharmacy_id);
      return {
        id: `payment:${row.id}`,
        recordId: row.id,
        kind: "payment",
        kindLabel: "Pembayaran",
        tab: "Payments",
        subtab: "",
        code: row.code || "",
        date: row.date || "",
        pharmacy_id: row.pharmacy_id,
        title: `${row.code || "Pembayaran"} · ${pName}`,
        meta: money.format(row.amount_paid),
        fields: [row.code, pName, "pembayaran", row.notes, row.date],
      };
    }),
    ...data.inventoryReturns.map((row) => {
      const pName = pharmacyName(data, row.pharmacy_id);
      const prodName = productName(data, row.product_id);
      return {
        id: `return:${row.id}`,
        recordId: row.id,
        kind: "return",
        kindLabel: "Retur",
        tab: "Inventory",
        subtab: "returns",
        code: row.code || "",
        date: row.date || "",
        pharmacy_id: row.pharmacy_id,
        title: `${row.code || "Retur"} · ${pName}`,
        meta: `${prodName} · ${numbers.format(row.quantity_returned)} unit`,
        fields: [row.code, pName, prodName, "retur", row.notes, row.date],
      };
    }),
    ...(isOwner ? [
      ...data.expenses.map((row) => {
        const category = displayName(row.category);
        return {
          id: `expense:${row.id}`,
          recordId: row.id,
          kind: "expense",
          kindLabel: "Pengeluaran",
          tab: "Finance",
          subtab: "expenses",
          code: row.code || "",
          date: row.date || "",
          pharmacy_id: "",
          title: `${row.code || "Pengeluaran"} · ${category}`,
          meta: money.format(row.amount),
          fields: [row.code, category, row.category, "pengeluaran", row.notes, row.date],
        };
      }),
      ...data.supplierPayments.map((row) => ({
        id: `supplier:${row.id}`,
        recordId: row.id,
        kind: "supplier_payment",
        kindLabel: "Bayar pemasok",
        tab: "Finance",
        subtab: "supplier_payments",
        code: row.code || "",
        date: row.date || "",
        pharmacy_id: "",
        title: `${row.code || "Pemasok"} · ${row.supplier || "Pemasok"}`,
        meta: money.format(row.amount),
        fields: [row.code, row.reference, row.supplier, "pemasok", row.notes, row.date],
      })),
    ] : []),
  ];

  const transactions = txCandidates
    .map((item) => {
      const score = matchScore(tokens, item.fields);
      if (!score) return null;
      const { fields, ...rest } = item;
      return { ...rest, score };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score || String(b.date).localeCompare(String(a.date)) || String(b.code).localeCompare(String(a.code)))
    .slice(0, limitPerGroup);

  return {
    query,
    pharmacies,
    products,
    transactions,
    total: pharmacies.length + products.length + transactions.length,
  };
}
