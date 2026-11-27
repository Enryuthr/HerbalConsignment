# Implementasi Audit HerbalConsignment

Tanggal rilis: 15 September 2026  
Status: selesai untuk seluruh ruang lingkup wajib; dua keterbatasan eksternal/berbasis bukti dicatat di bawah.

## Checklist audit

- [x] 1. Penjualan dan pengiriman disimpan secara atomik melalui RPC database, termasuk buat, ubah, void, baris, validasi payload, dan audit dalam transaksi yang sama.
- [x] 2. Integritas stok ditegakkan di database dengan advisory lock berurutan, pemeriksaan stok per tanggal, perlindungan transaksi mundur, dan toleransi terbatas untuk memperbaiki posisi legacy tanpa memperburuknya.
- [x] 3. Kode dokumen dibuat secara concurrency-safe; request ID membuat retry idempoten dan menolak penggunaan ulang untuk payload berbeda.
- [x] 4. Audit menyimpan aktor terautentikasi, operasi, identitas dokumen, waktu, serta before/after; koreksi finansial memakai void dan laporan mengabaikan efek void.
- [x] 5. Tanggal bisnis dan default bulan memakai Asia/Jakarta, termasuk batas saat Jakarta sudah berganti hari tetapi UTC belum.
- [x] 6. Seluruh ekspor memakai serializer CSV yang benar, mempertahankan angka, Unicode, quote/newline, dan melindungi formula spreadsheet pada teks pengguna.
- [x] 7. Filter periode/apotek dan definisi metrik diselaraskan; rentang tidak valid ditolak; retur sebelum periode masuk biaya pembukaan; pengeluaran bersama tidak dialokasikan secara fiktif.
- [x] 8. Pembayaran pemasok tersedia untuk owner, dengan validasi, audit, idempotensi, dan laporan arus kas tercatat yang memisahkan nilai pengiriman dari kas keluar.
- [x] 9. Form pembayaran menampilkan saldo saat ini, nominal usulan, saldo hasil, peringatan kelebihan bayar, dan perhitungan edit yang mengembalikan pembayaran lama terlebih dahulu.
- [x] 10. Inventori menampilkan posisi nol dan positif, pencarian, filter apotek/status, pengurutan kuantitas, jumlah hasil, total berskop jelas, dan paginasi bersama. Posisi negatif legacy disembunyikan dari UI sesuai keputusan pengguna setelah rilis awal.
- [x] 11. Dashboard menampilkan bagian Perlu perhatian untuk stok menipis dan tagihan terbesar, dengan tautan menuju konteks terkait. Kelompok stok negatif legacy disembunyikan sesuai keputusan pengguna setelah rilis awal.
- [x] 12. Draft form bertahan saat dialog ditutup biasa, nilai gagal simpan tetap ada, kunci submit dipakai bersama, dan draft dibersihkan hanya sesudah sukses/discard atau pergantian akun/bisnis.
- [x] 13. Rekaman penjualan seluler dipadatkan; detail sekunder dapat dibuka; placeholder pencarian, fokus dialog, keyboard, touch target, dan scroll form diperbaiki.
- [x] 14. Dependensi dan grant database diaudit; helper internal dipindahkan ke schema private; ownership dan identitas aktor ditegakkan server-side; akses owner/salesperson/unrelated/anon diuji.
- [x] 15. Business context di-cache lima menit, refresh tidak tumpang tindih atau menerapkan hasil stale, halaman tersembunyi tidak menghitung ulang, konstruksi Cartesian dan wrapper `stockAt` dihapus.
- [x] 16. Operasi database dipisah ke `src/data.js`, behavioral tests ditambah, CI minimal tersedia, migrasi versioned dibuat, dan prosedur backup/restore/rollout/recovery didokumentasikan.

## Rilis database dan aplikasi

Urutan kompatibel yang diterapkan:

1. Migrasi aditif `20260915063435_implement_audit_improvements.sql`.
2. Deployment frontend yang memakai RPC baru.
3. Migrasi enforcement `20260915063620_enforce_transaction_api.sql`, yang menutup direct-write path lama.

Riwayat produksi Supabase mencatat penerapan sebagai `20260915081618 implement_audit_improvements` dan `20260915082520 enforce_transaction_api`. Deployment produksi terakhir adalah `dpl_31cEXbX4G1VirCH4uFuJAn7KE8hf`, berstatus READY, dengan alias:

https://herbal-consignment.vercel.app

Pemeriksaan produksi terakhir mendapat HTTP 200 untuk halaman dan asset, memuat release marker, pesan stok terlokalisasi, serta payment-preview marker. Pemeriksaan browser produksi dilakukan read-only; tidak ada transaksi uji yang dibuat.

## Bukti acceptance

### Aplikasi

- `npm.cmd test`: lulus seluruh delapan rangkaian test script.
- `npm.cmd run build`: lulus, 2.048 modul ditransformasi.
- `git diff --check`: lulus; hanya peringatan normalisasi LF/CRLF Windows.
- `npm.cmd audit`: lulus, 0 kerentanan.
- Browser produksi: Dashboard, Inventori, Penjualan, Pembayaran Pemasok, dialog/form, draft lokal, navigasi, dan overflow diperiksa pada data representatif tanpa write produksi.
- Viewport visual: 375 px light/dark, 768 px, dan 1.440 px; pada 375 px tidak ada horizontal overflow.

### Database terisolasi

Migrasi bersih dan suite SQL dijalankan pada PostgreSQL 16 terisolasi dengan bootstrap role Supabase. Hasil lulus mencakup:

- kegagalan edit lintas bisnis mempertahankan dokumen asli;
- dua sesi concurrent tidak dapat oversell;
- retry request yang sudah commit tidak menggandakan transaksi atau audit;
- request ID yang sama dengan payload berbeda ditolak;
- kode concurrent tetap unik;
- direct write, cross-business, unrelated authenticated user, dan anonymous access ditolak;
- owner dan salesperson mengikuti scope masing-masing;
- perubahan tanggal mundur yang membuat stok historis negatif ditolak;
- audit berhasil tepat sekali;
- dump custom-format berhasil dipulihkan ke database terpisah dengan jumlah produk, penjualan, audit, request, dan keberadaan RPC yang cocok.

## Definisi metrik

Definisi sebelum/sesudah, contoh numerik, serta batas cakupan tersedia di `METRIC_CHANGES.md`. Inti perubahan: arus kas tercatat kini memakai pembayaran pelanggan dikurangi pembayaran pemasok dan pengeluaran usaha; nilai pengiriman dipisahkan; retur historis turut mengurangi biaya pembukaan; filter dan ekspor memakai scope yang sama.

## Kinerja terukur

| Ukuran | Baseline audit | Sesudah | Selisih |
|---|---:|---:|---:|
| Bundle JavaScript | 640,19 kB | 644,45 kB | +4,26 kB (+0,67%) |
| Gzip JavaScript | 189,99 kB | 191,54 kB | +1,55 kB (+0,82%) |

Lazy loading tidak ditambahkan karena belum ada bukti ukur bahwa tambahan kompleksitas memberi manfaat; kenaikan kecil berasal dari fitur wajib. Pengurangan kerja runtime dilakukan langsung pada jalur data: business context tidak lagi dimuat setiap refresh 30 detik, refresh lama tidak dapat menimpa hasil baru, dan perhitungan halaman yang tidak terlihat tidak dijalankan. Peringatan Vite untuk chunk di atas 500 kB masih ada dan dicatat sebagai observasi, bukan kegagalan build.

## Bukti visual

Baseline: `01-dashboard-desktop.png`, `02-inventory-desktop.png`, `03-sale-mobile.png`, `04-sales-mobile.png`.

Sesudah implementasi lokal: `05-dashboard-after-1440.png`, `06-dashboard-after-768.png`, `07-dashboard-after-375-light.png`, `08-dashboard-after-375-dark.png`, `09-sales-after-375-dark.png`, `10-inventory-after-375-dark.png`.

Produksi sebelum perubahan lanjutan untuk menyembunyikan saldo negatif: `11-production-dashboard-375.png`, `12-production-inventory-375.png`, `13-production-sales-375.png`.

## Sisa rekonsiliasi dan batas eksternal

- Produksi masih memiliki 5 posisi stok negatif legacy dengan total -9 unit, tetapi catatannya disembunyikan dari UI. Rincian tetap tersedia di `RECONCILIATION.md`. Tidak ada koreksi historis, clamp, pengiriman fiktif, atau penghapusan history yang dilakukan.
- Supabase leaked-password protection tidak tersedia pada paket Free saat pemeriksaan. Tidak ada upgrade berbayar yang dilakukan.
- Security advisor tetap menandai tujuh RPC transaksi publik `SECURITY DEFINER`; ini disengaja agar operasi atomik dapat berjalan, dengan grant hanya untuk `authenticated`, pemeriksaan auth/role/business di fungsi, dan pengujian negatif akses.
- Performance advisor masih menampilkan beberapa foreign-key advisory. Index yang berguna untuk jalur baca/validasi sudah ditambah; index redundan tidak dibuat hanya untuk menghilangkan advisory dan index yang baru tampak unused tidak dihapus.

## Ide bersyarat yang tidak diimplementasikan

Expiry/batch tracking, alokasi/aging pembayaran, dan retur yang kembali menjadi stok jual tetap dipisahkan sebagai pekerjaan masa depan karena memerlukan keputusan aturan bisnis. Ketiganya tidak diperlukan untuk menutup temuan wajib audit ini.
