import React, { useEffect, useMemo, useRef, useState } from "react";
import { CircleDollarSign, Wallet, Truck, ChevronRight, History, HandCoins, Layers } from "lucide-react";
import { formatDisplayDate } from "./locale.js";
import { today, balanceReportRows, stockReportRows, productName, stockSpendingLimit } from "./reports.js";
import { dashboardMonthLabel } from "./DashboardCharts.jsx";
import { stockReconciliation, monthlyReviewChecks, reviewSourceHash, collectionRows, pharmacyStatement, lotStockRows } from "./operations.js";
import { saveBusinessCheck } from "./data.js";
import { serializeCsv } from "./csv.js";
import { savedReceipt } from "./dailyWorkflow.js";

const money = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
const numbers = new Intl.NumberFormat("id-ID");

function installmentAmount(rawValue) {
  const value = rawValue.trim().replace(/^Rp\s*/i, "");
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+|\d{1,3}(?:,\d{3})+)$/.test(value)) return NaN;
  return Number(value.replace(/[.,]/g, ""));
}

function validInstallment(value) {
  return Number.isSafeInteger(value?.amount) && value.amount >= 0
    && (value.endMonth === "" || /^\d{4}-(0[1-9]|1[0-2])$/.test(value.endMonth));
}

export function StockSpendingLimit({ data, scope, ready }) {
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
    <h3>{installment ? "Perkiraan batas bayar stok" : "Batas bayar stok sebelum cicilan"}</h3>
    <p className="muted stock-limit-period">{dashboardMonthLabel(month)} · Seluruh usaha</p>
    <div className="stock-limit-result" role="status">{estimate
      ? <strong>{money.format(estimate.limit)}</strong>
      : <span className="muted">{ready ? "Belum ada riwayat setoran bulanan." : "Riwayat kas belum tersedia."}</span>}
    </div>
    {estimate && <p className="muted">Mencakup seluruh pembayaran stok, termasuk tagihan pemasok. Cek saldo sebelum membayar.</p>}
    <div className="stock-limit-actions">
      {estimate && <details>
        <summary className="dashboard-chart-summary"><span>Dasar hitung</span></summary>
        <p className="muted">Sejak {dashboardMonthLabel(estimate.firstMonth)} hingga {dashboardMonthLabel(estimate.lastMonth)}. Rata-rata setoran bulanan dikurangi pengeluaran bulanan tertinggi{installment ? " dan cicilan yang jatuh tempo bulan ini" : ""}.</p>
      </details>}
      {storageKey && <details ref={installmentDetails}>
        <summary className="dashboard-chart-summary"><span>{installment ? "Ubah cicilan" : "Atur cicilan"}</span></summary>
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

export function DailyHome({ data, pharmacyId, setPharmacyId, recentIds = [], openQuick, openPharmacy, navigate, ui, loading = false }) {
  const { Lookup } = ui;
  const firstAction = useRef(null);
  const pharmacy = data.pharmacies.find((row) => row.id === pharmacyId);
  const recent = recentIds.filter((id) => id !== pharmacyId).map((id) => data.pharmacies.find((row) => row.id === id)).filter(Boolean);
  const balance = useMemo(() => balanceReportRows(data, { pharmacyId, endDate: today() }).find((row) => row.pharmacy_id === pharmacyId)?.balance || 0, [data, pharmacyId]);
  const stock = useMemo(() => pharmacyId ? stockReportRows(data, { pharmacyId, endDate: today() }).reduce((sum, row) => sum + Math.max(0, row.remaining), 0) : 0, [data, pharmacyId]);
  return <section className="daily-home">
    <section className="panel active-pharmacy">
      <Lookup label="Apotek" value={pharmacyId} set={setPharmacyId} options={data.pharmacies} placeholder="Pilih apotek" wrapSelected />
      {pharmacy && <dl className="active-pharmacy-summary"><div><dt>{balance < 0 ? "Kredit pelanggan" : "Sisa tagihan"}</dt><dd className={balance > 0 ? "has-debt" : undefined}>{money.format(Math.abs(balance))}</dd></div><div><dt>Stok tercatat</dt><dd>{numbers.format(stock)} unit</dd></div></dl>}
      {recent.length > 0 && <div className="recent-pharmacies" role="group" aria-label="Apotek terakhir"><span>Terakhir</span>{recent.map((row) => <button type="button" className="secondary" key={row.id} onClick={() => {
        setPharmacyId(row.id);
        requestAnimationFrame(() => firstAction.current?.focus({ preventScroll: true }));
      }}>{row.name}</button>)}</div>}
    </section>
    <div className="daily-actions" role="group" aria-label="Catat transaksi">
      <button type="button" ref={firstAction} disabled={loading || !pharmacy} onClick={() => openQuick("Deliveries", pharmacyId)}>
        <span className="daily-action-icon tone-delivery" aria-hidden="true"><Truck aria-hidden="true" /></span>
        <span className="daily-action-copy"><span>Catat pengiriman</span><small>Kirim stok baru ke apotek</small></span>
        <ChevronRight aria-hidden="true" />
      </button>
      <button type="button" disabled={loading || !pharmacy} onClick={() => openQuick("Sales", pharmacyId)}>
        <span className="daily-action-icon tone-sales" aria-hidden="true"><CircleDollarSign aria-hidden="true" /></span>
        <span className="daily-action-copy"><span>Catat penjualan</span><small>Laporan unit terjual</small></span>
        <ChevronRight aria-hidden="true" />
      </button>
      <button type="button" disabled={loading || !pharmacy} onClick={() => openQuick("Payments", pharmacyId)}>
        <span className="daily-action-icon tone-payment" aria-hidden="true"><Wallet aria-hidden="true" /></span>
        <span className="daily-action-copy"><span>Catat pembayaran</span><small>Terima setoran tagihan</small></span>
        <ChevronRight aria-hidden="true" />
      </button>
    </div>
    <div className="daily-secondary">
      <button type="button" className="secondary daily-secondary-chip" disabled={!pharmacy} onClick={() => openPharmacy(pharmacyId)}><History aria-hidden="true" /><span>Riwayat apotek</span></button>
      <button type="button" className="secondary daily-secondary-chip" onClick={() => navigate("Collections")}><HandCoins aria-hidden="true" /><span>Tagihan</span></button>
      <button type="button" className="secondary daily-secondary-chip" onClick={() => navigate("Inventory")}><Layers aria-hidden="true" /><span>Stok</span></button>
    </div>
  </section>;
}

export function SaveConfirmation({ notice, data, canEdit, onEdit, onClose }) {
  const receipt = notice.state === "saved" && !notice.awaitingRefresh ? savedReceipt(data, notice.receipt) : null;
  const delivery = receipt?.kind === "delivery";
  const receiptLines = receipt?.lines.length > 0 && <ul className="receipt-products">{receipt.lines.map((line, index) => <li key={index}><span>{line.product}{!delivery && ` · ${numbers.format(line.quantity)} unit`}</span><b>{delivery ? `${numbers.format(line.quantity)} unit` : money.format(line.amount)}</b></li>)}</ul>;
  const savedAt = receipt?.savedAt && new Date(receipt.savedAt);
  const time = savedAt && Number.isFinite(savedAt.getTime()) ? new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(savedAt) : "";
  return <section className={`save-confirmation ${notice.state}`} role="status" aria-live="polite"><div>
    <strong>{notice.state === "saved" ? "Tersimpan di server" : "Menunggu dikirim"}</strong>
    {receipt ? <><span>{delivery ? "Pengiriman" : receipt.kind === "sale" ? "Penjualan" : "Pembayaran"} · {receipt.pharmacy}</span><b className="receipt-amount">{delivery ? `${numbers.format(receipt.units)} unit dikirim` : money.format(receipt.amount)}</b>{time && <time dateTime={receipt.savedAt}>{time} WIB</time>}{delivery && receiptLines}
      <details className="receipt-details"><summary>Lihat catatan</summary><dl><div><dt>Kode</dt><dd>{receipt.code}</dd></div><div><dt>Tanggal transaksi</dt><dd>{formatDisplayDate(receipt.date)}</dd></div></dl>{!delivery && receiptLines}{receipt.notes && <p>{receipt.notes}</p>}{canEdit && <button type="button" className="secondary" onClick={() => onEdit(receipt)}>Perbaiki catatan</button>}</details>
    </> : <><span>{notice.text}</span>{notice.pharmacyId && <span>{data.pharmacies.find((row) => row.id === notice.pharmacyId)?.name}</span>}</>}
  </div><button type="button" className="secondary" onClick={onClose} aria-label="Tutup status penyimpanan">Tutup</button></section>;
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
    <details className="panel control-disclosure"><summary><strong>Review bulanan</strong></summary><MonthlyReview data={data} businessId={businessId} run={run} ui={ui} fresh={fresh} /></details>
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
  return <FormGrid onSubmit={async () => { if (!fresh) return { ok: false, error: new Error("Perbarui koneksi dan data sebelum menyimpan pemeriksaan.") }; const result = await run(() => saveBusinessCheck("stock_count", form, businessId), "Hasil hitung fisik tersimpan."); if (result.ok) reset(); return result; }}>
    <h4 className="wide">Catat hasil hitung fisik</h4><Field label="Tanggal hitung" type="date" value={form.date} set={(date) => setForm({ ...form, date })} max={today()} required />
    <Lookup label="Apotek" value={form.pharmacy_id} set={(pharmacy_id) => setForm({ ...form, pharmacy_id })} options={data.pharmacies} required /><Lookup label="Produk" value={form.product_id} set={(product_id) => setForm({ ...form, product_id })} options={data.products} required />
    <Field label="Jumlah fisik (unit)" type="number" min="0" max="2147483647" value={form.quantity_counted} set={(quantity_counted) => setForm({ ...form, quantity_counted })} required /><Field label="Catatan pemeriksaan" value={form.notes} set={(notes) => setForm({ ...form, notes })} wide textarea />
    {fresh ? <Actions actionLabel="Simpan hasil hitung" /> : <p className="form-hint wide">Perbarui data terlebih dahulu.</p>}
  </FormGrid>;
}

function MonthlyReview({ data, businessId, run, ui, fresh }) {
  const { Field, FormGrid, Actions, useFormDraft, newRequestId } = ui;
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
  return <><Field label="Bulan yang diperiksa" type="month" value={month} set={(value) => { if (/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) setMonth(value); }} required />
    <p role="status">{!hash ? (hashError || "Memeriksa sumber data…") : !review ? "Belum direview pemilik." : review.source_hash === hash ? "Sudah direview. Sumber data masih sesuai." : "Data berubah setelah review. Periksa dan review ulang."}</p>
    <dl className="review-totals"><div><dt>Penjualan</dt><dd>{money.format(totals.omzet)}</dd></div><div><dt>HPP</dt><dd>{money.format(totals.modal_sold)}</dd></div><div><dt>Kerugian stok</dt><dd>{money.format(totals.stock_loss)}</dd></div><div><dt>Pengeluaran</dt><dd>{money.format(totals.expenses)}</dd></div><div><dt>Keuntungan tercatat</dt><dd>{money.format(totals.profit)}</dd></div></dl>
    <p className="dashboard-scope-note">{quality.expenseCount ? `${quality.expenseCount} catatan pengeluaran ditemukan.` : "Belum ada pengeluaran tercatat. Angka nol belum berarti semua biaya sudah diperiksa."} {quality.costsToCheck.length} baris transaksi memiliki harga beli nol atau belum tercatat. {quality.stock.issues.length} perbedaan / riwayat stok perlu ditinjau.</p>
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

export function CollectionsPage({ data, businessId, run, ui, openQuick, businessName = "FIFA Herbal", fresh = true }) {
  const { Table, Lookup } = ui;
  const [selected, setSelected] = useState("");
  const rows = useMemo(() => collectionRows(data), [data]);
  const statement = useMemo(() => selected ? pharmacyStatement(data, selected) : null, [data, selected]);
  const followup = data.pharmacyFollowups?.find((row) => row.pharmacy_id === selected);
  return <section className="collections-page">
    <div className="crud-toolbar collections-toolbar">
      <div className="filters"><Lookup label="Cari apotek" value={selected} set={setSelected} options={data.pharmacies} placeholder="Nama atau kode apotek" /></div>
      {statement?.pharmacy && <button type="button" onClick={() => openQuick("Payments", selected)}>Catat pembayaran</button>}
    </div>
    {statement?.pharmacy && <>
      <FollowupForm key={selected + (followup?.updated_at || "")} pharmacyId={selected} followup={followup} businessId={businessId} run={run} ui={ui} fresh={fresh} />
      <PharmacyStatement statement={statement} businessName={businessName} ui={ui} />
    </>}
    <Table className="collections-table" headers={["Apotek", "Tagihan (Rp)", "Kredit (Rp)", "Hubungi lagi", "Jatuh tempo disepakati", "Tindakan"]} rows={rows} render={(row) => [row.pharmacy, money.format(row.outstanding), money.format(row.credit), row.followup?.next_followup ? formatDisplayDate(row.followup.next_followup) : "Belum dijadwalkan", row.followup?.due_date ? formatDisplayDate(row.followup.due_date) : "Belum disepakati", <button type="button" className={row.followupDue ? "secondary collection-due" : "secondary"} onClick={() => setSelected(row.pharmacy_id)} aria-label={`Buka tagihan ${row.pharmacy}`}>{row.followupDue ? "Perlu dihubungi" : "Lihat rincian"}</button>]} />
  </section>;
}

function FollowupForm({ pharmacyId, followup, businessId, run, ui, fresh }) {
  const { Field, FormGrid, Actions, useFormDraft, newRequestId } = ui;
  const [form, setForm, reset] = useFormDraft("followup", () => ({ request_id: newRequestId(), pharmacy_id: pharmacyId, next_followup: followup?.next_followup || "", due_date: followup?.due_date || "", notes: followup?.notes || "" }), pharmacyId);
  return <details className="panel control-disclosure"><summary><strong>Jadwal penagihan dan catatan</strong></summary><FormGrid onSubmit={async () => { if (!fresh) return { ok: false, error: new Error("Perbarui koneksi sebelum menyimpan jadwal.") }; const result = await run(() => saveBusinessCheck("followup", form, businessId), "Jadwal tindak lanjut tersimpan."); if (result.ok) reset(); return result; }}>
    <Field label="Hubungi lagi tanggal" type="date" value={form.next_followup} set={(next_followup) => setForm({ ...form, next_followup })} /><Field label="Jatuh tempo yang disepakati dengan apotek" type="date" value={form.due_date} set={(due_date) => setForm({ ...form, due_date })} hint="Isi hanya jika tanggalnya memang sudah disepakati." />
    <Field label="Catatan tindak lanjut" value={form.notes} set={(notes) => setForm({ ...form, notes })} wide textarea />{fresh ? <Actions actionLabel="Simpan jadwal" /> : <p className="wide">Perbarui koneksi untuk menyimpan jadwal.</p>}
  </FormGrid></details>;
}

function PharmacyStatement({ statement, businessName, ui }) {
  const { Table, downloadFile } = ui;
  function download() {
    downloadFile(`ringkasan-tagihan-${statement.pharmacy.id}-${statement.asOf}.csv`, serializeCsv([[businessName], [statement.pharmacy.name, "Sampai tanggal", statement.asOf], ["Tanggal", "Referensi", "Jenis", "Penjualan (Rp)", "Pembayaran (Rp)", "Saldo (Rp)"], ...statement.rows.map((row) => [row.date, row.ref, row.type, row.debit, row.credit, row.balance])]), "text/csv;charset=utf-8;");
  }
  function print() {
    const cleanup = () => document.body.classList.remove("printing-statement");
    document.body.classList.add("printing-statement");
    window.addEventListener("afterprint", cleanup, { once: true });
    try { window.print(); } catch (error) { cleanup(); throw error; }
  }
  return <section id="pharmacy-statement" className="panel pharmacy-statement"><h3>{businessName} · Ringkasan tagihan</h3><h4>{statement.pharmacy.name}</h4><p>{statement.pharmacy.address || ""}<br />Sampai {formatDisplayDate(statement.asOf)}</p>
    <dl className="statement-balances"><div><dt>Tagihan belum dibayar</dt><dd className={statement.outstanding > 0 ? "has-debt" : undefined}>{money.format(statement.outstanding)}</dd></div><div><dt>Kredit pelanggan</dt><dd>{money.format(statement.credit)}</dd></div></dl>
    <div className="workspace-actions statement-actions"><button type="button" onClick={print}>Cetak / simpan PDF</button><button type="button" className="secondary" onClick={download}>Unduh CSV</button></div>
    <Table paginate={false} headers={["Tanggal", "Referensi", "Jenis", "Penjualan (Rp)", "Pembayaran (Rp)", "Saldo (Rp)"]} rows={statement.rows} render={(row) => [formatDisplayDate(row.date), row.ref, row.type, money.format(row.debit), money.format(row.credit), money.format(row.balance)]} />
  </section>;
}
