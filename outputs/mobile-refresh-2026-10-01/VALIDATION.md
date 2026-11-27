# Perbaikan isian hilang saat refresh di HP — 1 Oktober 2026

Isian sebelumnya hanya tersimpan dalam state React, sehingga reload menghapusnya. Halaman juga belum membatasi overscroll vertikal pada dokumen utama.

Perubahan:
- `styles.css`: `overscroll-behavior-y: none` pada `html` dan `body` untuk mencegah tarik-refresh pada browser yang mendukungnya.
- `src/main.jsx`: seluruh sembilan form pencatatan memakai draft `sessionStorage`, disimpan langsung ketika nilai berubah. Draft dipisahkan per pengguna, usaha, jenis form, dan ID record.
- Buka kembali form yang sama pada tab browser yang sama setelah refresh untuk melanjutkan isian. Draft dihapus setelah simpan berhasil atau tindakan **Batal ubah**; gagal simpan dan menutup dialog mempertahankannya. Menutup tab mengakhiri masa penyimpanan draft.
- ID permintaan transaksi dipertahankan ketika draft dipulihkan agar retry tetap memakai identitas transaksi yang sama.
- Tidak ada dependensi baru, perubahan skema, atau perubahan perhitungan transaksi.

Validasi:
- Tes baru terlebih dahulu gagal pada kode lama: `ProductForm: typing must survive a page reload`, aktual kosong.
- `node tests/form-draft.test.js`: lolos untuk pemulihan sembilan form, baris produk dan pilihan apotek, ID permintaan, pemisahan akun/usaha/record, pembersihan setelah berhasil/batal, serta storage rusak/tidak tersedia.
- `npm.cmd test`: seluruh tes lolos.
- `npm.cmd run build`: lolos; peringatan ukuran bundle Vite lebih dari 500 kB tetap ada.
- `git diff --check -- src/main.jsx styles.css package.json tests/form-draft.test.js`: lolos.
- Browser pada 375 × 812 dan 1440 × 900: penjualan contoh dengan dua baris berjumlah 7 dan 2, catatan, serta pilihan apotek/produk pulih setelah reload dan form dibuka kembali; total tampil Rp162.000. Simulasi gagal simpan mempertahankan isian; simpan berhasil mengembalikan form kosong. Tidak ada overflow horizontal halaman atau error/warning console yang tertangkap.
- Computed style dokumen: overscroll vertikal `none`; dialog: `contain`. Scroll form dan interaksi combobox tetap berfungsi.

Pemeriksaan browser menggunakan komponen sebenarnya dan data contoh lokal tanpa koneksi database. Gerakan tarik-refresh pada HP fisik belum diuji. Perlindungan draft memerlukan akses storage browser.

Deployment produksi selesai setelah instruksi pengguna **deploy**:
- Situs: https://herbal-consignment.vercel.app
- Versi: `2026-10-01.1`.
- Deployment: `dpl_6XLbTkZS2qGMjetNmdAcVqBMJx2Q`, status Vercel **READY**, target **production**.
- Halaman utama, JavaScript `/assets/index-Cx4O2POa.js`, dan CSS `/assets/index-BCYLn-WV.css` mendapat HTTP 200. Asset produksi memuat penanda versi, draft `sessionStorage`, dan aturan `html,body{overscroll-behavior-y:none}`.

Referensi browser: [MDN overscroll-behavior](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/overscroll-behavior), [MDN sessionStorage](https://developer.mozilla.org/en-US/docs/Web/API/Window/sessionStorage).

Bukti tampilan: [HP setelah reload](mobile-draft-recovered.png), [desktop setelah reload](desktop-draft-recovered.png).
