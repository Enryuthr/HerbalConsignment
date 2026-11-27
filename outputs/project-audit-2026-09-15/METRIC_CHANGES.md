# Perubahan Definisi Metrik

## Definisi sesudah perbaikan

- Pendapatan penjualan periode = jumlah terjual × snapshot harga jual pada transaksi dalam periode.
- Pembayaran diterima periode = pembayaran pelanggan yang tanggalnya berada dalam periode pilihan.
- Sisa tagihan akhir bulan = seluruh pendapatan penjualan sampai akhir bulan dikurangi seluruh pembayaran pelanggan sampai akhir bulan. Nilai negatif berarti kelebihan pembayaran.
- Stok akhir bulan = stok awal + pengiriman periode − penjualan periode − retur periode.
- Nilai stok awal dan nilai penutupan dengan harga beli memakai snapshot harga pada transaksi. Retur sebelum periode mengurangi stok awal dan biaya awal.
- Laba penjualan = pendapatan penjualan − HPP. Laba usaha = laba penjualan − kerugian retur rusak/kedaluwarsa − pengeluaran usaha tercatat.
- Saat satu apotek dipilih, pengeluaran bersama tidak dibagi secara asumtif. Laba apotek diberi label belum dialokasikan pengeluaran, dan jumlah pengeluaran bersama ditampilkan terpisah.
- Arus kas tercatat = pembayaran pelanggan − pembayaran pemasok − pengeluaran usaha. Nilai stok dikirim ditampilkan terpisah dan bukan dianggap kas keluar.

## Perbedaan utama

Sebelumnya, retur sebelum bulan laporan mengurangi unit stok awal tetapi tidak selalu mengurangi biaya awal. Nilai pengiriman juga ditampilkan bersama kas keluar walaupun tidak membuktikan pembayaran kepada pemasok. Sesudah perbaikan, kedua definisi tersebut dipisahkan dan seluruh label, penjelasan, tabel, serta ekspor mengikuti rumus yang sama.

## Contoh rekonsiliasi biaya stok

Misalkan sebelum September terdapat pengiriman 10 unit dengan snapshot harga beli Rp10.000, penjualan 2 unit, dan retur 1 unit. Pada September dikirim lagi 5 unit, terjual 4 unit, dan diretur 2 unit.

- Stok awal September: `10 − 2 − 1 = 7 unit`.
- Biaya stok awal: `Rp100.000 − Rp20.000 − Rp10.000 = Rp70.000`.
- Nilai stok sebelum penjualan dan retur September: `Rp70.000 + Rp50.000 = Rp120.000`.
- Biaya penutupan: `Rp120.000 − Rp40.000 − Rp20.000 = Rp60.000`.
- Unit penutupan: `7 + 5 − 4 − 2 = 6 unit`.

Contoh ini dicakup oleh pengujian regresi laporan. Snapshot harga historis tidak diubah ketika harga master produk berubah.

## Cakupan dan keterbatasan

Pembayaran pemasok hanya dihitung sejak fitur pencatatan ini digunakan. Sistem tidak menyimpulkan pembayaran pemasok historis dari pengiriman dan tidak menyatakan arus kas tercatat sebagai saldo bank terverifikasi. Alokasi pembayaran ke faktur, umur piutang, batch/kedaluwarsa, serta retur kembali-jual tetap merupakan kebutuhan masa depan yang memerlukan aturan bisnis terpisah.
