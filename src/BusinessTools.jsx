import React, { useEffect, useMemo, useRef, useState } from "react";
import { CircleDollarSign, Wallet, Truck, ChevronRight, History, HandCoins, Layers, RotateCcw, MessageCircle, Copy, Check, Phone, MapPin, Box, Building2 } from "lucide-react";
import { formatDisplayDate, dashboardMonthLabel } from "./locale.js";
import { today, balanceReportRows, stockReportRows, pharmacyStock, productName, pharmacyName, stockSpendingLimit } from "./reports.js";
import { stockReconciliation, monthlyReviewChecks, reviewSourceHash, collectionRows, pharmacyStatement, lotStockRows } from "./operations.js";
import { saveBusinessCheck } from "./data.js";
import { serializeCsv } from "./csv.js";
import { savedReceipt, pendingPharmacyDelta } from "./dailyWorkflow.js";
import { normalizeWhatsAppPhone, whatsAppUrl, googleMapsUrl, formatStatementMessage, formatReceiptMessage } from "./whatsapp.js";
import { prefersReducedMotion } from "./motion.js";

const money = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
const numbers = new Intl.NumberFormat("id-ID");
function PlainValue({ value }) { return value ?? ""; }

function installmentAmount(rawValue) {
  const value = rawValue.trim().replace(/^Rp\s*/i, "");
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+|\d{1,3}(?:,\d{3})+)$/.test(value)) return NaN;
  return Number(value.replace(/[.,]/g, ""));
}

function validInstallment(value) {
  return Number.isSafeInteger(value?.amount) && value.amount >= 0
    && (value.endMonth === "" || /^\d{4}-(0[1-9]|1[0-2])$/.test(value.endMonth));
}

async function copyText(text) {
  if (!text) return false;
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to execCommand below when Clipboard API is unavailable.
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand?.("copy");
    document.body.removeChild(area);
    return Boolean(ok);
  } catch {
    return false;
  }
}

export function StockSpendingLimit({ data, scope, ready, AnimatedValue }) {
  const Val = AnimatedValue || PlainValue;
  const month = today().slice(0, 7);
  const storageKey = scope ? `herbal_stock_installment:${scope}` : "";
  const [installment, setInstallment] = useState(() => {
    if (!storageKey) return null;
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      return validInstallment(saved) ? saved : null;
    } catch {
      return null;
    }
  });
  const [settingsError, setSettingsError] = useState("");
  const installmentDetails = useRef(null);
  const estimate = useMemo(() => ready ? stockSpendingLimit(data, month, installment) : null, [data, month, installment, ready]);

  function saveInstallment(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const value = { amount: installmentAmount(fields.get("amount")), endMonth: fields.get("endMonth").trim() };
    if (!validInstallment(value)) {
      setSettingsError("Periksa nominal dan bulan terakhir cicilan.");
      return;
    }
    setInstallment(value);
    try {
      localStorage.setItem(storageKey, JSON.stringify(value));
    } catch {
      setSettingsError("Cicilan berlaku sampai halaman dimuat ulang.");
      return;
    }
    setSettingsError("");
    installmentDetails.current.open = false;
    installmentDetails.current.querySelector("summary").focus();
  }

  return <section className="panel stock-limit">
    <h3 key={installment ? "with-loan" : "base"} className="text-swap">{installment ? "Perkiraan batas bayar stok" : "Batas bayar stok sebelum cicilan"}</h3>
    <p className="muted stock-limit-period">{dashboardMonthLabel(month)} · Seluruh usaha</p>
    <div className="stock-limit-result" role="status">{estimate
      ? <strong><Val value={money.format(estimate.limit)} /></strong>
      : <span className="muted">{ready ? "Belum ada riwayat setoran bulanan." : "Riwayat kas belum tersedia."}</span>}
    </div>
    {estimate && <p className="muted">Mencakup seluruh pembayaran stok, termasuk tagihan pemasok. Cek saldo sebelum membayar.</p>}
    <div className="stock-limit-actions">
      {estimate && <details>
        <summary className="dashboard-chart-summary"><span>Dasar hitung</span></summary>
        <p className="muted">Sejak {dashboardMonthLabel(estimate.firstMonth)} hingga {dashboardMonthLabel(estimate.lastMonth)}. Rata-rata setoran bulanan dikurangi pengeluaran bulanan tertinggi{installment ? " dan cicilan yang jatuh tempo bulan ini" : ""}.</p>
      </details>}
      {storageKey && <details ref={installmentDetails}>
        <summary className="dashboard-chart-summary"><span key={installment ? "edit" : "add"}>{installment ? "Ubah cicilan" : "Atur cicilan"}</span></summary>
        <form className="stock-limit-settings" onSubmit={saveInstallment}>
          <label>Cicilan per bulan (Rp)<input name="amount" inputMode="numeric" autoComplete="off" placeholder="500.000…" defaultValue={installment ? numbers.format(installment.amount) : ""} required /></label>
          <label>Bulan terakhir (opsional)<input name="endMonth" type="month" autoComplete="off" defaultValue={installment?.endMonth || ""} /></label>
          <button type="submit">Simpan</button>
          <small className="muted">Disimpan di perangkat ini.</small>
          {settingsError && <p role="alert">{settingsError}</p>}
        </form>
      </details>}
    </div>
  </section>;
}

export function DailyHome({ data, pharmacyId, setPharmacyId, recentIds = [], openQuick, openPharmacy, navigate, ui, loading = false, pendingEntries = [], isOwner = false }) {
  const { Lookup, AnimatedValue } = ui;
  const Val = AnimatedValue || PlainValue;
  const firstAction = useRef(null);
  const pharmacy = data.pharmacies.find((row) => row.id === pharmacyId);
  const recent = recentIds.filter((id) => id !== pharmacyId).map((id) => data.pharmacies.find((row) => row.id === id)).filter(Boolean);
  const currentDate = today();
  const pending = useMemo(() => pendingPharmacyDelta(data, pendingEntries, pharmacyId, currentDate), [data, pendingEntries, pharmacyId, currentDate]);
  const baseBalance = useMemo(() => balanceReportRows(data, { pharmacyId, endDate: currentDate }).find((row) => row.pharmacy_id === pharmacyId)?.balance || 0, [data, pharmacyId, currentDate]);
  const balance = baseBalance + pending.balanceDelta;
  const skuStock = useMemo(() => {
    if (!pharmacyId) return [];
    const map = new Map();
    for (const row of stockReportRows(data, { pharmacyId, endDate: currentDate })) {
      map.set(row.product_id, { product_id: row.product_id, product: row.product, remaining: row.remaining });
    }
    for (const [productId, delta] of pending.stockDelta.entries()) {
      const existing = map.get(productId) || { product_id: productId, product: productName(data, productId), remaining: 0 };
      map.set(productId, { ...existing, remaining: existing.remaining + delta });
    }
    return [...map.values()].filter((row) => row.remaining > 0).sort((a, b) => b.remaining - a.remaining || a.product.localeCompare(b.product));
  }, [data, pharmacyId, currentDate, pending]);
  const stock = skuStock.reduce((sum, row) => sum + row.remaining, 0);
  const needsSetup = !loading && (data.products.length === 0 || data.pharmacies.length === 0 || data.deliveryBatches.length === 0);

  return <section className="daily-home">
    {needsSetup && <section className="panel onboarding-card" aria-label="Langkah awal menyiapkan usaha">
      <div className="onboarding-head">
        <h3>Siapkan usaha Anda</h3>
        <p className="muted">{isOwner ? "Lengkapi daftar produk dan apotek sebelum mulai mencatat pengiriman atau penjualan." : "Menunggu pemilik usaha menambahkan daftar produk dan apotek terlebih dahulu."}</p>
      </div>
      <ol className="onboarding-steps">
        <li className={data.products.length > 0 ? "done" : ""}>
          <span><strong>1. Tambah produk herbal</strong><small>{data.products.length > 0 ? `${numbers.format(data.products.length)} produk siap dipakai` : "Catat nama produk, harga beli, dan harga jual"}</small></span>
          {isOwner && data.products.length === 0 && <button type="button" onClick={() => navigate("Products")}><Box aria-hidden="true" />Tambah produk</button>}
        </li>
        <li className={data.pharmacies.length > 0 ? "done" : ""}>
          <span><strong>2. Tambah apotek tujuan</strong><small>{data.pharmacies.length > 0 ? `${numbers.format(data.pharmacies.length)} apotek terdaftar` : "Masukkan nama apotek, kontak, dan nomor WhatsApp"}</small></span>
          {isOwner && data.pharmacies.length === 0 && <button type="button" className={data.products.length > 0 ? undefined : "secondary"} onClick={() => navigate("Pharmacies")}><Building2 aria-hidden="true" />Tambah apotek</button>}
        </li>
        <li className={data.deliveryBatches.length > 0 ? "done" : ""}>
          <span><strong>3. Catat pengiriman pertama</strong><small>{data.deliveryBatches.length > 0 ? "Stok konsinyasi sudah tercatat" : "Kirim stok awal ke apotek agar bisa mencatat penjualan"}</small></span>
          {data.products.length > 0 && data.pharmacies.length > 0 && data.deliveryBatches.length === 0 && <button type="button" onClick={() => openQuick("Deliveries", data.pharmacies[0].id)}><Truck aria-hidden="true" />Catat pengiriman</button>}
        </li>
      </ol>
    </section>}
    <section className="panel active-pharmacy">
      <Lookup label="Apotek" value={pharmacyId} set={setPharmacyId} options={data.pharmacies} placeholder="Pilih apotek" wrapSelected />
      {pharmacy && <>
        <dl className="active-pharmacy-summary">
          <div>
            <dt key={balance < 0 ? "credit" : "due"} className="text-swap">{balance < 0 ? "Kredit pelanggan" : "Sisa tagihan"}{pending.balancePendingCount > 0 && <span className="pending-inline-badge"> · +antrean</span>}</dt>
            <dd className={balance > 0 ? "has-debt" : undefined}><Val value={money.format(Math.abs(balance))} /></dd>
          </div>
          <div>
            <dt>Stok tercatat{pending.stockPendingCount > 0 && <span className="pending-inline-badge"> · +antrean</span>}</dt>
            <dd><Val value={`${numbers.format(stock)} unit`} /></dd>
          </div>
        </dl>
        {skuStock.length > 0 && <div key={pharmacyId} className="active-pharmacy-stock" aria-label="Stok di apotek ini">
          <span className="active-pharmacy-stock-label">Stok di apotek ini</span>
          <div className="active-pharmacy-stock-pills">
            {skuStock.slice(0, 6).map((item, idx) => <span className={`sku-pill${item.remaining <= 5 ? " low" : ""}`} style={{ "--i": idx }} key={item.product_id}><span>{item.product}</span><b>{numbers.format(item.remaining)}</b></span>)}
            {skuStock.length > 6 && <button type="button" className="text-link sku-more" onClick={() => openPharmacy(pharmacyId)}>+{numbers.format(skuStock.length - 6)} lainnya</button>}
          </div>
        </div>}
      </>}
      {recent.length > 0 && <div className="recent-pharmacies" role="group" aria-label="Apotek terakhir"><span>Terakhir</span>{recent.map((row, idx) => <button type="button" className="secondary" style={{ "--i": Math.min(idx, 7) }} key={row.id} onClick={() => {
        setPharmacyId(row.id);
        requestAnimationFrame(() => firstAction.current?.focus({ preventScroll: true }));
      }}>{row.name}</button>)}</div>}
    </section>
    <div className="daily-actions" data-ready={pharmacy && !loading ? "true" : undefined} role="group" aria-label="Catat transaksi">
      {!pharmacy && !needsSetup && <p className="muted daily-select-hint" role="status">Pilih apotek terlebih dahulu untuk mencatat transaksi.</p>}
      <button type="button" ref={firstAction} data-action="delivery" style={{ "--i": 0 }} disabled={loading || !pharmacy} onClick={() => openQuick("Deliveries", pharmacyId)}>
        <span className="daily-action-icon tone-delivery" aria-hidden="true"><Truck aria-hidden="true" /></span>
        <span className="daily-action-copy"><span>Catat pengiriman</span><small>Kirim stok baru ke apotek</small></span>
        <ChevronRight aria-hidden="true" />
      </button>
      <button type="button" data-action="sales" style={{ "--i": 1 }} disabled={loading || !pharmacy} onClick={() => openQuick("Sales", pharmacyId)}>
        <span className="daily-action-icon tone-sales" aria-hidden="true"><CircleDollarSign aria-hidden="true" /></span>
        <span className="daily-action-copy"><span>Catat penjualan</span><small>Hitung dari sisa di rak atau jumlah terjual</small></span>
        <ChevronRight aria-hidden="true" />
      </button>
      <button type="button" data-action="payment" style={{ "--i": 2 }} disabled={loading || !pharmacy} onClick={() => openQuick("Payments", pharmacyId)}>
        <span className="daily-action-icon tone-payment" aria-hidden="true"><Wallet aria-hidden="true" /></span>
        <span className="daily-action-copy"><span>Catat pembayaran</span><small>Terima setoran tagihan</small></span>
        <ChevronRight aria-hidden="true" />
      </button>
    </div>
    <div className="daily-secondary">
      <button type="button" className="secondary daily-secondary-chip" style={{ "--i": 0 }} disabled={!pharmacy} onClick={() => openPharmacy(pharmacyId)}><History aria-hidden="true" /><span>Detail apotek</span></button>
      <button type="button" className="secondary daily-secondary-chip" style={{ "--i": 1 }} data-action="return" disabled={loading || !pharmacy} onClick={() => openQuick("Returns", pharmacyId)}><RotateCcw aria-hidden="true" /><span>Catat retur</span></button>
      <button type="button" className="secondary daily-secondary-chip" style={{ "--i": 2 }} onClick={() => navigate("Collections")}><HandCoins aria-hidden="true" /><span>Tagihan</span></button>
      <button type="button" className="secondary daily-secondary-chip" style={{ "--i": 3 }} onClick={() => navigate("Inventory")}><Layers aria-hidden="true" /><span>Stok</span></button>
    </div>
  </section>;
}

export function SaveConfirmation({ notice, data, canEdit, onEdit, onClose, onQuick, businessName = "FIFA Herbal" }) {
  const [copyState, setCopyState] = useState("");
  const copyTimer = useRef(null);
  useEffect(() => () => clearTimeout(copyTimer.current), []);
  useEffect(() => { clearTimeout(copyTimer.current); setCopyState(""); }, [notice?.receipt?.code, notice?.receipt?.savedAt, notice?.text]);
  const receipt = notice.state === "saved" && !notice.awaitingRefresh ? savedReceipt(data, notice.receipt) : null;
  const delivery = receipt?.kind === "delivery";
  const pharmacy = receipt ? data.pharmacies.find((row) => row.id === receipt.pharmacyId) : null;
  const receiptMessage = useMemo(() => receipt ? formatReceiptMessage(receipt, businessName) : "", [receipt, businessName]);
  const waHref = receipt ? whatsAppUrl(pharmacy?.phone_number, receiptMessage) : "";
  const receiptLines = receipt?.lines.length > 0 && <ul className="receipt-products">{receipt.lines.map((line, index) => <li key={index} style={{ "--i": Math.min(index, 7) }}><span>{line.product}{!delivery && ` · ${numbers.format(line.quantity)} unit`}</span><b>{delivery ? `${numbers.format(line.quantity)} unit` : money.format(line.amount)}</b></li>)}</ul>;
  const savedAt = receipt?.savedAt && new Date(receipt.savedAt);
  const time = savedAt && Number.isFinite(savedAt.getTime()) ? new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(savedAt) : "";
  async function handleCopy() {
    clearTimeout(copyTimer.current);
    const ok = await copyText(receiptMessage);
    setCopyState(ok ? "copied" : "error");
    copyTimer.current = setTimeout(() => setCopyState(""), 2400);
  }
  const followups = receipt && onQuick ? (
    receipt.kind === "sale"
      ? [{ tab: "Payments", label: "Lanjut pembayaran" }, { tab: "Deliveries", label: "Lanjut pengiriman" }]
      : receipt.kind === "delivery"
        ? [{ tab: "Sales", label: "Lanjut penjualan" }]
        : [{ tab: "Deliveries", label: "Lanjut pengiriman" }]
  ) : [];

  return <section className={`save-confirmation ${notice.state}`} role="status" aria-live="polite"><div>
    <strong className="save-confirmation-status">{notice.state === "saved" ? <span className="save-check-badge" aria-hidden="true"><svg viewBox="0 0 20 20" fill="none"><circle pathLength={1} cx="10" cy="10" r="8" /><path pathLength={1} d="M6.4 10.3l2.4 2.4 4.8-5.1" /></svg></span> : <span className="save-pending-dot" aria-hidden="true" />}<span>{notice.state === "saved" ? "Tersimpan di server" : "Menunggu dikirim"}</span></strong>
    {receipt ? <><span>{delivery ? "Pengiriman" : receipt.kind === "sale" ? "Penjualan" : "Pembayaran"} · {receipt.pharmacy}</span><b className="receipt-amount">{delivery ? `${numbers.format(receipt.units)} unit dikirim` : money.format(receipt.amount)}</b>{time && <time dateTime={receipt.savedAt}>{time} WIB</time>}{delivery && receiptLines}
      <div className="receipt-quick-actions">
        <a className="button-link secondary wa-button" href={waHref} target="_blank" rel="noopener noreferrer"><MessageCircle aria-hidden="true" /><span>Kirim WA</span></a>
        <button type="button" className="secondary copy-feedback-btn" data-copied={copyState === "copied" ? "true" : undefined} onClick={handleCopy}><span key={`icon-${copyState || "idle"}`} className="icon-swap" aria-hidden="true">{copyState === "copied" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}</span><span key={`txt-${copyState || "idle"}`} className="text-swap">{copyState === "copied" ? "Tersalin" : copyState === "error" ? "Gagal menyalin" : "Salin nota"}</span></button>
        {followups.map((step) => <button type="button" className="secondary" key={step.tab} onClick={() => onQuick(step.tab, receipt.pharmacyId)}>{step.label}</button>)}
      </div>
      <details className="receipt-details"><summary>Lihat catatan</summary><dl><div><dt>Kode</dt><dd>{receipt.code}</dd></div><div><dt>Tanggal transaksi</dt><dd>{formatDisplayDate(receipt.date)}</dd></div></dl>{!delivery && receiptLines}{receipt.notes && <p>{receipt.notes}</p>}{canEdit && <button type="button" className="secondary" onClick={() => onEdit(receipt)}>Perbaiki catatan</button>}</details>
    </> : <><span>{notice.text}</span>{notice.pharmacyId && <span>{data.pharmacies.find((row) => row.id === notice.pharmacyId)?.name}</span>}</>}
  </div><button type="button" className="secondary" onClick={onClose} aria-label="Tutup status penyimpanan">Tutup</button></section>;
}

export function StockCheckPanel({ data, businessId, run, ui, fresh = true, openPharmacy }) {
  const { Table } = ui;
  const reconciliation = useMemo(() => stockReconciliation(data), [data]);
  return <section className="panel control-panel">
    {!fresh && <p className="dashboard-scope-note">Hubungkan internet dan perbarui data sebelum mencatat pemeriksaan stok.</p>}
    <div className="section-head">
      <div>
        <h3>Periksa stok fisik</h3>
        <p className="muted">{numbers.format(reconciliation.unchecked)} posisi stok belum dihitung · {numbers.format(reconciliation.issues.length)} perlu ditinjau</p>
      </div>
    </div>
    <Table headers={["Apotek", "Produk", "Tanggal", "Pemeriksaan", "Selisih / terendah (unit)"]} rows={reconciliation.issues} render={(row) => [<button type="button" className="text-link" onClick={() => openPharmacy(row.pharmacy_id)}>{row.pharmacy}</button>, row.product, formatDisplayDate(row.date), row.message, numbers.format(row.variance)]} />
    <StockCountForm data={data} businessId={businessId} run={run} ui={ui} fresh={fresh} />
  </section>;
}

export function BatchExpiryPanel({ data, ui, openPharmacy }) {
  const { Table } = ui;
  const lots = useMemo(() => lotStockRows(data), [data]);
  const nearExpiry = lots.filter((row) => row.days != null && row.days <= 90);
  const unknownUnits = lots.filter((row) => row.days == null).reduce((sum, row) => sum + row.remaining, 0);
  return <section className="panel control-panel">
    <div className="section-head">
      <div>
        <h3>Batch dan kedaluwarsa</h3>
        <p className="muted">{numbers.format(nearExpiry.length)} batch dalam 90 hari atau kedaluwarsa · Perkiraan FEFO, cocokkan dengan stok fisik.</p>
      </div>
    </div>
    {unknownUnits > 0 && <p className="dashboard-scope-note">{numbers.format(unknownUnits)} unit belum memiliki tanggal kedaluwarsa.</p>}
    <Table headers={["Apotek", "Produk", "Batch", "Kedaluwarsa", "Sisa perkiraan (unit)", "Perhatian"]} rows={lots} render={(row) => [<button type="button" className="text-link" onClick={() => openPharmacy(row.pharmacy_id)}>{data.pharmacies.find((item) => item.id === row.pharmacy_id)?.name || "—"}</button>, productName(data, row.product_id), row.lot_number || "Belum dicatat", row.expires_on ? formatDisplayDate(row.expires_on) : "Belum dicatat", row.remaining, row.status]} />
  </section>;
}

export function MonthlyReviewPanel({ data, businessId, run, ui, fresh = true, openPharmacy }) {
  return <section className="panel control-panel">
    {!fresh && <p className="dashboard-scope-note">Hubungkan internet dan perbarui data sebelum mencatat review bulanan.</p>}
    <MonthlyReview data={data} businessId={businessId} run={run} ui={ui} fresh={fresh} openPharmacy={openPharmacy} />
  </section>;
}

export function OwnerControls({ data, businessId, run, ui, fresh = true, openPharmacy }) {
  const { Table } = ui;
  const reconciliation = useMemo(() => stockReconciliation(data), [data]);
  const lots = useMemo(() => lotStockRows(data), [data]);
  const nearExpiry = lots.filter((row) => row.days != null && row.days <= 90);
  const unknownUnits = lots.filter((row) => row.days == null).reduce((sum, row) => sum + row.remaining, 0);
  return <section className="business-controls">
    {!fresh && <p className="dashboard-scope-note">Hubungkan internet dan perbarui data sebelum mencatat pemeriksaan atau review bulanan.</p>}
    <details className="panel control-disclosure"><summary><strong>Periksa stok</strong><span>{numbers.format(reconciliation.issues.length)} perlu ditinjau</span></summary>
      <p>{numbers.format(reconciliation.unchecked)} posisi stok belum dihitung secara fisik.</p>
      <Table headers={["Apotek", "Produk", "Tanggal", "Pemeriksaan", "Selisih / terendah (unit)"]} rows={reconciliation.issues} render={(row) => [<button type="button" className="text-link" onClick={() => openPharmacy(row.pharmacy_id)}>{row.pharmacy}</button>, row.product, formatDisplayDate(row.date), row.message, numbers.format(row.variance)]} />
      <StockCountForm data={data} businessId={businessId} run={run} ui={ui} fresh={fresh} />
    </details>
    <details className="panel control-disclosure"><summary><strong>Review bulanan</strong></summary><MonthlyReview data={data} businessId={businessId} run={run} ui={ui} fresh={fresh} openPharmacy={openPharmacy} /></details>
    <details className="panel control-disclosure"><summary><strong>Batch dan kedaluwarsa</strong><span>{numbers.format(nearExpiry.length)} batch dalam 90 hari atau kedaluwarsa</span></summary>
      <p>Perkiraan sisa stok memakai tanggal kedaluwarsa terdekat lebih dulu. Cocokkan dengan stok fisik.</p>
      {unknownUnits > 0 && <p className="dashboard-scope-note">{numbers.format(unknownUnits)} unit belum memiliki tanggal kedaluwarsa.</p>}
      <Table headers={["Apotek", "Produk", "Batch", "Kedaluwarsa", "Sisa perkiraan (unit)", "Perhatian"]} rows={lots} render={(row) => [<button type="button" className="text-link" onClick={() => openPharmacy(row.pharmacy_id)}>{data.pharmacies.find((item) => item.id === row.pharmacy_id)?.name || "—"}</button>, productName(data, row.product_id), row.lot_number || "Belum dicatat", row.expires_on ? formatDisplayDate(row.expires_on) : "Belum dicatat", row.remaining, row.status]} />
    </details>
  </section>;
}

function StockCountForm({ data, businessId, run, ui, fresh }) {
  const { Lookup, Field, FormGrid, Actions, useFormDraft, newRequestId } = ui;
  const [form, setForm, reset] = useFormDraft("stock-count", () => ({ request_id: newRequestId(), date: today(), pharmacy_id: "", product_id: "", quantity_counted: "", notes: "" }));
  const expectedStock = useMemo(() => {
    if (!form.pharmacy_id || !form.product_id || !form.date) return null;
    return pharmacyStock(data, form.pharmacy_id, form.date).get(form.product_id) || 0;
  }, [data, form.pharmacy_id, form.product_id, form.date]);
  const hasCount = form.quantity_counted !== "" && form.quantity_counted != null;
  const variance = expectedStock != null && hasCount ? Number(form.quantity_counted) - expectedStock : null;
  return <FormGrid onSubmit={async () => { if (!fresh) return { ok: false, error: new Error("Perbarui koneksi dan data sebelum menyimpan pemeriksaan.") }; const result = await run(() => saveBusinessCheck("stock_count", form, businessId), "Hasil hitung fisik tersimpan."); if (result.ok) reset(); return result; }}>
    <h4 className="wide">Catat hasil hitung fisik</h4><Field label="Tanggal hitung" type="date" value={form.date} set={(date) => setForm({ ...form, date })} max={today()} required />
    <Lookup label="Apotek" value={form.pharmacy_id} set={(pharmacy_id) => setForm({ ...form, pharmacy_id })} options={data.pharmacies} required /><Lookup label="Produk" value={form.product_id} set={(product_id) => setForm({ ...form, product_id })} options={data.products} required />
    <Field label="Jumlah fisik (unit)" type="number" min="0" max="2147483647" hint={expectedStock != null ? `Tercatat di sistem: ${numbers.format(expectedStock)} unit` : undefined} value={form.quantity_counted} set={(quantity_counted) => setForm({ ...form, quantity_counted })} required />
    {variance != null && <div className={`wide payment-preview${variance !== 0 ? " warning" : ""}`} role="status"><span key={variance === 0 ? "match" : variance > 0 ? "over" : "under"} className="text-swap">{variance === 0 ? "Cocok dengan catatan sistem" : variance > 0 ? "Lebih banyak dari catatan sistem" : "Lebih sedikit dari catatan sistem"}</span><strong key={variance} className="text-swap">{variance === 0 ? "Selisih 0 unit" : `${variance > 0 ? "+" : ""}${numbers.format(variance)} unit`}</strong></div>}
    <Field label="Catatan pemeriksaan" value={form.notes} set={(notes) => setForm({ ...form, notes })} wide textarea />
    {fresh ? <Actions actionLabel="Simpan hasil hitung" /> : <p className="form-hint wide">Perbarui data terlebih dahulu.</p>}
  </FormGrid>;
}

function MonthlyReview({ data, businessId, run, ui, fresh, openPharmacy }) {
  const { Field, FormGrid, Actions, useFormDraft, newRequestId, AnimatedValue } = ui;
  const Val = AnimatedValue || PlainValue;
  const [month, setMonth] = useState(() => { const [year, value] = today().slice(0, 7).split("-").map(Number); return new Date(Date.UTC(year, value - 2, 1)).toISOString().slice(0, 7); });
  const [checks, setChecks] = useState({ costs: false, expenses: false, stock: false });
  const [hash, setHash] = useState("");
  const [hashError, setHashError] = useState("");
  const priorHash = useRef("");
  const [form, setForm, reset] = useFormDraft("monthly-review", () => ({ request_id: newRequestId(), notes: "" }), month);
  const quality = useMemo(() => monthlyReviewChecks(data, month), [data, month]);
  const review = data.monthlyReviews?.find((row) => row.month?.startsWith(month));
  useEffect(() => {
    let active = true;
    setHash(""); setHashError("");
    reviewSourceHash(data, month).then((value) => { if (active) { if (priorHash.current !== `${month}:${value}`) setChecks({ costs: false, expenses: false, stock: false }); priorHash.current = `${month}:${value}`; setHash(value); } }).catch(() => { if (active) setHashError("Pemeriksaan sumber gagal. Perbarui halaman sebelum melakukan review."); });
    return () => { active = false; };
  }, [data, month]);
  const totals = quality.totals;
  const reviewStatus = !hash ? (hashError || "Memeriksa sumber data…") : !review ? "Belum direview pemilik." : review.source_hash === hash ? "Sudah direview. Sumber data masih sesuai." : "Data berubah setelah review. Periksa dan review ulang.";
  return <><Field label="Bulan yang diperiksa" type="month" value={month} set={(value) => { if (/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) setMonth(value); }} required />
    <p key={reviewStatus} className={`review-status-text text-swap${!hash && !hashError ? " status-checking" : ""}`} role="status">{reviewStatus}</p>
    <dl className="review-totals"><div><dt>Penjualan</dt><dd><Val value={money.format(totals.omzet)} /></dd></div><div><dt>HPP</dt><dd><Val value={money.format(totals.modal_sold)} /></dd></div><div><dt>Kerugian stok</dt><dd><Val value={money.format(totals.stock_loss)} /></dd></div><div><dt>Pengeluaran</dt><dd><Val value={money.format(totals.expenses)} /></dd></div><div><dt>Keuntungan tercatat</dt><dd><Val value={money.format(totals.profit)} /></dd></div></dl>
    <p className="dashboard-scope-note">{quality.expenseCount ? `${quality.expenseCount} catatan pengeluaran ditemukan.` : "Belum ada pengeluaran tercatat. Angka nol belum berarti semua biaya sudah diperiksa."} {quality.costsToCheck.length} baris transaksi memiliki harga beli nol atau belum tercatat. {quality.stock.issues.length} perbedaan / riwayat stok perlu ditinjau.</p>
    {(quality.costsToCheck.length > 0 || quality.stock.issues.length > 0) && <details className="review-drilldown">
      <summary className="dashboard-chart-summary"><span>Lihat rincian yang perlu diperiksa ({numbers.format(quality.costsToCheck.length + quality.stock.issues.length)})</span></summary>
      <div className="review-drilldown-body">
        {quality.costsToCheck.length > 0 && <div>
          <h4>Harga beli nol / belum tercatat</h4>
          <ul className="review-issue-list">{quality.costsToCheck.slice(0, 15).map((row, idx) => <li key={row.id || idx}><span>{formatDisplayDate(row.date)} · {productName(data, row.product_id)}</span>{openPharmacy && row.pharmacy_id ? <button type="button" className="text-link" onClick={() => openPharmacy(row.pharmacy_id)}>{pharmacyName(data, row.pharmacy_id)}</button> : <span>{pharmacyName(data, row.pharmacy_id)}</span>}</li>)}</ul>
        </div>}
        {quality.stock.issues.length > 0 && <div>
          <h4>Perbedaan / riwayat stok</h4>
          <ul className="review-issue-list">{quality.stock.issues.slice(0, 15).map((row, idx) => <li key={`${row.pharmacy_id}:${row.product_id}:${idx}`}><span>{row.product} · {row.message} ({numbers.format(row.variance)} unit)</span>{openPharmacy ? <button type="button" className="text-link" onClick={() => openPharmacy(row.pharmacy_id)}>{row.pharmacy}</button> : <span>{row.pharmacy}</span>}</li>)}</ul>
        </div>}
      </div>
    </details>}
    <FormGrid onSubmit={async () => {
      if (!hash || !Object.values(checks).every(Boolean) || quality.ongoing || !fresh) return { ok: false, error: new Error("Periksa bulan yang sudah selesai dan konfirmasikan ketiga pemeriksaan.") };
      const result = await run(() => saveBusinessCheck("monthly_review", { ...form, month, source_hash: hash, checks, summary: totals }, businessId), "Review bulanan tersimpan.");
      if (result.ok) { reset(); setChecks({ costs: false, expenses: false, stock: false }); } return result;
    }}>
      <div className="wide review-checks">{[["costs", "Harga beli, HPP, dan harga nol sudah diperiksa"], ["expenses", "Seluruh pengeluaran sudah dicatat, atau nihil biaya sudah dikonfirmasi"], ["stock", "Stok dan catatan perbedaan sudah ditinjau"]].map(([key, label]) => <label key={key}><input type="checkbox" name={`review-${key}`} checked={checks[key]} onChange={(event) => setChecks({ ...checks, [key]: event.target.checked })} required />{label}</label>)}</div>
      <Field label="Catatan review / penjelasan perbedaan" value={form.notes} set={(notes) => setForm({ ...form, notes })} required={quality.costsToCheck.length > 0 || quality.stock.issues.length > 0} wide textarea />
      {quality.ongoing ? <p className="wide">Bulan ini belum selesai. Pilih bulan sebelumnya.</p> : fresh && hash ? <Actions actionLabel="Tandai sudah direview" /> : <p className="wide">Tunggu sumber selesai diperiksa dan perbarui koneksi.</p>}
    </FormGrid>
  </>;
}

export function CollectionsPage({ data, businessId, run, ui, openQuick, businessName = "FIFA Herbal", fresh = true, quickActionKey = 0, quickRepair = null, onQuickDone }) {
  const { Table, Lookup } = ui;
  const [selected, setSelected] = useState("");
  const [repair, setRepair] = useState(null);
  const statementRef = useRef(null);
  const rows = useMemo(() => collectionRows(data), [data]);
  const statement = useMemo(() => selected ? pharmacyStatement(data, selected) : null, [data, selected]);
  const followup = data.pharmacyFollowups?.find((row) => row.pharmacy_id === selected);
  useEffect(() => {
    if (!quickActionKey || !quickRepair?.form?.pharmacy_id) return;
    setSelected(quickRepair.form.pharmacy_id);
    setRepair(quickRepair);
    requestAnimationFrame(() => statementRef.current?.scrollIntoView?.({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" }));
  }, [quickActionKey]);
  function selectPharmacy(pharmacyId, shouldScroll = false) {
    setSelected(pharmacyId);
    if (repair && repair.form.pharmacy_id !== pharmacyId) setRepair(null);
    if (shouldScroll) {
      requestAnimationFrame(() => statementRef.current?.scrollIntoView?.({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" }));
    }
  }
  return <section className="collections-page">
    <div className="crud-toolbar collections-toolbar">
      <div className="filters"><Lookup label="Cari apotek" value={selected} set={(id) => selectPharmacy(id, false)} options={data.pharmacies} placeholder="Nama atau kode apotek" /></div>
      {statement?.pharmacy && <button type="button" onClick={() => openQuick("Payments", selected)}>Catat pembayaran</button>}
    </div>
    <div ref={statementRef}>
      {statement?.pharmacy && <div key={selected} className="statement-stage">
        <FollowupForm key={repair ? `repair:${repair.form.request_id}` : selected} pharmacyId={selected} followup={followup} repair={repair?.form?.pharmacy_id === selected ? repair : null} businessId={businessId} run={run} ui={ui} onSaved={() => { setRepair(null); onQuickDone?.(); }} />
        <PharmacyStatement statement={statement} businessName={businessName} followup={followup} ui={ui} />
      </div>}
    </div>
    <Table className="collections-table" headers={["Apotek", "Tagihan (Rp)", "Umur", "Kredit (Rp)", "Hubungi lagi", "Jatuh tempo disepakati", "Tindakan"]} rows={rows} render={(row) => [
      <span className="collection-pharmacy-cell">
        <strong>{row.pharmacy}</strong>
        {row.agreedDue && <span className="aging-badge urgent">Jatuh tempo lewat</span>}
      </span>,
      money.format(row.outstanding),
      row.agingDays != null ? <span className={`aging-badge${row.agingDays >= 30 ? " urgent" : row.agingDays >= 14 ? " warm" : ""}`}>{numbers.format(row.agingDays)} hr</span> : "—",
      money.format(row.credit),
      row.followup?.next_followup ? formatDisplayDate(row.followup.next_followup) : "Belum dijadwalkan",
      row.followup?.due_date ? formatDisplayDate(row.followup.due_date) : "Belum disepakati",
      <button type="button" className={row.agreedDue || row.followupDue ? "secondary collection-due" : "secondary"} onClick={() => selectPharmacy(row.pharmacy_id, true)} aria-label={`Buka tagihan ${row.pharmacy}`}>{row.agreedDue ? "Jatuh tempo" : row.followupDue ? "Perlu dihubungi" : "Lihat rincian"}</button>,
    ]} />
  </section>;
}

function FollowupForm({ pharmacyId, followup, repair = null, businessId, run, ui, onSaved }) {
  const { Field, FormGrid, Actions, useFormDraft, newRequestId } = ui;
  const draftId = repair ? `repair:${repair.form.request_id}` : pharmacyId;
  const [form, setForm, reset] = useFormDraft("followup", () => repair?.form || ({ request_id: newRequestId(), pharmacy_id: pharmacyId, next_followup: followup?.next_followup || "", due_date: followup?.due_date || "", notes: followup?.notes || "" }), draftId);
  const dirtyRef = useRef(false);
  const syncedVersionRef = useRef(followup?.updated_at || "");
  function editField(patch) {
    dirtyRef.current = true;
    setForm({ ...form, ...patch });
  }
  useEffect(() => {
    const version = followup?.updated_at || "";
    if (repair || dirtyRef.current || version === syncedVersionRef.current) return;
    syncedVersionRef.current = version;
    reset();
  }, [followup?.updated_at, repair]);
  return <details className="panel control-disclosure" open={Boolean(repair)}><summary><strong>{repair ? "Perbaiki jadwal penagihan" : "Jadwal penagihan dan catatan"}</strong></summary><FormGrid onSubmit={async () => { const result = await run(() => saveBusinessCheck("followup", form, businessId, Boolean(repair)), "Jadwal tindak lanjut tersimpan."); if (result.ok) { dirtyRef.current = false; reset(); onSaved?.(); } return result; }}>
    <Field label="Hubungi lagi tanggal" type="date" value={form.next_followup} set={(next_followup) => editField({ next_followup })} /><Field label="Jatuh tempo yang disepakati dengan apotek" type="date" value={form.due_date} set={(due_date) => editField({ due_date })} hint="Isi hanya jika tanggalnya memang sudah disepakati." />
    <Field label="Catatan tindak lanjut" value={form.notes} set={(notes) => editField({ notes })} wide textarea /><Actions actionLabel={repair ? "Kirim ulang jadwal" : "Simpan jadwal"} />
  </FormGrid></details>;
}

function PharmacyStatement({ statement, businessName, followup, ui }) {
  const { Table, downloadFile, AnimatedValue } = ui;
  const Val = AnimatedValue || PlainValue;
  const [copyState, setCopyState] = useState("");
  const copyTimer = useRef(null);
  useEffect(() => () => clearTimeout(copyTimer.current), []);
  useEffect(() => { clearTimeout(copyTimer.current); setCopyState(""); }, [statement.pharmacy.id, statement.asOf]);
  const waMessage = useMemo(() => formatStatementMessage(statement, businessName, followup), [statement, businessName, followup]);
  const waHref = whatsAppUrl(statement.pharmacy.phone_number, waMessage);
  const waDigits = normalizeWhatsAppPhone(statement.pharmacy.phone_number);
  const mapsHref = googleMapsUrl(statement.pharmacy.address);

  function download() {
    downloadFile(`ringkasan-tagihan-${statement.pharmacy.id}-${statement.asOf}.csv`, serializeCsv([[businessName], [statement.pharmacy.name, "Sampai tanggal", statement.asOf], ["Tanggal", "Referensi", "Jenis", "Penjualan (Rp)", "Pembayaran (Rp)", "Saldo (Rp)"], ...statement.rows.map((row) => [row.date, row.ref, row.type, row.debit, row.credit, row.balance])]), "text/csv;charset=utf-8;");
  }
  function print() {
    const previousTitle = document.title;
    const cleanup = () => {
      document.body.classList.remove("printing-statement");
      document.title = previousTitle;
    };
    document.title = `Tagihan ${statement.pharmacy.name} — ${businessName || "FIFA Herbal"}`;
    document.body.classList.add("printing-statement");
    window.addEventListener("afterprint", cleanup, { once: true });
    try { window.print(); } catch (error) { cleanup(); throw error; }
  }
  async function handleCopy() {
    clearTimeout(copyTimer.current);
    const ok = await copyText(waMessage);
    setCopyState(ok ? "copied" : "error");
    copyTimer.current = setTimeout(() => setCopyState(""), 2400);
  }
  return <section id="pharmacy-statement" className="panel pharmacy-statement">
    <h3>{businessName} · Ringkasan tagihan</h3>
    <h4>{statement.pharmacy.name}</h4>
    <p>
      {statement.pharmacy.address ? <>{statement.pharmacy.address}{mapsHref && <span className="no-print"> · <a className="inline-contact-link" href={mapsHref} target="_blank" rel="noopener noreferrer"><MapPin aria-hidden="true" />Peta</a></span>}<br /></> : null}
      {statement.pharmacy.phone_number ? <><a className="inline-contact-link" href={`tel:${statement.pharmacy.phone_number.replace(/\s+/g, "")}`}><Phone className="no-print" aria-hidden="true" />{statement.pharmacy.phone_number}</a>{waDigits ? <span className="no-print"> · WhatsApp tersedia</span> : ""}<br /></> : null}
      Sampai {formatDisplayDate(statement.asOf)}
    </p>
    <dl className="statement-balances"><div><dt>Tagihan belum dibayar</dt><dd className={statement.outstanding > 0 ? "has-debt" : undefined}><Val value={money.format(statement.outstanding)} /></dd></div><div><dt>Kredit pelanggan</dt><dd><Val value={money.format(statement.credit)} /></dd></div></dl>
    <div className="workspace-actions statement-actions">
      <a className="button-link wa-button-primary" href={waHref} target="_blank" rel="noopener noreferrer"><MessageCircle aria-hidden="true" /><span>Kirim WhatsApp</span></a>
      <button type="button" className="secondary copy-feedback-btn" data-copied={copyState === "copied" ? "true" : undefined} onClick={handleCopy}><span key={`icon-${copyState || "idle"}`} className="icon-swap" aria-hidden="true">{copyState === "copied" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}</span><span key={`txt-${copyState || "idle"}`} className="text-swap">{copyState === "copied" ? "Tersalin" : copyState === "error" ? "Gagal menyalin" : "Salin tagihan"}</span></button>
      <button type="button" className="secondary" onClick={print}>Cetak / simpan PDF</button>
      <button type="button" className="secondary" onClick={download}>Unduh CSV</button>
    </div>
    <Table paginate={false} headers={["Tanggal", "Referensi", "Jenis", "Penjualan (Rp)", "Pembayaran (Rp)", "Saldo (Rp)"]} rows={statement.rows} render={(row) => [formatDisplayDate(row.date), row.ref, row.type, money.format(row.debit), money.format(row.credit), money.format(row.balance)]} />
  </section>;
}
