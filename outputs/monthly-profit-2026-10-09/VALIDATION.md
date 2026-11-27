# Keuntungan penjualan bulanan — 9 Oktober 2026

Ringkasan memiliki pilihan analisis **Keuntungan penjualan bulanan (Rp)** serta **Rincian keuntungan per bulan**. Perhitungan memakai helper `totals` yang sudah dipakai oleh ringkasan keuangan:

`Keuntungan = pendapatan penjualan − HPP terjual − kerugian stok rusak/kedaluwarsa − pengeluaran tercatat`.

Tren menampilkan hingga enam bulan terakhir yang memiliki penjualan, retur stok, atau pengeluaran, dalam urutan waktu. Tren mengikuti pilihan apotek dan tidak mengikuti pilihan periode pada kartu ringkasan, sebagaimana dijelaskan pada tampilan. Untuk apotek tertentu, pengeluaran bersama tidak dialokasikan dan kolom biaya diberi label **Pengeluaran dialokasikan**. Pembayaran pelanggan dan pemasok tidak dikurangkan kembali dari laba.

## Validasi

- `npm.cmd test`: seluruh sembilan kelompok tes lolos, termasuk regresi baru keuntungan bulanan dan server rendering komponen Dashboard.
- Regresi mencakup harga transaksi setelah harga master berubah, laba negatif dan nol, bulan yang hanya memiliki biaya/kerugian stok, dokumen dibatalkan, pembatasan enam bulan, urutan waktu, rekonsiliasi ke total bisnis, filter apotek, dan pengeluaran bersama.
- `npm.cmd run build`: lolos. Peringatan ukuran bundle Vite yang sudah ada tetap muncul.
- `git diff --check -- src/main.jsx src/reports.js tests/report.test.js tests/metric-labels.test.js`: lolos.
- Browser dengan komponen Dashboard sebenarnya dan data contoh tanpa koneksi database: 1440 × 900 dan 375 × 812. Halaman tidak memiliki overflow horizontal; tabel menjadi kartu biaya pada HP.
- Contoh keuntungan seluruh usaha: Juli −Rp10.000, Agustus Rp0, September Rp140.000, Oktober −Rp5.000 (bulan dengan pengeluaran saja). Filter apotek menghasilkan Juli Rp50.000, Agustus Rp10.000, September Rp160.000 sebelum alokasi pengeluaran bersama. Angka sesuai komponen biaya pada tabel.
- Log browser pratinjau: tidak ada error/warning yang tertangkap. Viewport browser dipulihkan setelah pemeriksaan.

Tidak ada perubahan skema atau dependensi aplikasi. Keuntungan tetap bergantung pada harga dan biaya yang tercatat; kelengkapan biaya nyata belum diaudit. Perangkat HP fisik belum diuji.

Bukti tampilan: [desktop](desktop.png), [HP](mobile-viewport.png), [rincian apotek di HP](mobile-pharmacy-details.png).

## Produksi

- Deployment `dpl_GLGDKo62qYs7TaP7x6EZiofX87iS`: **READY**, target production, versi `2026-10-09.1`.
- Situs: https://herbal-consignment.vercel.app. HTML, JavaScript `/assets/index-BkYozmfP.js`, dan CSS `/assets/index-BCYLn-WV.css` mendapat HTTP 200. JavaScript produksi memuat versi baru, pilihan `monthlyProfit`, dan rincian keuntungan bulanan.
- Percobaan deployment pertama mendapat `Not authorized`. Akun dikonfirmasi masih terautentikasi; retry dengan diagnostik berhasil. Vercel menangani respons `missing_files` lalu deployment mencapai READY.
- Browser produksi dengan akun pemilik yang sudah masuk: pilihan baru tersedia, rincian biaya bulanan tampil, dan keuntungan Oktober **Rp1.573.500** cocok dengan kartu laba bulan yang sama. Pemeriksaan bersifat baca saja, tanpa transaksi uji di produksi.
- [Tampilan produksi](production.png).
