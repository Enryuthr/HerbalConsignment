---
name: fifa-herbal-business-review
description: "Buat PowerPoint bisnis review kuartalan Fifa Herbal dari data HerbalConsignment: tren penjualan unit dan rupiah, keuntungan bulanan, 20 apotek terlaris, produk terlaris, serta kesimpulan dan saran. Gunakan untuk permintaan presentasi, bukan implementasi fitur aplikasi."
---

# Fifa Herbal Business Review

## Batas pekerjaan

Saat diminta membuat atau mengubah skill ini saja, hasilkan panduannya dan validasi; pembuatan deck menunggu permintaan berikutnya. Saat diminta membuat presentasi, gunakan ekspor yang diberikan atau sumber yang sudah diizinkan untuk dibaca. Pekerjaan presentasi tidak mencakup perubahan aplikasi, schema database, deployment, atau pengiriman kepada pihak lain.

## Brief bawaan

- Judul sampul persis: **Bisnis Review Fifa Herbal Quartal 3 2026**.
- Periode: **1 Juli–30 September 2026**, tiga bulan Juli, Agustus, September; tanggal bisnis memakai Asia/Jakarta.
- Audiens: pemilik/manajemen Fifa Herbal. Bahasa Indonesia formal, ringkas, dan mudah dipresentasikan.
- Hasil: PowerPoint `.pptx` dengan **8 slide**, mengikuti urutan di bawah. Semua bulan tampil walaupun datanya belum lengkap.
- Jika pengguna meminta kuartal lain, sesuaikan periode, tiga bulan, judul, dan nama berkas bersama-sama.

## Data dan perhitungan

Gunakan satu snapshot untuk satu bisnis. Catat sumber, waktu pengambilan, periode yang tercakup, dan status kelengkapan pada catatan slide. Sumber yang sesuai adalah ekspor JSON/CSV/Excel atau akses baca yang sudah diizinkan; tangkapan layar dashboard saja tidak cukup untuk rekonsiliasi dan peringkat lengkap.

Untuk data HerbalConsignment, periksa implementasi terkini di `src/reports.js` dalam proyek (default `C:\Users\User\HerbalConsignment`). Titik masuk yang relevan: `normalizeData`, `sales`, `saleOmzet`, `saleProfit`, `inventoryReturnLoss`, dan `totals`. Gunakan helper yang sesuai sebelum membuat perhitungan baru. Perhatikan bahwa filter `month` pada `dateInRange` bersifat kumulatif sampai akhir bulan; tren aktivitas bulanan harus menggunakan transaksi bulan tersebut atau hasil bulanan `totals`, bukan saldo kumulatif.

Siapkan transaksi penjualan beserta tanggal laporan, ID apotek, ID produk, jumlah terjual, harga jual dan harga beli transaksi; master produk/apotek; retur stok beserta alasan/tanggal/harga beli; dan pengeluaran bisnis. Ekspor agregat dapat dipakai bila definisi, periode, dan total pembandingnya tersedia.

- Gabungkan `salesItems.report_id` dengan `salesReports.id`; bulan penjualan mengikuti tanggal laporan, bukan waktu input. Tanggal berbentuk tanggal saja dipertahankan; timestamp dikonversi ke Asia/Jakarta sebelum menentukan bulan.
- Keluarkan dokumen yang dibatalkan (`voided_at`) beserta baris anaknya. Periksa ID duplikat dan referensi yang tidak ditemukan sebelum agregasi. Kelompokkan memakai ID, bukan nama yang mungkin sama atau berubah.
- Validasi nilai kosong, tanggal, kuantitas, dan harga sebelum normalisasi dapat mengubahnya menjadi nol. Transaksi bernilai nol yang memang tercatat berbeda dari nilai yang hilang.
- Utamakan harga historis pada transaksi. Jika helper memakai harga master sebagai pengganti, catat jumlah/nilai transaksi yang terdampak dan tandai hasil terkait sebagai estimasi; harga master saat ini bukan bukti harga historis.
- Nol bulanan hanya berarti tidak ada aktivitas ketika cakupan sumber sudah dipastikan lengkap. Data yang belum tersedia ditulis **Belum tersedia**, dengan celah pada grafik.

### Definisi metrik

| Metrik | Definisi untuk presentasi |
| --- | --- |
| Unit penjualan | Jumlah `quantity_sold` pada transaksi penjualan aktif dalam bulan; bukan jumlah dikirim atau stok konsinyasi. |
| Nilai penjualan / omzet | Jumlah unit terjual × harga jual transaksi, dalam Rp. Ini metrik value untuk tren bisnis, apotek, dan produk. |
| HPP terjual | Jumlah unit terjual × harga beli transaksi; bukan seluruh pembelian/pengiriman stok atau pembayaran pemasok. |
| Laba kotor | Nilai penjualan − HPP terjual. |
| Kerugian stok | Nilai harga beli stok rusak/kedaluwarsa yang tercatat pada bulan kejadian, sesuai `inventoryReturnLoss`. Retur dengan alasan lain mengikuti perlakuan sumber. |
| Pengeluaran | Pengeluaran bisnis aktif yang tercatat pada bulan tersebut. |
| Laba usaha tercatat | Laba kotor − kerugian stok − pengeluaran bisnis. Ini jawaban untuk permintaan keuntungan bulanan. |
| Margin laba usaha | Laba usaha tercatat ÷ nilai penjualan × 100%, jika nilai penjualan positif dan komponen biaya tersedia. |

Untuk sumber aplikasi yang lengkap, `totals(data, { month: "2026-07" })` tanpa filter apotek menyediakan `sold`, `omzet`, `modal_sold`, `gross_profit`, `stock_loss`, `expenses`, dan `profit`; ulangi untuk tiga bulan yang diminta setelah memeriksa semantiknya. `profit` pada baris stok adalah laba penjualan sebelum biaya bersama; `topNetMargin` per produk mengecualikan pengeluaran bersama. Keduanya tidak mewakili laba usaha seluruh bisnis.

Pembayaran diterima, piutang, dan `cash_earned` adalah metrik berbeda dari keuntungan. Jangan mengurangi pembayaran pemasok sekali lagi setelah HPP terjual. Pengeluaran bersama tidak dibebankan ke produk/apotek tanpa dasar alokasi yang diberikan pengguna.

Jika harga beli, kerugian stok, atau pengeluaran belum lengkap, tanyakan sumber biaya sambil menyiapkan bagian yang tersedia. Pertahankan slide keuntungan, tampilkan status **Data laba belum lengkap**, serta komponen yang tersedia. Laba kotor boleh ditampilkan dengan labelnya sendiri. Klaim laba bersih penuh memerlukan konfirmasi cakupan seluruh biaya; gunakan label **Laba usaha tercatat** untuk definisi aplikasi di atas.

## Susunan slide

| Slide | Isi wajib | Bentuk yang disarankan |
| --- | --- | --- |
| 1 | Judul persis, periode Juli–September 2026, nama bisnis, tanggal snapshot. | Sampul sederhana. |
| 2 | Tren total penjualan dalam **unit** untuk ketiga bulan; total Q3 dan perubahan antarbulan jika sah. | Grafik kolom atau garis dengan tiga nilai berlabel. |
| 3 | Tren total penjualan dalam **Rp** untuk ketiga bulan; total Q3 dan perubahan antarbulan jika sah. | Grafik terpisah dengan unit rupiah yang jelas. |
| 4 | Tren **keuntungan bulanan**; laba usaha tercatat dan margin bila tersedia. Sertakan rincian penjualan, HPP, kerugian stok, serta pengeluaran yang menjelaskan perhitungan. | Grafik tiga bulan dengan garis nol dan tabel rekonsiliasi ringkas. Gunakan status data jika biaya belum lengkap. |
| 5 | Tren **20 apotek terlaris berdasarkan nilai penjualan Q3**: nilai Juli, Agustus, September, total Q3, dan kontribusi kelompok terhadap omzet Q3. | Tabel berwarna menurut besarnya nilai (heatmap), 20 baris atau dua panel masing-masing 10 baris. |
| 6 | Tren **produk terlaris dalam unit**: nilai per bulan dan total Q3. | Grafik/tabel berperingkat menurut total unit Q3. |
| 7 | Tren **produk terlaris dalam Rp**: nilai per bulan dan total Q3. | Grafik/tabel berperingkat menurut total nilai penjualan Q3. |
| 8 | **Kesimpulan dan saran dari AI**: sampai tiga temuan utama dan tindakan yang terkait bukti pada slide sebelumnya. | Temuan → angka pendukung → tindak lanjut. Sebutkan keterbatasan data yang memengaruhi keputusan. |

### Peringkat dan perubahan

- Pilih 20 ID apotek dengan nilai penjualan tertinggi selama seluruh Q3, lalu tampilkan kelompok yang sama pada ketiga bulan. Urutkan menurut total Q3 menurun; gunakan ID sebagai pembeda saat nilai sama. Jika jumlah apotek berjualan kurang dari 20, tampilkan jumlah yang tersedia.
- Peringkat produk pada slide 6 dan 7 ditentukan oleh metrik masing-masing untuk seluruh Q3; kelompok produk tetap sepanjang tiga bulan pada setiap slide. Tampilkan semua produk jika terbaca. Jika terlalu banyak, gunakan Top 10 berlabel jelas dan kelompok **Lainnya** agar total tetap bisa direkonsiliasi.
- Pertumbuhan Agustus terhadap Juli dan September terhadap Agustus = `(bulan baru − bulan lama) / bulan lama × 100%` hanya jika bulan lama positif dan kedua bulan lengkap. Jika dasar nol/negatif, tampilkan perubahan absolut dan keterangan; jika salah satu bulan belum tersedia, perubahan juga belum tersedia. Perubahan margin dinyatakan dalam poin persentase.
- Jangan membuat 20 garis yang saling menutupi untuk apotek atau mengubah kelompok peringkat setiap bulan tanpa penjelasan.

## Kesimpulan dan saran

Tulis kesimpulan setelah angka direkonsiliasi. Setiap temuan menyebutkan periode, metrik, dan angka pembanding; setiap saran mengacu pada temuan tersebut. Pisahkan penurunan yang terukur dari dugaan penyebab: masalah stok, promosi, atau kunjungan apotek perlu bukti tersendiri. Tulis dugaan sebagai hal yang perlu diperiksa, bukan penyebab pasti. Hindari ramalan Q4 atau target tanpa dasar yang diberikan pengguna. Jika data belum cukup, berikan tindak lanjut untuk melengkapinya.

## Pembuatan dan pemeriksaan PowerPoint

Saat ada permintaan membuat deck, gunakan skill presentasi yang tersedia untuk authoring dan rendering. Ikuti template pengguna jika ada; jika belum ada, ikuti alur pemilihan template pada skill tersebut. Default visual yang sesuai adalah 16:9, latar terang, teks gelap, dan aksen hijau secukupnya. Prioritaskan grafik/tabel, bukan ilustrasi dekoratif. Buat teks dan data grafik/tabel bisa diedit di PowerPoint.

Pisahkan grafik unit dan rupiah sesuai brief. Format angka dengan lokal Indonesia; gunakan label `Rp juta` jika skala diperkecil dan simpan nilai penuh pada tabel/catatan. Pertahankan tanda minus dan garis nol pada keuntungan. Nama apotek/produk harus terbaca; pilih layout panel sebelum mengecilkan huruf. Letakkan definisi, sumber, tanggal snapshot, dan keterbatasan pada catatan slide, dengan catatan penting yang memengaruhi interpretasi juga terlihat pada slide.

Sebelum menyerahkan deck:

1. Rekonsiliasi total Q3 dengan jumlah tiga bulan; omzet dan unit per apotek/produk dengan total bisnis; Top 20/Top 10 ditambah sisanya dengan seluruh transaksi. Hitung dari presisi sumber dan bulatkan hanya untuk tampilan.
2. Periksa identitas `laba usaha = omzet − HPP terjual − kerugian stok − pengeluaran` untuk setiap bulan dan Q3. Bedakan angka yang terverifikasi, estimasi harga, dan data yang belum tersedia.
3. Periksa bahwa delapan slide mencakup semua butir brief, tiga bulan berurutan, satuan, peringkat, dan keterbatasan yang benar. Judul sampul tetap sesuai permintaan.
4. Render dan periksa setiap slide untuk keterbacaan, teks terpotong, legenda, nama, tanda negatif, serta konsistensi angka. Pemeriksaan struktur PPTX saja belum membuktikan kualitas tampilan; klaim pemeriksaan di PowerPoint hanya jika benar-benar dilakukan.

Simpan berkas akhir di folder proyek aktif, misalnya `outputs/fifa-herbal-q3-2026/Bisnis Review Fifa Herbal Quartal 3 2026.pptx`. Sampaikan tautan berkas dan keterbatasan material. Untuk permintaan membuat skill saja, serahkan tautan `SKILL.md` dan contoh pemanggilan; jangan menghasilkan PPTX atau menjalankan analisis transaksi.
