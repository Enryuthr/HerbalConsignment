import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import {
  availableStock, balanceReportRows, dashboardOverview, emptyData,
  financeCashbookRows, stockReportRows, totals,
} from "../../src/reports.js";

const ph = "ph-a", other = "ph-b", product = "p-1";
const data = {
  ...emptyData(),
  pharmacies: [{ id: ph, name: "Apotek A" }, { id: other, name: "Apotek B" }],
  products: [{ id: product, name: "Herbal A", purchase_price: 60000, selling_price: 90000 }],
  deliveryBatches: [{ id: "d-1", pharmacy_id: ph, date: "2026-10-01" }],
  deliveryItems: [{ batch_id: "d-1", product_id: product, quantity_sent: 10, purchase_price: 60000 }],
  salesReports: [{ id: "s-1", pharmacy_id: ph, date: "2026-10-05" }],
  salesItems: [{ report_id: "s-1", product_id: product, quantity_sold: 2, purchase_price: 60000, selling_price: 90000 }],
  payments: [
    { code: "PAY001", pharmacy_id: ph, date: "2026-11-27", amount_paid: 50000 },
    { code: "PAY002", pharmacy_id: other, date: "2026-11-27", amount_paid: 200000 },
  ],
};
const november = { month: "2026-11" };
const overview = dashboardOverview(data, november);
const totalsNovember = totals(data, november);
assert.deepEqual(
  [overview.summary.outstanding, overview.summary.credits, totalsNovember.unpaid],
  [130000, 200000, -70000],
);
assert.deepEqual(
  [totalsNovember.omzet, balanceReportRows(data, november).find(row => row.pharmacy_id === ph).omzet],
  [0, 180000],
);
assert.deepEqual(
  [financeCashbookRows(data, november).length, financeCashbookRows(data, {
    month: "", startDate: "2026-10-01", endDate: "2026-10-31",
  }).length],
  [2, 0],
);
assert.equal(availableStock(data, ph, product), 8);
assert.deepEqual(stockReportRows(data, { endDate: "2026-09-30", pharmacyId: ph }), []);

const repriced = {
  ...data,
  deliveryItems: [{ batch_id: "d-1", product_id: product, quantity_sent: 5, purchase_price: 10000 }],
  salesItems: [{ report_id: "s-1", product_id: product, quantity_sold: 4, purchase_price: 15000, selling_price: 19000 }],
};
const position = dashboardOverview(repriced, { month: "2026-10" }).summary;
assert.deepEqual([position.remaining, position.modal_remaining], [1, -10000]);
console.log(JSON.stringify({
  balances: { unpaid: overview.summary.outstanding, credit: overview.summary.credits, financeNet: totalsNovember.unpaid },
  novemberRevenue: { monthly: totalsNovember.omzet, pharmacyTable: 180000 },
  octoberStockHint: { beforeDelivery: 0, currentForm: availableStock(data, ph, product) },
  repricedStock: { units: position.remaining, purchaseValue: position.modal_remaining },
}));

function scaleSample(documents) {
  const sample = emptyData();
  sample.pharmacies = Array.from({ length: 25 }, (_, i) => ({ id: `ph-${i}`, name: `Apotek ${i}` }));
  sample.products = Array.from({ length: 60 }, (_, i) => ({ id: `p-${i}`, name: `Produk ${i}`, purchase_price: 10000, selling_price: 15000 }));
  for (let i = 0; i < documents; i++) {
    const pharmacy = sample.pharmacies[i % sample.pharmacies.length].id;
    const month = String(6 + Math.floor((i * 6) / documents)).padStart(2, "0");
    sample.deliveryBatches.push({ id: `d-${i}`, date: `2026-${month}-01`, pharmacy_id: pharmacy });
    sample.salesReports.push({ id: `s-${i}`, date: `2026-${month}-02`, pharmacy_id: pharmacy });
    for (let k = 0; k < 3; k++) {
      const id = sample.products[(i * 3 + k) % sample.products.length].id;
      sample.deliveryItems.push({ batch_id: `d-${i}`, product_id: id, purchase_price: 10000, quantity_sent: 5 });
      sample.salesItems.push({ report_id: `s-${i}`, product_id: id, purchase_price: 10000, selling_price: 15000, quantity_sold: 2 });
    }
  }
  return sample;
}

function medianMs(measure) {
  const samples = Array.from({ length: 3 }, () => {
    const start = performance.now();
    measure();
    return Math.round(performance.now() - start);
  }).sort((a, b) => a - b);
  return samples[1];
}

for (const size of [100, 400]) {
  const sample = scaleSample(size);
  console.log(JSON.stringify({
    documentsOfEachKind: size,
    itemsOfEachKind: size * 3,
    dashboardMs: medianMs(() => dashboardOverview(sample, november)),
    saleProductFilterMs: medianMs(() => sample.products.filter(p => availableStock(sample, "ph-0", p.id) > 0)),
  }));
}
