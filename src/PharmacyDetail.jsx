import { displayName } from "./locale.js";
import React, { useState } from "react";
import { balanceReportRows, stockReportRows, sales, productName, saleOmzet } from "./reports.js";

const money = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });

export default function PharmacyDetail({ data, pharmacyId, openQuick, Table, Metric }) {
  const [view, setView] = useState("Stock");
  const pharmacy = data.pharmacies.find((row) => row.id === pharmacyId);
  if (!pharmacy) return <p role="status">Apotek ini tidak tersedia.</p>;
  const balance = balanceReportRows(data, { pharmacyId }).find((row) => row.pharmacy_id === pharmacyId);
  const stock = stockReportRows(data, { pharmacyId });
  const saleRows = sales(data).filter((row) => row.pharmacy_id === pharmacyId).sort((a, b) => b.date.localeCompare(a.date));
  const payments = data.payments.filter((row) => row.pharmacy_id === pharmacyId).sort((a, b) => b.date.localeCompare(a.date));
  const returns = data.inventoryReturns.filter((row) => row.pharmacy_id === pharmacyId).sort((a, b) => b.date.localeCompare(a.date));
  return <div className="pharmacy-detail">
    <h3>{pharmacy.name}</h3>
    <p className="muted">Seluruh transaksi tercatat. Sisa tagihan positif berarti belum dibayar; negatif berarti kelebihan pembayaran.</p>
    <div className="summary-grid"><Metric label="Sisa stok (unit)" value={stock.reduce((sum, row) => sum + row.remaining, 0)} /><Metric label="Sisa tagihan (Rp)" value={money.format(balance?.balance || 0)} /></div>
    <div className="workspace-actions">{["Sales", "Payments", "Deliveries", "Returns"].map((tab, index) => <button type="button" className={index ? "secondary" : undefined} key={tab} onClick={() => openQuick(tab, pharmacyId)}>{ { Sales: "Catat penjualan", Payments: "Catat pembayaran", Deliveries: "Catat pengiriman", Returns: "Catat retur" }[tab]}</button>)}</div>
    <details className="contact-details"><summary>Detail kontak</summary><dl><dt>Kontak</dt><dd>{pharmacy.contact_person || "Belum diisi"}</dd><dt>Telepon</dt><dd>{pharmacy.phone_number || "Belum diisi"}</dd><dt>Alamat</dt><dd>{pharmacy.address || "Belum diisi"}</dd><dt>Catatan</dt><dd>{pharmacy.notes || "Tidak ada"}</dd></dl></details>
    <div className="view-tabs" role="group" aria-label="Aktivitas apotek">{["Stock", "Sales", "Payments", "Returns"].map((tab) => <button type="button" className="secondary" aria-pressed={view === tab} key={tab} onClick={() => setView(tab)}>{displayName(tab)}</button>)}</div>
    {view === "Stock" && <Table className="inventory-table" headers={["Produk", "Sisa stok (unit)"]} rows={stock} render={(row) => [row.product, row.remaining]} />}
    {view === "Sales" && <Table headers={["Tanggal", "Produk", "Terjual (unit)", "Pendapatan penjualan (Rp)"]} rows={saleRows} render={(row) => [row.date, productName(data, row.product_id), row.quantity_sold, money.format(saleOmzet(data, row))]} />}
    {view === "Payments" && <Table headers={["Tanggal", "Kode", "Pembayaran diterima (Rp)", "Catatan"]} rows={payments} render={(row) => [row.date, row.code, money.format(row.amount_paid), row.notes]} />}
    {view === "Returns" && <Table headers={["Tanggal", "Produk", "Jumlah (unit)", "Alasan"]} rows={returns} render={(row) => [row.date, productName(data, row.product_id), row.quantity_returned, displayName(row.reason)]} />}
  </div>;
}
