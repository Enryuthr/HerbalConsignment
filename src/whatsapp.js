import { formatDisplayDate, dashboardMonthLabel } from "./locale.js";

const money = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
const numbers = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });

function sanitizeBoldSpan(value) {
  return String(value || "").replace(/[*_~`]+/g, "").replace(/\s+/g, " ").trim();
}

export function normalizeWhatsAppPhone(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length < 8) return "";
  if (digits.startsWith("620")) return `62${digits.slice(3)}`;
  if (digits.startsWith("62")) return digits;
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  if (digits.startsWith("8")) return `62${digits}`;
  return digits;
}

export function whatsAppUrl(phone, text = "") {
  const digits = normalizeWhatsAppPhone(phone);
  const base = digits ? `https://wa.me/${digits}` : "https://wa.me/";
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}

export function googleMapsUrl(address) {
  const query = String(address || "").trim();
  if (!query) return "";
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export function formatStatementMessage(statement, businessName = "FIFA Herbal", followup = null) {
  if (!statement?.pharmacy) return "";
  const brand = sanitizeBoldSpan(businessName) || "FIFA Herbal";
  const lines = [
    `*Ringkasan Tagihan — ${brand}*`,
    `Apotek: ${statement.pharmacy.name}`,
    `Per tanggal: ${formatDisplayDate(statement.asOf)}`,
    "",
  ];
  if (statement.outstanding > 0) {
    lines.push(`*Sisa tagihan: ${money.format(statement.outstanding)}*`);
  } else if (statement.credit > 0) {
    lines.push(`*Kredit pelanggan: ${money.format(statement.credit)}*`);
  } else {
    lines.push("*Status: Lunas (Rp 0)*");
  }
  if (statement.outstanding > 0 && followup?.due_date) {
    lines.push(`Jatuh tempo disepakati: ${formatDisplayDate(followup.due_date)}`);
  }
  const recent = (statement.rows || []).slice(-5);
  if (recent.length) {
    lines.push("", "Transaksi terakhir:");
    for (const row of recent) {
      const value = row.debit > 0 ? money.format(row.debit) : money.format(row.credit);
      const ref = row.ref ? ` (${row.ref})` : "";
      lines.push(`• ${formatDisplayDate(row.date)} · ${row.type}${ref}: ${value}`);
    }
  }
  lines.push("", "Mohon konfirmasi bila ada perbedaan catatan. Terima kasih atas kerja samanya.");
  return lines.join("\n");
}

export function formatReceiptMessage(receipt, businessName = "FIFA Herbal") {
  if (!receipt) return "";
  const brand = sanitizeBoldSpan(businessName) || "FIFA Herbal";
  const header = receipt.kind === "delivery"
    ? `*Nota Pengiriman — ${brand}*`
    : receipt.kind === "sale"
      ? `*Nota Penjualan — ${brand}*`
      : `*Bukti Pembayaran — ${brand}*`;
  const lines = [
    header,
    `Apotek: ${receipt.pharmacy}`,
    `Tanggal: ${formatDisplayDate(receipt.date)}`,
  ];
  if (receipt.code) lines.push(`Kode: ${receipt.code}`);
  if (receipt.kind === "delivery") {
    lines.push("");
    for (const item of receipt.lines || []) {
      lines.push(`• ${item.product}: ${numbers.format(item.quantity)} unit`);
    }
    lines.push("", `Total dikirim: ${numbers.format(receipt.units || 0)} unit`);
  } else if (receipt.kind === "sale") {
    lines.push("");
    for (const item of receipt.lines || []) {
      lines.push(`• ${item.product} (${numbers.format(item.quantity)} unit): ${money.format(item.amount)}`);
    }
    lines.push("", `*Total penjualan: ${money.format(receipt.amount || 0)}*`);
  } else {
    lines.push("", `*Pembayaran diterima: ${money.format(receipt.amount || 0)}*`);
  }
  if (receipt.notes) lines.push(`Catatan: ${receipt.notes}`);
  lines.push("", "Terima kasih.");
  return lines.join("\n");
}

export function formatOwnerSummaryMessage(overview, comparison, businessName = "FIFA Herbal", pharmacyLabel = "") {
  if (!overview?.summary) return "";
  const brand = sanitizeBoldSpan(businessName) || "FIFA Herbal";
  const t = overview.summary;
  const periodTitle = comparison?.isOngoing
    ? `${dashboardMonthLabel(overview.month)} (s.d. ${formatDisplayDate(comparison.currEnd)})`
    : dashboardMonthLabel(overview.month);
  const deltaPart = (delta) => delta?.text ? ` (${delta.text})` : "";
  const marginText = t.margin == null ? "" : ` · margin ${Math.round(t.margin * 100)}%`;
  const collectText = comparison?.collectionRate != null ? ` · tertagih ${Math.round(comparison.collectionRate * 100)}%` : "";

  const lines = [
    `*Ringkasan Usaha — ${brand}*`,
    `Periode: ${periodTitle}${pharmacyLabel ? ` · ${sanitizeBoldSpan(pharmacyLabel)}` : ""}`,
    "",
    `• Penjualan: *${money.format(t.omzet)}* (${numbers.format(t.sold)} unit)${deltaPart(comparison?.deltas?.omzet)}`,
    `• ${overview.pharmacyId ? "Laba apotek" : "Keuntungan"}: *${money.format(t.profit)}*${marginText}${deltaPart(comparison?.deltas?.profit)}`,
    `• Setoran apotek: *${money.format(t.paid)}*${collectText}${deltaPart(comparison?.deltas?.paid)}`,
    `• Sisa tagihan: *${money.format(t.outstanding)}* (${numbers.format(overview.outstandingPharmacies?.length || 0)} apotek)${deltaPart(comparison?.deltas?.outstanding)}`,
    `• Sisa stok: ${numbers.format(t.remaining)} unit (modal ${money.format(t.modal_remaining)})`,
  ];

  const topProducts = (overview.rankings?.products || []).slice(0, 3);
  if (topProducts.length) {
    lines.push("", "Produk terlaris:");
    for (const row of topProducts) lines.push(`- ${row.label}: ${numbers.format(row.value)} unit`);
  }

  const topPharmacies = !overview.pharmacyId ? (overview.rankings?.pharmacies || []).slice(0, 3) : [];
  if (topPharmacies.length) {
    lines.push("", "Apotek teratas:");
    for (const row of topPharmacies) lines.push(`- ${row.label}: ${money.format(row.value)}`);
  }

  const notes = (comparison?.highlights || []).filter((item) => item.id !== "top-mover").slice(0, 3);
  if (notes.length) {
    lines.push("", "Sorotan:");
    for (const item of notes) lines.push(`• ${item.text}`);
  }

  return lines.join("\n");
}
