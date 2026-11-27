# FIFA Herbal

Aplikasi React, Vite, dan Supabase untuk mencatat konsinyasi herbal: pengiriman, penjualan, retur stok, pembayaran pelanggan, pembayaran pemasok, pengeluaran, serta laporan.

## Menjalankan aplikasi

Persyaratan: Node.js 22 atau lebih baru dan sebuah proyek Supabase.

```bash
npm ci
cp .env.example .env
npm run dev
```

Isi `.env` dengan URL proyek dasar, tanpa `/rest/v1/`:

```text
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your_publishable_key
```

## Database

Untuk instalasi bersih, jalankan `supabase/schema.sql` satu kali pada database kosong, lalu terapkan seluruh file di `supabase/migrations` menurut urutan nama. `schema.sql` adalah baseline instalasi bersih dan tidak boleh dijalankan ulang untuk menaikkan versi database yang sudah berisi data.

Untuk database yang sudah berjalan, gunakan migrasi versi saja:

```bash
npx supabase link --project-ref YOUR_PROJECT_REF
npx supabase db push --dry-run
npx supabase db push
```

Urutan rilis perubahan transaksi:

1. Terapkan `20260915063435_implement_audit_improvements.sql`. Migrasi ini menambah API transaksi atomik, nomor dokumen aman, idempotensi, audit dalam transaksi, pembayaran pemasok, aturan stok, dan indeks.
2. Deploy frontend yang menggunakan fungsi RPC baru.
3. Setelah pemeriksaan langsung berhasil, terapkan `20260915063620_enforce_transaction_api.sql`. Migrasi ini menutup penulisan tabel langsung dan memindahkan helper otorisasi internal ke skema `private`.

Pembatalan transaksi menggunakan `voided_at` dan `voided_by`; catatan historis tetap ada, sedangkan efeknya dikeluarkan dari laporan.

## Pemeriksaan

```bash
npm test
npm run build
npm audit
git diff --check
```

CI menjalankan instalasi bersih, seluruh pengujian, dan build produksi pada pull request dan perubahan ke `main`.

## Backup, pemulihan, dan rollback

Buat dump sebelum migrasi produksi dan simpan di lokasi terenkripsi dengan akses terbatas:

```bash
npx supabase db dump --linked --file backup-pre-release.sql
```

Uji pemulihan hanya pada database lokal atau proyek terisolasi, tidak pernah di produksi:

```bash
npx supabase db reset --local
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -f backup-pre-release.sql
```

Sesudah pemulihan, jalankan pengujian integrasi database dan cocokkan jumlah dokumen utama, baris transaksi, audit, serta posisi stok. Jika rilis gagal sebelum migrasi penegakan, rollback deployment Vercel ke deployment sebelumnya. Jika migrasi penegakan sudah diterapkan, pulihkan frontend yang kompatibel dengan RPC; jangan membuka kembali penulisan tabel langsung sebagai solusi permanen. Pemulihan data dari dump memerlukan persetujuan eksplisit dan harus diarahkan ke target yang sudah diverifikasi.

## Vercel

Tambahkan `VITE_SUPABASE_URL` dan `VITE_SUPABASE_PUBLISHABLE_KEY` pada proyek Vercel yang tertaut, lalu deploy setelah pemeriksaan lokal dan migrasi kompatibel berhasil.
