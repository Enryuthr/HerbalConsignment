export function reportPeriod(filters = {}) {
  return filters.month || (filters.startDate || filters.endDate ? `${filters.startDate || "Catatan pertama"} sampai ${filters.endDate || "catatan terbaru"}` : "Seluruh periode");
}

export function balanceLabel(filters = {}) {
  return filters.startDate && !filters.month ? "Selisih penjualan & pembayaran (Rp)" : "Sisa tagihan (Rp)";
}

export function metricPeriod(filters = {}) {
  return filters.month
    ? `Aktivitas: ${filters.month}. Pembayaran: ${filters.month}. Sisa tagihan: seluruh catatan sampai ${filters.month}. Stok: saldo akhir bulan.`
    : `Aktivitas dan saldo: ${reportPeriod(filters)}. ${filters.startDate ? "Stok dan selisih penjualan-pembayaran tidak mencakup catatan sebelumnya; nilainya merupakan perubahan selama periode ini, bukan saldo akhir." : "Saldo mencakup seluruh catatan sebelumnya."}`;
}

export function metricNoteItems(filters = {}, ledger = false) {
  if (ledger) return [
    "Pembayaran dalam tabel mengikuti periode pilihan.",
    "Laba dikurangi harga pokok penjualan, kerugian stok rusak/kedaluwarsa, dan pengeluaran tercatat.",
    "Sisa stok dinilai memakai harga jual saat ini.",
    "Tagihan atau selisih negatif berarti kelebihan pembayaran pada periode tersebut.",
  ];
  return [
    metricPeriod(filters),
    "Harga pokok penjualan (HPP) adalah jumlah terjual dikali harga beli.",
    "Laba penjualan = pendapatan penjualan dikurangi HPP.",
    "Laba setelah kerugian & pengeluaran juga dikurangi kerugian stok rusak/kedaluwarsa dan pengeluaran tercatat.",
    "Pembayaran dikurangi HPP & pengeluaran memakai periode pembayaran di atas serta HPP dan pengeluaran periode aktivitas; kerugian stok tidak dikurangkan.",
    "Tagihan atau selisih negatif berarti kelebihan pembayaran pada periode tersebut.",
    "Nilai stok awal + dikirim memakai harga beli pada transaksi.",
    "Nilai sisa stok (harga beli) diperkirakan dari lot yang masih tersisa. Stok dengan tanggal kedaluwarsa terdekat dipakai lebih dahulu.",
    "Nilai sisa stok (harga jual) memakai harga produk saat ini.",
  ];
}

export function metricNotes(filters = {}) {
  return metricNoteItems(filters).join(" ");
}

export function exportHeading(key, filters = {}, balance = false) {
  const activity = reportPeriod(filters);
  const balancePeriod = filters.month ? `seluruh catatan sampai ${filters.month}` : activity;
  const stockPeriod = filters.month ? `akhir ${filters.month}` : filters.startDate ? `mutasi bersih: ${activity}` : activity;
  const labels = {
    pharmacy: "Apotek", product: "Produk",
    last_stock: `Stok awal (unit; sebelum ${filters.month || filters.startDate || "catatan pertama"})`,
    sent: `Dikirim (unit; ${activity})`, sold: `Terjual (unit; ${activity})`, returned: `Diretur (unit; ${activity})`,
    remaining: `Sisa stok (unit; ${stockPeriod})`,
    inventory_value: `Nilai sisa stok (harga jual saat ini, Rp; ${stockPeriod})`,
    omzet: `Pendapatan penjualan (Rp; ${balance ? balancePeriod : activity})`,
    modal: `Nilai stok awal + dikirim (harga beli, Rp; retur sebelumnya sudah dikurangkan; ${activity})`,
    modal_delivered: `Nilai stok dikirim (harga beli, Rp; ${activity})`,
    modal_sold: `Harga pokok penjualan (Rp; ${activity})`,
    modal_remaining: `Perkiraan nilai sisa stok (harga beli, Rp; ${stockPeriod})`,
    stock_loss: `Kerugian stok rusak/kedaluwarsa (Rp; ${activity})`,
    profit: `Laba penjualan (Rp; sebelum kerugian stok dan pengeluaran; ${activity})`,
    paid: `Pembayaran diterima (Rp; ${activity})`,
    balance: `${balanceLabel(filters)}; negatif = kelebihan pembayaran; ${balancePeriod}`,
  };
  return labels[key] || key;
}
