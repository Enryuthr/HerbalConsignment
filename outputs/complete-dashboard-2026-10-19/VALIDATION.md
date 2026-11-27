# Complete FIFA Herbal dashboard — 2026-10-19

Release: `2026-10-19.1`.

Implemented one shared reporting model for six summary cards, nine charts, rankings, source tables, and stock queues. Monthly activity and month-end balances use existing transaction/report helpers. No database schema or reporting interface changes; no chart dependency added.

## Automated checks

- `npm test`: all ten test groups passed, including the new dashboard reconciliation tests and updated rendering assertions.
- `npm run build`: passed (Vite 6.4.3). Existing bundle-size warning remains.
- `git diff --check` on changed source/tests: passed; Windows line-ending warnings only.
- Covered six-month windows across years, zero months, expense-only months, negative profit, voided transactions, historical prices, pharmacy filtering, separate credits, duplicate display names, and the 20-entry ranking limit.

## Browser checks with synthetic records

Actual React dashboard/components compiled by `preview.mjs`; preview data never writes to Supabase.

- 1440 × 1000, 768 × 1024, and 375 × 812: no horizontal page overflow; two chart columns above the phone breakpoint and one on phones. Six cards, nine chart panels, four SVG trends, six points in every trend.
- Chart point details show exact currency and sales units. Keyboard Enter, focus, Escape, native detail disclosures, and filter clearing checked.
- Month changed from October to September with the native month control: window moved from May–October to April–September. Clearing restored the current Jakarta month.
- Rankings expand from 10 to 20 and reset after filter changes. Every rendered ranking label/value agrees with its source-table row; monthly tables contain six rows.
- October example: revenue Rp 968,000, recorded profit Rp 328,000. September: revenue Rp 993,000 − HPP Rp 660,000 − stock loss Rp 20,000 − expenses Rp 750,000 = recorded profit −Rp 437,000. Chart and detail table agree.
- Credits Rp 2,000,000 remain separate from positive bills Rp 4,755,000. Pharmacy-only shared expenses/supplier payments show “Belum dialokasikan”; negative product contributions display signed bars.
- Long product/pharmacy names wrap on phones; pharmacy chart links open the existing pharmacy detail dialog.
- Light/dark modes checked. Empty activity retains six zero months without NaN/Infinity. Loading and failed-load states show no metric cards or charts, preventing false zeros.
- Browser error/warning log: empty during the preview checks.

Screenshots: `desktop-1440.png`, `desktop-charts.png`, `tablet-768.png`, `tablet-profit-detail.png`, `mobile-375.png`, `mobile-sales-chart.png`, and `mobile-dark-ranking.png`.

## Production verification

- Existing Vercel production project: `herbal-consignment`; deployment `dpl_4azBq9Wg6Nyk2379jMcxsn5CR49t` reported `READY` with target `production`.
- Canonical dashboard: https://herbal-consignment.vercel.app/#page=Dashboard
- Production HTML and `/assets/index-Bgh5pQ7U.js`: HTTP 200. Asset contains release `2026-10-19.1`, the new dashboard grid, and monthly profit details.
- Signed-in live UI: six cards, nine chart panels, 24 monthly points, May–October 2026 window, and no horizontal overflow at its normal browser width. No browser errors/warnings observed.
- Live October reconciliation: Rp 26,039,000 sales − Rp 20,166,000 HPP − Rp 0 recorded stock loss − Rp 0 recorded expenses = Rp 5,873,000 profit. Card, chart point, and October detail-table row agree. Sales point also shows 644 units.
- Live pharmacy filter checked, including unallocated shared costs; restored to all pharmacies afterwards. No transaction records changed.
- Production screenshots: `production-dashboard.png` and `production-charts.png`. Temporary preview tab closed, its server stopped, and viewport override reset after verification.

## Limits

Responsive widths were checked in a browser, not on a physical handset. The checks validate recorded-data calculations and UI behavior; they do not audit the completeness of recorded prices, purchase costs, or expenses. Shared costs remain unallocated to individual pharmacies.
