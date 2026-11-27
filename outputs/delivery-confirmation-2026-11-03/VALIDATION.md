# Detailed delivery confirmation

Release: 2026-11-03.2

This update implements the recommended delivery confirmation first. Copying the previous delivery and simplifying the delivery form are outside this release.

- Confirmed delivery shows apotek, products, individual quantities, total units and a Jakarta timestamp. Products are visible immediately; code, transaction date and notes remain under Lihat catatan.
- Information comes from the saved delivery batch/items. Delivery quantities do not appear as money, and purchase values are absent from the confirmation.
- Queued records and records awaiting a successful refresh do not show confirmed quantities. Offline confirmation appears after server acceptance and data refresh.
- Owner-only Perbaiki catatan opens the saved delivery for correction; staff cannot see this action. Existing sale/payment confirmations retain their behavior.
- The offline banner now mentions delivery alongside sales and payments.

No database schema, accounting calculations or transaction API changed.

## Automated verification

- New delivery receipt/rendering assertions failed against the previous implementation, then passed.
- All 15 test groups passed, including saved-unit totals, product names, missing lines, voided batches, business scope, queued delivery confirmation, staff permissions and suppression of stale/pending details.
- Production build and whitespace checks passed. Existing large-chunk advisory and Windows line-ending notices remain.

## REA browser verification

Real React UI compiled against a local synthetic backend; no production financial or stock records were written.

| Scenario | Result | Evidence |
| --- | --- | --- |
| Owner, 375 px | Two saved products show 5 total units; Perbaiki opens the correct delivery; changing 3 to 4 produces 6 total units after refresh; simulated refresh failure hides old quantities; recovery shows the corrected values; one delivery remains in history | `ev_6d3168e35e71e5a39146dcee1aea65d04a8a3db43f6190f94a0750fb59553437` |
| Staff, 768 px, dark | Offline delivery survives reload; pending state has no confirmed product list; reconnect produces a 3-unit confirmation; no owner correction action | `ev_e2930d1783e8ec3e9c98ddd181ef74c1e595567da463825c63764fb1498676b6` |
| Owner, 1440 px | Two-product 5-unit confirmation, full names, readable quantities and optional metadata | `ev_63767731e0ba8f2e145d8a548cc0c1eea415e97d0ad7791a69a0486e0c60f833` |

All final scenarios completed without page errors. The evidence bundle also retains the initial locator failure that incorrectly assumed product ordering; the corrected scenario locates products by name. Captures: browser-evidence.json.

## Limits

Checks used Chrome with emulated viewports, not physical phones or Safari. Production authentication and real transaction writes were not exercised.

## Production

- Production alias: https://herbal-consignment.vercel.app/
- Deployment: `dpl_6o69sRjKMWS7ooLjDbCCXLLcHzzR`; target `production`; state `READY`. The first attempt succeeded.
- Canonical page, JavaScript, CSS and service worker each returned HTTP 200.
- Live JavaScript contains release `2026-11-03.2`, unit dikirim and receipt-products. Matching receipt CSS and service-worker cache version were verified.
- Synthetic fixture controls are absent from the production bundle. The preview/evidence files remain excluded through `outputs/` in `.vercelignore`.
- Saved previews: confirmation-phone.png, corrected-confirmation-phone.png, offline-confirmation-tablet.png, confirmation-desktop.png.
