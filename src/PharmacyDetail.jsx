import { displayName, formatDisplayDate } from "./locale.js";
import React, { useState } from "react";
import { balanceReportRows, stockReportRows, sales, productName, saleOmzet } from "./reports.js";

const money = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
const numbers = new Intl.NumberFormat("id-ID");

export default function PharmacyDetail({ data, pharmacyId, openQuick, Table, Metric }) {
  const [view, setView] = useState("Stock");
  const pharmacy = data.pharmacies.find((row) => row.id === pharmacyId);
  if (!pharmacy) return <p role="status">Apotek ini tidak tersedia.</p>;
  const balance = balanceReportRows(data, { pharmacyId }).find((row) => row.pharmacy_id === pharmacyId);
  const balanceAmount = balance?.balance || 0;
  const stock = stockReportRows(data, { pharmacyId });
  const saleRows = sales(data).filter((row) => row.pharmacy_id === pharmacyId).sort((a, b) => b.date.localeCompare(a.date));
  const payments = data.payments.filter((row) => row.pharmacy_id === pharmacyId).sort((a, b) => b.date.localeCompare(a.date));
  const returns = data.inventoryReturns.filter((row) => row.pharmacy_id === pharmacyId).sort((a, b) => b.date.localeCompare(a.date));
  const tabLabel = (tab) => tab === "Payments" ? "Pembayaran" : displayName(tab);
  return <div className="pharmacy-detail">
    <h3 className="pharmacy-name">{pharmacy.name}</h3>
    <div className="ledger-totals detail-totals"><Metric label="Sisa stok" value={`${numbers.format(stock.reduce((sum, row) => sum + row.remaining, 0))} unit`} /><Metric label={balanceAmount < 0 ? "Kredit pelanggan" : "Sisa tagihan"} value={money.format(Math.abs(balanceAmount))} tone={balanceAmount > 0 ? "amber" : "neutral"} /></div>
    <div className="workspace-actions">{["Sales", "Payments", "Deliveries", "Returns"].map((tab, index) => <button type="button" className={index ? "secondary" : undefined} key={tab} onClick={() => openQuick(tab, pharmacyId)}>{ { Sales: "Catat penjualan", Payments: "Catat pembayaran", Deliveries: "Catat pengiriman", Returns: "Catat retur" }[tab]}</button>)}</div>
    <details className="contact-details"><summary className="dashboard-chart-summary"><span>Detail kontak</span></summary><dl className="contact-fields">
      <div><dt>Kontak</dt><dd>{pharmacy.contact_person || "Belum diisi"}</dd></div>
      <div><dt>Telepon</dt><dd>{pharmacy.phone_number || "Belum diisi"}</dd></div>
      <div><dt>Alamat</dt><dd>{pharmacy.address || "Belum diisi"}</dd></div>
      <div><dt>Catatan</dt><dd>{pharmacy.notes || "Tidak ada"}</dd></div>
    </dl></details>
    <div className="view-tabs" role="group" aria-label="Aktivitas apotek">{["Stock", "Sales", "Payments", "Returns"].map((tab) => <button type="button" className="secondary" aria-pressed={view === tab} key={tab} onClick={() => setView(tab)}>{tabLabel(tab)}</button>)}</div>
    {view === "Stock" && <Table className="inventory-table" headers={["Produk", "Sisa stok (unit)"]} rows={stock} render={(row) => [row.product, `${numbers.format(row.remaining)} unit`]} />}
    {view === "Sales" && <Table headers={["Tanggal", "Produk", "Terjual (unit)", "Pendapatan penjualan (Rp)"]} rows={saleRows} render={(row) => [formatDisplayDate(row.date), productName(data, row.product_id), `${numbers.format(row.quantity_sold)} unit`, money.format(saleOmzet(data, row))]} />}
    {view === "Payments" && <Table headers={["Tanggal", "Kode", "Pembayaran diterima (Rp)", "Catatan"]} rows={payments} render={(row) => [formatDisplayDate(row.date), row.code, money.format(row.amount_paid), row.notes]} />}
    {view === "Returns" && <Table headers={["Tanggal", "Produk", "Jumlah (unit)", "Alasan"]} rows={returns} render={(row) => [formatDisplayDate(row.date), productName(data, row.product_id), `${numbers.format(row.quantity_returned)} unit`, displayName(row.reason)]} />}
  </div>;
}
