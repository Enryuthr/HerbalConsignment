# Rekonsiliasi Posisi Stok Negatif

Tanggal pemeriksaan: 15 September 2026  
Cakupan: transaksi produksi yang tercatat pada saat pemeriksaan. Tidak ada data produksi yang diubah.

## Ringkasan

Terdapat 5 posisi produk-apotek dengan total saldo tercatat `-9 unit`. Nilai negatif adalah ketidaksesuaian catatan yang perlu direkonsiliasi; angka ini bukan bukti kekurangan fisik dan tidak boleh dikoreksi tanpa dokumen sumber.

| Apotek | Produk | Saldo tercatat | Transaksi pembentuk saldo |
|---|---|---:|---|
| Tunjung Farma 4 | Tilung Kapsul | -4 | DB043, 20-06-2026: +15; S038, 21-07-2026: -7; S078, 25-08-2026: -12 |
| Tunjung Farma 4 | Etawalin 2 | -2 | DB043, 20-06-2026: +3; DB113, 31-07-2026: +1; S078, 25-08-2026: -6 |
| Benwaras | O Fish oil Salmon | -1 | `delivery_batch_21daceb8-5d59-484d-a064-bf029b035087`, 10-06-2026: +4; S023, 14-07-2026: -2; S073, 23-08-2026: -3 |
| Fania | Madu Angkak Trombofit 2 | -1 | DB037, 07-06-2026: +1; S032, 20-07-2026: -2 |
| Tunjung Berkah | Tilung Kapsul | -1 | DB042, 20-06-2026: +10; DB062, 07-07-2026: +10; S017, 07-07-2026: -10; S037, 21-07-2026: -5; S079, 25-08-2026: -6 |

## Bukti yang diperlukan sebelum koreksi

Untuk setiap posisi, cocokkan kode dan tanggal di atas dengan surat jalan pengiriman, laporan penjualan apotek, dokumen retur, serta hasil hitung fisik pada tanggal terdekat. Pastikan juga tidak ada transaksi yang benar tetapi tercatat pada apotek, produk, jumlah, atau tanggal yang salah.

Jika bukti menunjukkan salah catat, lakukan pembatalan dokumen yang salah dan masukkan dokumen pengganti yang benar agar audit history tetap utuh. Jangan menambah pengiriman fiktif, menjepit saldo ke nol, menghapus histori, atau mengubah snapshot harga transaksi lama untuk memaksa saldo cocok.

## Catatan khusus

Kode pengiriman legacy pada Benwaras tidak mengikuti pola kode baru. Identitas dokumen tersebut harus dipertahankan selama rekonsiliasi. Lima posisi lama tetap terlihat pada inventori dan tidak memblokir transaksi lain; aturan database baru hanya menolak perubahan yang membuat saldo pada tanggal mana pun lebih buruk daripada keadaan sebelum perubahan.
