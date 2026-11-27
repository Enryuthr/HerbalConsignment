# FIFA Herbal UI and bug audit

27 November 2026. The highest-priority work is to preserve drafts during pharmacy selection and queue repair, then show unpaid bills separately from customer credit in every financial view.

## Findings

### P1 · Selecting the first pharmacy clears typed fields

Start without a recent pharmacy. Open each form using the **Tambah** button on its history page. Enter the amount or product before selecting an apotek. Choosing Apotek Sehat Sentosa cleared the Rp 97.500 payment amount, reset the delivery from 13 units to a blank product and 1 unit, and reset the sale from 3 units to a blank product and 1 unit. Mulai already requires a pharmacy before its shortcut opens a form.

The form changes from an unassigned draft to a pharmacy-specific draft when the apotek is picked. Preserve previously entered fields when assigning the first pharmacy, with stock validation against the chosen pharmacy. Verify that switching between two named pharmacies still keeps their drafts separate. [Payment after choosing a pharmacy](screens/10-payment-after-pharmacy-choice.png) · [Browser scenarios](browser-evidence.json)

### P1 · Repairing a failed queue entry can replace another draft

Queue a 2-unit sale offline and leave a 3-unit draft for the same pharmacy. Reconnect with the queued sale rejected. **Buka untuk perbaiki** still showed the 3-unit draft and removed the failed entry from the queue. Reloading and reopening the form then restored the older 2-unit sale. The 3-unit draft was gone from that slot.

Give a repair draft its own slot keyed by the pending entry. Open that exact record and keep its failed status visible until the correction is resolved. Verify both drafts are recoverable across a reload. [Sale after repair and reload](screens/06-queued-sale-after-refresh.png)

### P1 · Customer credit can conceal collectible bills

With Rp 130.000 due from one pharmacy and Rp 200.000 in credit at another, **Keuangan** shows **Sisa tagihan −Rp 70.000**. **Laporan** uses the same net balance for its headline figure. **Ringkasan** shows Rp 130.000 unpaid and Rp 200.000 credit separately.

Reuse the dashboard distinction for business-wide collections figures. Keep the net amount as a separately labelled figure if it is needed. Verify that a credit at one pharmacy leaves another pharmacy’s unpaid bill visible. [Ringkasan](screens/07-dashboard-debt-and-credit.png) · [Keuangan](screens/08-finance-net-balance.png) · [Calculation probe](data-probes.mjs)

### P2 · The save bar covers focused notes on short screens

At 375 × 510 px, opening **Tanggal & catatan** and typing into **Catatan** placed the active field behind the sticky **Simpan** and **Kembali** bar. This reproduced in delivery, sales, and payment forms. Part of the date field was obscured in delivery and sales. At 375 × 812 px, the restored payment form also showed the notes area behind the bar on first open.

Reserve space for the footer when scrolling a focused input into view, or move the buttons into the form flow when vertical space is limited. Check focus visibility with the real keyboard open when testing the fix. [Pengiriman](screens/02-delivery-notes-375.png) · [Penjualan](screens/03-sale-backdated-375.png) · [Pembayaran](screens/04-payment-notes-375.png)

### P2 · Backdated sales show the wrong stock allowance

The sale form showed **Tersedia 8 unit** on 30 September while the first delivery of that product was on 1 October. The client reads all-time stock. The isolated SQL assertions verified that a delivery after the sale date cannot justify an earlier sale. The return form calls the same all-time stock helper.

Use the selected transaction date in product availability and quantity validation. Keep the database check for concurrent changes and later movements. [Backdated sale](screens/03-sale-backdated-375.png) · [Calculation probe](data-probes.mjs)

### P2 · The delivery history makes recent entries hard to find

The signed-in live November delivery view contained 19 entries in document-code order and failed both chronological sort checks. A long delivery also lists every product on the row. These two behaviors make it harder to find and verify the last entry on a phone.

Show the most recent transaction dates first, with a stable tie-breaker. Show the number of products or units on mobile and make the full list expandable. Verify that a newly saved delivery is easy to find while its month and pharmacy filters match. [Read-only live observations](browser-evidence.json)

### P2 · Keuangan carries over date filters it cannot edit directly

Set 1–31 October in **Laporan**, then open **Keuangan**. The ledger still uses October's custom date range while its **Bulan** control is blank. In the sample, November had two receipts and the inherited range showed an empty ledger. A caption below the controls mentioned the active dates.

Give each page its own period state or display the inherited range with a visible reset control. Verify the period on screen, in the ledger, and in the exported data. [Inherited dates](screens/09-finance-inherited-dates.png)

### P2 · Identical revenue labels cover different periods

In the November **Laporan** sample, the **Pendapatan penjualan (Rp)** summary was Rp 0. The pharmacy table used the same label for a cumulative Rp 180.000 from October. The surrounding text explains the use of past records, and the CSV heading carries the scope.

Add the period to each on-screen label. If the comparison needs both periods, place monthly activity and cumulative sales in separately named columns. [Browser and calculation evidence](browser-evidence.json) · [Calculation probe](data-probes.mjs)

### P2 · Repricing can produce a negative purchase value for remaining stock

Deliver five units at Rp 10.000 purchase price. Record a sale of four units after the purchase price changes to Rp 15.000. The dashboard model reports one unit remaining and **Nilai sisa stok (harga beli) −Rp 10.000**. The calculation subtracts the four sale cost snapshots from the original delivery value.

Use a defined cost basis for the units still on hand, while preserving recorded sales costs. Verify the balance with price changes, mixed-price deliveries and returns. The arithmetic is reproduced with valid sample transactions. [Calculation probe](data-probes.mjs)

### P2 · Stock lookup repeats expensive report work during sale entry

With 25 pharmacies, 60 products, 400 delivery documents and 400 sale documents with three lines each, the product filter took a median 207 ms on this desktop host. That work is in the sale form's render path, including when a note or quantity changes. The six-month dashboard model took a median 74 ms on the same sample.

Compute a reusable stock lookup for the selected pharmacy and date. Measure form responsiveness with the same dataset after the change. The timing comes from the current reporting code running in Node. [Timing probe](data-probes.mjs)

### P3 · Narrow mobile controls crowd and truncate labels

At 320 px, **Pengiriman**, **Penjualan**, and **Pembayaran** visually run together. A long pharmacy name wraps correctly in **Terakhir** and is clipped in the selected input. At 375 px, the dashboard month input clips the year while the complete month is still shown in the heading.

Use short mobile navigation labels with full accessible names. Let the month filter take a full row at narrow widths. Keep the full selected pharmacy name available where it can be read without reopening search. [Mulai at 320 px](screens/01-mulai-320.png) · [Ringkasan at 375 px](screens/11-dashboard-month-375.png)

## Workflow checks

| Step | Scope | Result |
| --- | --- | --- |
| 1 | Mulai, pharmacy search, recent pharmacy, primary navigation | Search and keyboard selection worked. The three shortcuts enabled once a pharmacy was selected. |
| 2 | Pengiriman, repeat delivery, receipt | Repeating a two-product delivery saved 25 units and exposed the code, date, notes, and both product lines. [Receipt](screens/12-delivery-receipt.png) |
| 3 | Penjualan, browser Back, save | Back returned to Mulai. Reopening the form kept the note, then a one-unit sale showed the expected Rp 90.000 receipt. |
| 4 | Pembayaran, overpayment, reload, offline queue | The overpayment preview allowed credit. A selected-pharmacy draft restored Rp 97.500 and its note after a page reload. A pending Rp 20.000 payment survived a reload and produced one new history row after reconnecting. [Restored draft](screens/05-payment-draft-after-refresh.png) |
| 5 | Ringkasan, stock, returns, collections, finance, reporting and controls | All owner pages rendered in the route pass. Keyboard interaction opened the profit chart, selected October, and opened its table. Rp 180.000 revenue minus Rp 120.000 HPP matched Rp 60.000 in both views. |
| 6 | Sign-in, access and data loading | Synthetic sign-in recovered from a network failure. A staff link to Ringkasan returned to Mulai. A failed later page of records showed a retry error and no dashboard totals, and the dashboard recovered after data became available. |

## Verification and limits

- The live sign-in screen showed release **2026-11-04.1**. The live delivery check used the existing signed-in view in read-only mode. All transaction, offline, and failure replays used sample records.
- The browser smoke test opened each of the **18 owner routes at 768 px** without page errors. Focused checks covered 320, 375, 768 and 1440 px in Chromium, with light and dark examples. The 375 × 510 px cases used a short viewport to exercise the form footer.
- All **21 JavaScript test groups** passed. The production build passed with a 703.79 kB main JavaScript chunk (209.54 kB gzip) and the existing size warning. The database baseline, three migrations, and the transaction, enforcement, and operations assertions passed in a disposable PostgreSQL 18.4 instance. The concurrency test also passed for simultaneous sales competing for stock and simultaneous document-code allocation.
- Browser replays used current checkout source and a simulated Supabase service for UI writes. The isolated SQL tests exercised the repository's database routines. Physical mobile hardware, Safari, native keyboard behavior, screen readers, and production writes remain unverified.

[Browser runs and route results](browser-evidence.json) · [PostgreSQL test runner](check-postgres.py)
