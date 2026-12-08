# FIFA Herbal — Botanical Ledger Design System (`v2026-12-08.3`)

## 1. Visual Theme & Identity

**Botanical Ledger** is FIFA Herbal's Warm Modern Apothecary visual system — built for Indonesian herbal consignment operators working daily on phones (`Mulai`, `Pengiriman`, `Penjualan`, `Pembayaran`) and owners reviewing business performance on desktop (`Ringkasan`, `Stok`, `Apotek & Tagihan`, `Produk`, `Keuangan`, `Tim & Aktivitas`).

- **Brand Mood:** Warm parchment paper surfaces anchored by deep botanical evergreen navigation, refined soft-serif editorial headings, warm terracotta urgency cues, and crisp tabular numbers.
- **Mobile-First Clarity:** Primary field flows stay calm, uncluttered, and thumb-reachable (`>= 44px` tap targets) down to `320px`, while desktop opens up into a grounded dark-evergreen sidebar + warm parchment reading canvas.

---

## 2. Typography Pairing (Self-Hosted)

Both typefaces are bundled locally via Fontsource (zero runtime CDN dependencies):

| Role | Package & Font Family | Usage |
| --- | --- | --- |
| **Display (`--font-display`)** | `@fontsource-variable/fraunces/soft.css` — `"Fraunces Variable", Georgia, serif` (`font-variation-settings: "SOFT" 50`) | Topbar `<h1>`, brand wordmarks, split Auth headings, `Mulai` active pharmacy display, `Detail apotek` title, `Tagihan` statement `<h4>`, `Keuangan` spending-limit figure, and the two hero KPI values (`Penjualan`, `Keuntungan`) on `Ringkasan`. |
| **UI & Tabular Data (`--font-sans`)** | `@fontsource-variable/plus-jakarta-sans` — `"Plus Jakarta Sans Variable", system-ui, sans-serif` | Body copy (`14px` / `1.5`), labels, navigation, buttons, forms, charts, tables, dates, and compact `Rp`/unit figures with `font-variant-numeric: tabular-nums`. |

**Numeric Discipline:** All currency values (`Rp …`) use `tabular-nums` and `white-space: nowrap` on metric headlines, balances, and numeric table columns so digits never split across lines even at `320px`.

---

## 3. Color Palette & Tokens (WCAG 2.1 AA Verified)

### Light Mode — "Parchment & Forest" (`:root`)
- **Canvas & Surfaces:** `--bg: #f6f2ea` (warm parchment), `--surface: #fffdf9` (warm ivory cards), `--surface-soft: #efe9dc` (recessed oat filter bars, table headers, subtle pills).
- **Borders:** `--line: #e2d9c8` (parchment hairlines), `--line-strong: #8e8473` (3.63:1 on `--surface`, WCAG 1.4.11 AA).
- **Ink:** `--ink: #19241e` (15.75:1 on `--surface` / 14.33:1 on `--bg`), `--muted: #525f57` (6.60:1 on `--surface` / 5.54:1 on `--surface-soft`).
- **Semantic Accents:**
  - Botanical Evergreen: `--primary: #17503b` (9.20:1 on `--surface`), `--primary-dark: #113d2d`, `--primary-soft: #e2efe7` (7.89:1 text contrast), `--on-primary: #ffffff` (9.35:1).
  - Terracotta-Ochre (unpaid balances, aging stock, current partial month bar): `--amber: #9c4a1a` (6.07:1 on `--surface` / 5.29:1 on `--amber-soft: #faebe0`).
  - Clay Crimson (destructive actions, losses, negative cash): `--brand: #a93424` (6.45:1 on `--surface`), `--brand-soft: #fbeae7`.
  - Indigo-Slate (deliveries & secondary chart series): `--chart-secondary: #2b5472`, `--chart-secondary-soft: #e5edf2`.
- **Deep Evergreen Desktop Sidebar (strictly scoped to `.sidebar` & `.shell-brand-panel`):**
  - `--sidebar-bg: #143328`, `--sidebar-ink: #f4efe4` (11.94:1), `--sidebar-muted: #b2c7bc` (7.69:1), `--sidebar-active-bg: #204537`, `--sidebar-active-ink: #f0cf8b` (7.12:1 botanical gold), `--seal-bg: #1e4d3a`.

### Dark Mode — "Night Apothecary" (`[data-theme="dark"]`)
- **Canvas & Surfaces:** `--bg: #101613`, `--surface: #17201b`, `--surface-soft: #1f2a24`, `--sidebar-bg: #0c120f`.
- **Borders:** `--line: #2b3831`, `--line-strong: #6d7b70` (3.75:1 on `--surface`).
- **Ink & Accents:** `--ink: #f2ede2` (14.29:1), `--muted: #a4b0a6` (7.42:1 / 6.60:1 on soft), `--primary: #89cfa8` (`--on-primary: #0e2318`, 9.08:1), `--amber: #eeb360` (8.94:1 / 8.20:1 on `#2f2315`), `--brand: #f29584` (7.47:1), `--chart-secondary: #84b8dc`.

### Browser Chrome, PWA Manifest & Icons
- `<meta name="theme-color">` syncs dynamically between `#f6f2ea` (Light) and `#101613` (Dark), including during initial boot before React mounts.
- Inline SVG `<link rel="icon">` renders a gold-framed `#17503b` botanical leaf seal; installable PWA support ships `public/manifest.webmanifest` paired with antialiased PNG icons (`public/icons/icon-192.png`, `icon-512.png`, `apple-touch-icon-180.png`) and offline lazy-chunk precaching via `sw-assets.json`.

---

## 4. Layout & Component Architecture

1. **Navigation Shell (Consolidated 10-Route Owner / 6-Route Staff IA):**
   - Desktop (`> 980px`): `256px` sticky deep-evergreen `.sidebar` with framed botanical seal, `Fraunces` `"FIFA Herbal"` title + `"Konsinyasi Apotek"` subtitle, gold active pills, and 10 clean routes grouped in Indonesian (`Ringkasan`, `Operasional`, `Keuangan`, `Administrasi`) that fit comfortably without clutter. Related pages live inside clean `.workspace-subtabs` bars (`Ringkasan | Laporan & CSV`, `Posisi stok | Retur | Batch & ED | Periksa stok | Mutasi stok`, `Tagihan & tindak lanjut | Daftar apotek`, `Arus kas & batas stok | Pengeluaran | Pembayaran pemasok | Review bulanan`, `Aktivitas & log | Tim & profil usaha`), with 100% backward-compatible hash aliases for legacy routes.
   - Mobile (`<= 980px`): Topbar with framed botanical seal + visible `<h1>`; fixed warm-ivory `.mobile-nav` bottom dock (`Mulai`, `Kirim`, `Jual`, `Bayar`, `Menu`); full-height `"Semua halaman"` dialog rendered strictly in light/dark workspace tokens (never inheriting dark-sidebar ink).
2. **Split Editorial Sign-In (`AuthScreen`) & Calm Onboarding:**
   - Desktop (`>= 760px`): Asymmetric 2-column card (`.shell-split`) pairing a `320px` deep-evergreen brand panel with a warm-ivory form panel (`Masuk ke akun`, password visibility checkbox toggle, full-width `Masuk`, secondary `Buat akun` + `Kirim ulang konfirmasi`).
   - Mobile (`< 760px`): Collapses cleanly to a single-column card with a compact evergreen header band.
   - Staff without a membership see a calm warm-parchment `.welcome-access-card` separating `"Periksa akses lagi"` from an owner-only `"Pemilik usaha baru?"` disclosure; empty businesses see a 3-step `.onboarding-card` checklist on `Mulai`.
3. **`Mulai` — Apothecary Dispatch Desk & Visit Chaining:**
   - Left `.active-pharmacy` ledger card accented with `3px` top evergreen border and single-control `Fraunces` selected pharmacy display (`.lookup-selection`) — zero duplicate headings — above offline-aware terracotta `Sisa tagihan`, bold `Stok tercatat`, compact per-SKU `.active-pharmacy-stock-pills`, and oat recent-pharmacy pills.
   - Right `.daily-actions` card with `42×42px` tinted icon medallions (deliveries, sales with optional **Shelf-Count Mode** `Hitung dari sisa di rak`, payments), plus pill quick-access chips (`Detail apotek`, `Catat retur`, `Tagihan`, `Stok`).
   - Saving a transaction from `Mulai` returns smoothly to `Mulai` with `SaveConfirmation` offering **1-Tap WhatsApp Nota** (`wa.me` + `Salin nota`) and **Visit Chaining** (`Lanjut pembayaran`, `Lanjut pengiriman`, `Lanjut penjualan`).
4. **`Ringkasan` — Asymmetric Bento Dashboard:**
   - Recessed warm-oat `.dashboard-hero` filter bar (`MonthFilter` stepper showing full `Desember 2026` on desktop/320px and compact `Des 2026` on `360–600px`, `Apotek` lookup, `Bulan berjalan` pill).
   - 12-column Bento `.dashboard-summary` on desktop (`> 1100px`): `Penjualan` & `Keuntungan` span 6 columns each as `Fraunces` hero cards; `Setoran apotek`, `Sisa tagihan` (terracotta wash), `Pengeluaran usaha`, and `Sisa stok` span 3 columns each below.
   - Balanced mobile Bento (`360px–600px`): `Penjualan` (top) and `Sisa stok` (bottom) span full width (`1 / -1`) framing a symmetric 2×2 middle grid; `<= 359px` collapses to 1 column.
5. **Charts, Tables, Statements & Print:**
   - Warm-parchment SVG charts with `niceScale()` clean Y-axis ticks, rounded bar caps, terracotta current-month highlight (`.chart-column.is-current`) on single-series bar charts, `:focus-visible`-only outlines, and `44px` `Rincian angka` disclosures.
   - Recessed oat table headers (`#efe9dc`), compact invoice-style mobile cards (`<= 600px`), apothecary letterhead `.pharmacy-statement` (`3px` top botanical bar, tracked uppercase eyebrow, `Fraunces` pharmacy name, terracotta balance), and clean black-on-white `@media print` reset.

---

## 5. Accessibility & Motion Guardrails

- Single visible `<h1>` per screen across all viewports; `2px` `:focus-visible` outlines; `aria-hidden="true"` on decorative icons; explicit `type="button"` on non-submit controls.
- `touch-action: manipulation` on interactive controls; `overscroll-behavior: none` scoped strictly to `@media (pointer: fine)` so mobile pull-to-refresh remains intact.
- Native `<select option>` explicitly declares `background-color` and `color` for Windows dark-mode readability.
- Destructive voids/deletes and team member renames use accessible in-app `<Dialog compact>` modals instead of native browser alerts/prompts.
- `@media (hover: hover) and (pointer: fine)` gates decorative hover transforms/fills so mobile taps never leave sticky hover states; `.lookup-options` popovers animate from `var(--transform-origin)`.
- `@media (prefers-reduced-motion: reduce)` removes animations and transforms while preserving subtle color/opacity state feedback (`140ms`).
