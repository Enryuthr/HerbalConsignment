// Translate stored codes only when displaying them; never change saved values.
const displayLabels = {
  Start: "Mulai", Collections: "Apotek & Tagihan", Controls: "Kontrol usaha",
  stock_count: "hitung fisik", monthly_review: "review bulanan", followup: "tindak lanjut",
  Dashboard: "Ringkasan", Products: "Produk", Pharmacies: "Apotek", Inventory: "Stok",
  Movements: "Mutasi stok", Deliveries: "Pengiriman", Sales: "Penjualan", Returns: "Retur",
  Payments: "Pembayaran pelanggan", SupplierPayments: "Pembayaran pemasok", Expenses: "Pengeluaran", Finance: "Keuangan", Reports: "Laporan",
  Team: "Tim & Aktivitas", Audit: "Riwayat aktivitas", Stock: "Stok",
  Delivery: "Pengiriman", Sale: "Penjualan", Return: "Retur", Expense: "Pengeluaran",
  "Payment in": "Pembayaran pelanggan", "Supplier payment": "Pembayaran pemasok", "Stock capital": "Stok dikirim (harga beli)",
  Gasoline: "Bahan bakar", Hospitality: "Jamuan", "Food & Drink": "Makanan & minuman",
  Shipping: "Ekspedisi & ongkir", Packaging: "Kemasan & cetak", Operations: "Operasional lainnya",
  owner: "Pemilik", salesperson: "Staf penjualan", damaged: "Rusak", expired: "Kedaluwarsa",
  create: "Tambah", update: "Ubah", delete: "Hapus", void: "Batalkan",
  product: "produk", pharmacy: "apotek", delivery: "pengiriman", sale: "penjualan",
  "sale item": "rincian penjualan", "inventory return": "retur stok", payment: "pembayaran",
  expense: "pengeluaran", "supplier payment": "pembayaran pemasok", invite: "undangan", record: "catatan",
  date: "Tanggal", name: "Nama", pharmacy_id: "Apotek", product_id: "Produk",
  report_id: "ID laporan", quantity_sold: "Jumlah terjual", quantity_returned: "Jumlah retur",
  quantity: "Jumlah (unit)", quantity_counted: "Jumlah fisik",
  amount_paid: "Pembayaran diterima", category: "Kategori", amount: "Jumlah (Rp)",
  purchase_price: "Harga beli", selling_price: "Harga jual",
  lines: "Jumlah jenis produk", reason: "Alasan", display_name: "Nama pengguna", role: "Peran",
  business: "usaha", supplier: "Pemasok", supplier_name: "Pemasok",
  code: "Kode", notes: "Catatan", reference: "Referensi", month: "Bulan",
  next_followup: "Hubungi lagi", due_date: "Jatuh tempo",
  address: "Alamat", contact_person: "Kontak", phone_number: "Telepon",
};

const shortDateFormatter = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const shortMonthFormatter = new Intl.DateTimeFormat("id-ID", { month: "short", year: "2-digit", timeZone: "UTC" });
const mediumMonthFormatter = new Intl.DateTimeFormat("id-ID", { month: "short", year: "numeric", timeZone: "UTC" });
const compactMonthFormatter = new Intl.DateTimeFormat("id-ID", { month: "short", timeZone: "UTC" });
const longMonthFormatter = new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric", timeZone: "UTC" });

export function dashboardMonthLabel(month, short = false) {
  if (!month || !/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month))) return String(month || "");
  const date = new Date(`${month}-01T00:00:00Z`);
  if (short === "compact") return compactMonthFormatter.format(date);
  if (short === "medium") return mediumMonthFormatter.format(date);
  return (short ? shortMonthFormatter : longMonthFormatter).format(date);
}

export function displayName(value) {
  return Object.hasOwn(displayLabels, value) ? displayLabels[value] : value;
}

export function formatDisplayDate(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(String(isoDate))) return String(isoDate || "");
  const parsed = new Date(`${isoDate}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime())) return String(isoDate);
  return shortDateFormatter.format(parsed);
}

export function shiftMonth(month, delta) {
  if (!month || !/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month))) return "";
  const [year, value] = String(month).split("-").map(Number);
  return new Date(Date.UTC(year, value - 1 + delta, 1)).toISOString().slice(0, 7);
}
