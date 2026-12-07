// Translate stored codes only when displaying them; never change saved values.
const displayLabels = {
  Start: "Mulai", Collections: "Tagihan & tindak lanjut", Controls: "Kontrol usaha",
  stock_count: "hitung fisik", monthly_review: "review bulanan", followup: "tindak lanjut",
  Dashboard: "Ringkasan", Products: "Produk", Pharmacies: "Apotek", Inventory: "Stok",
  Movements: "Mutasi stok", Deliveries: "Pengiriman", Sales: "Penjualan", Returns: "Retur",
  Payments: "Pembayaran pelanggan", SupplierPayments: "Pembayaran pemasok", Expenses: "Pengeluaran", Finance: "Keuangan", Reports: "Laporan",
  Team: "Tim", Audit: "Riwayat aktivitas", Stock: "Stok",
  Delivery: "Pengiriman", Sale: "Penjualan", Return: "Retur", Expense: "Pengeluaran",
  "Payment in": "Pembayaran pelanggan", "Supplier payment": "Pembayaran pemasok", "Stock capital": "Stok dikirim (harga beli)",
  Gasoline: "Bahan bakar", Hospitality: "Jamuan", "Food & Drink": "Makanan & minuman",
  owner: "Pemilik", salesperson: "Staf penjualan", damaged: "Rusak", expired: "Kedaluwarsa",
  create: "Tambah", update: "Ubah", delete: "Hapus", void: "Batalkan",
  product: "produk", pharmacy: "apotek", delivery: "pengiriman", sale: "penjualan",
  "sale item": "rincian penjualan", "inventory return": "retur stok", payment: "pembayaran",
  expense: "pengeluaran", "supplier payment": "pembayaran pemasok", invite: "undangan", record: "catatan",
  date: "Tanggal", name: "Nama", pharmacy_id: "ID apotek", product_id: "ID produk",
  report_id: "ID laporan", quantity_sold: "Jumlah terjual", quantity_returned: "Jumlah retur",
  amount_paid: "Pembayaran diterima", category: "Kategori", amount: "Jumlah (Rp)",
  lines: "Jumlah jenis produk", reason: "Alasan", display_name: "Nama pengguna", role: "Peran",
};

const shortDateFormatter = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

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
