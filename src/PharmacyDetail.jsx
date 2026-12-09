import { displayName, formatDisplayDate } from "./locale.js";
import React, { useMemo, useState } from "react";
import { Phone, MessageCircle, MapPin } from "lucide-react";
import { balanceReportRows, stockReportRows, sales, productName, saleOmzet, today } from "./reports.js";
import { pharmacyHealthScores, pharmacyVelocityAndRestock, formatDaysLeft, formatMonthlyRate } from "./analytics.js";
import { normalizeWhatsAppPhone, whatsAppUrl, googleMapsUrl } from "./whatsapp.js";

const money = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
const numbers = new Intl.NumberFormat("id-ID");

export default function PharmacyDetail({ data, pharmacyId, openQuick, Table, Metric }) {
  const [view, setView] = useState("Stock");
  const currentDate = typeof today === "function" ? today() : new Date().toISOString().slice(0, 10);
  const pharmacy = useMemo(() => data.pharmacies.find((row) => row.id === pharmacyId), [data.pharmacies, pharmacyId]);
  const detail = useMemo(() => {
    if (!pharmacy) return null;
    const balance = balanceReportRows(data, { pharmacyId }).find((row) => row.pharmacy_id === pharmacyId);
    const stock = stockReportRows(data, { pharmacyId });
    const velocity = typeof pharmacyVelocityAndRestock === "function" ? pharmacyVelocityAndRestock(data, pharmacyId, { asOf: currentDate }) : { rows: [] };
    const health = typeof pharmacyHealthScores === "function" ? (pharmacyHealthScores(data, { asOf: currentDate }).get(pharmacyId) || null) : null;
    const deliveryBatches = (data.deliveryBatches || []).filter((row) => row.pharmacy_id === pharmacyId && !row.voided_at).sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")) || String(b.code || "").localeCompare(String(a.code || "")));
    const deliveryItemsByBatch = new Map();
    for (const item of data.deliveryItems || []) {
      const list = deliveryItemsByBatch.get(item.batch_id) || [];
      list.push(item);
      deliveryItemsByBatch.set(item.batch_id, list);
    }
    const saleRows = sales(data).filter((row) => row.pharmacy_id === pharmacyId).sort((a, b) => b.date.localeCompare(a.date));
    const payments = data.payments.filter((row) => row.pharmacy_id === pharmacyId).sort((a, b) => b.date.localeCompare(a.date));
    const returns = data.inventoryReturns.filter((row) => row.pharmacy_id === pharmacyId).sort((a, b) => b.date.localeCompare(a.date));
    return { balanceAmount: balance?.balance || 0, stock, velocity, health, deliveryBatches, deliveryItemsByBatch, saleRows, payments, returns };
  }, [data, pharmacyId, pharmacy, currentDate]);
  if (!pharmacy || !detail) return <p role="status">Apotek ini tidak tersedia.</p>;
  const { balanceAmount, stock, velocity, health, deliveryBatches, deliveryItemsByBatch, saleRows, payments, returns } = detail;
  const tabLabel = (tab) => ({ Stock: "Stok", Deliveries: "Pengiriman", Sales: "Penjualan", Payments: "Pembayaran", Returns: "Retur" }[tab] || displayName(tab));
  const waDigits = normalizeWhatsAppPhone(pharmacy.phone_number);
  const mapsHref = googleMapsUrl(pharmacy.address);
  const stockDisplayRows = velocity.rows.length > 0 ? velocity.rows : stock.map((row) => ({ ...row, monthlyRate: 0, daysLeft: null, urgency: "idle" }));
  return <div className="pharmacy-detail">
    <div className="pharmacy-detail-head">
      <h3 className="pharmacy-name">{pharmacy.name}</h3>
      {health && <span className={`health-pill tier-${health.tier}`}>{health.label}</span>}
    </div>
    <div className="ledger-totals detail-totals"><Metric label="Sisa stok" value={`${numbers.format(stock.reduce((sum, row) => sum + row.remaining, 0))} unit`} /><Metric label={balanceAmount < 0 ? "Kredit pelanggan" : "Sisa tagihan"} value={money.format(Math.abs(balanceAmount))} tone={balanceAmount > 0 ? "amber" : "neutral"} /></div>
    {health && <section className={`pharmacy-health-strip tier-${health.tier}`} aria-label="Kesehatan apotek">
      <dl className="pharmacy-health-stats">
        <div><dt>Umur tagihan</dt><dd>{health.agingDays != null ? `${numbers.format(health.agingDays)} hari` : "Lunas"}</dd></div>
        <div><dt>Terjual 90 hr</dt><dd>{numbers.format(health.sold90)} unit{health.sellThroughPct != null ? ` (${health.sellThroughPct}%)` : ""}</dd></div>
        <div><dt>Stok ≥ 3 bln</dt><dd>{numbers.format(health.agedUnits)} unit</dd></div>
      </dl>
      {health.reasons.length > 0 && <div className="pharmacy-health-reasons">{health.reasons.map((reason) => <span key={reason} className="health-reason-chip">{reason}</span>)}</div>}
    </section>}
    <div className="workspace-actions">{["Sales", "Payments", "Deliveries", "Returns"].map((tab, index) => <button type="button" className={index ? "secondary" : undefined} key={tab} onClick={() => openQuick(tab, pharmacyId)}>{ { Sales: "Catat penjualan", Payments: "Catat pembayaran", Deliveries: "Catat pengiriman", Returns: "Catat retur" }[tab]}</button>)}</div>
    <details className="contact-details"><summary className="dashboard-chart-summary"><span>Detail kontak</span></summary><dl className="contact-fields">
      <div><dt>Kontak</dt><dd>{pharmacy.contact_person || "Belum diisi"}</dd></div>
      <div><dt>Telepon</dt><dd>{pharmacy.phone_number ? <span className="contact-links"><a className="inline-contact-link" href={`tel:${pharmacy.phone_number.replace(/\s+/g, "")}`}><Phone aria-hidden="true" />{pharmacy.phone_number}</a>{waDigits && <a className="inline-contact-link wa-link" href={whatsAppUrl(pharmacy.phone_number)} target="_blank" rel="noopener noreferrer"><MessageCircle aria-hidden="true" />WhatsApp</a>}</span> : "Belum diisi"}</dd></div>
      <div><dt>Alamat</dt><dd>{pharmacy.address ? <span className="contact-links"><span>{pharmacy.address}</span>{mapsHref && <a className="inline-contact-link" href={mapsHref} target="_blank" rel="noopener noreferrer"><MapPin aria-hidden="true" />Buka peta</a>}</span> : "Belum diisi"}</dd></div>
      <div><dt>Catatan</dt><dd>{pharmacy.notes || "Tidak ada"}</dd></div>
    </dl></details>
    <div className="view-tabs" role="group" aria-label="Aktivitas apotek">{["Stock", "Deliveries", "Sales", "Payments", "Returns"].map((tab) => <button type="button" className="secondary" aria-pressed={view === tab} key={tab} onClick={() => setView(tab)}>{tabLabel(tab)}</button>)}</div>
    {view === "Stock" && <Table className="inventory-table" headers={["Produk", "Sisa stok (unit)", "Rata-rata jual", "Perkiraan habis"]} rows={stockDisplayRows} render={(row) => [
      row.product,
      `${numbers.format(row.remaining)} unit`,
      typeof formatMonthlyRate === "function" ? formatMonthlyRate(row.monthlyRate) : "—",
      <span className={`velocity-badge urgency-${row.urgency || "idle"}`}>{typeof formatDaysLeft === "function" ? formatDaysLeft(row.daysLeft, row.remaining) : "—"}</span>,
    ]} />}
    {view === "Deliveries" && <Table headers={["Tanggal", "Kode", "Produk dikirim", "Catatan"]} rows={deliveryBatches} render={(row) => {
      const items = deliveryItemsByBatch.get(row.id) || [];
      const summary = items.map((item) => `${productName(data, item.product_id)} · ${numbers.format(item.quantity_sent)} unit`).join(", ");
      return [formatDisplayDate(row.date), row.code, summary || "—", row.notes];
    }} />}
    {view === "Sales" && <Table headers={["Tanggal", "Produk", "Terjual (unit)", "Pendapatan penjualan (Rp)"]} rows={saleRows} render={(row) => [formatDisplayDate(row.date), productName(data, row.product_id), `${numbers.format(row.quantity_sold)} unit`, money.format(saleOmzet(data, row))]} />}
    {view === "Payments" && <Table headers={["Tanggal", "Kode", "Pembayaran diterima (Rp)", "Catatan"]} rows={payments} render={(row) => [formatDisplayDate(row.date), row.code, money.format(row.amount_paid), row.notes]} />}
    {view === "Returns" && <Table headers={["Tanggal", "Produk", "Jumlah (unit)", "Alasan"]} rows={returns} render={(row) => [formatDisplayDate(row.date), productName(data, row.product_id), `${numbers.format(row.quantity_returned)} unit`, displayName(row.reason)]} />}
  </div>;
}
