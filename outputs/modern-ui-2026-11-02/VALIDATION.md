# Modern FIFA Herbal interface

Release: 2026-11-02.5

The existing React app now uses a consistent forest-green navigation, softer surfaces, clearer typography and amounts, and larger rounded controls. Mulai retains the two main actions. Sales and payments put apotek and transaction entry first; date and notes expand on demand. Payment history keeps code, date, creator and notes in an accessible disclosure.

No dependencies, database schema, prices, reporting calculations or transaction APIs were changed.

## Automated checks

- `npm test`: all 15 groups passed, including new checks for compact payment history, staff permissions, blank/entered payment previews, draft dates and automatic disclosure of invalid required dates.
- `npm run build`: passed. Existing large-chunk advisory remains.
- `git diff --check` for the changed product and test files: passed; Windows line-ending notices only.

## Browser evidence

REA launched isolated Chrome sessions against the real UI compiled with a local synthetic Supabase replacement. No production financial records were created.

| Scenario | Result | Evidence |
| --- | --- | --- |
| Mulai, 1440 px; expanded sidebar | Clear navigation and two primary actions | `ev_063eb0d3cc9d26049270c6b8344905fb68fefa2a14df6d38d4ea6866204ac7ba` |
| Payment history, 375 px | Apotek, amount and date remain readable; full month/year visible | `ev_d5f2dea4c9e886faacc79e767a20f9a350650296245e825fba8dc2285948d4da` |
| Payment, 375 px | Partial, overpayment, keyboard full-payment, hidden invalid date and confirmed receipt passed | `ev_bab7fbfead28322b3e325183fc30a3f8a4fd118bcf3334dd3357e52b321ae769` |
| Sale, 375 px, dark | Long product, quantity keyboard control, note and draft preserved through Mulai; correct receipt after save | `ev_6f2293a95b3ea6ffd841f010b187d66e33e9ecf1ec8a9e2b93b65845e1a70444` |
| Payment, 768 px, dark | Long apotek name, zero debt, explicit credit preview and disabled full-payment shortcut | `ev_7d832e2da6d9bb3f7306b2ee766f277afcb0d864bf81512210a931a1cfbf407a` |
| Dashboard, 1440 px | Compact cards retained; chart opens with keyboard | `ev_e524c19b48fa3cf9998a66dc450ce7ffe177093d41c8b21e4b03b10a64bddf75` |
| Inventory, 768 px | Long names wrap in the table | `ev_66ebbade61019056d1d670c207a2e26bcb783b3904c3c3673234052fef3d8c5f` |
| Offline payment, 375 px | Queue survived reload; reconnect created exactly one new payment and confirmed the amount | `ev_20e92698120065db4c912accb2dede6237bc48ceff7e47f22e003542be9899aa` |

The final successful scenarios reported no page errors. The evidence bundle also retains preliminary automation locator failures, corrected before the successful runs.

Screenshots: `home-desktop.png`, `payment-phone.png`, `payments-phone.png`, `payment-tablet-dark.png`. Full capture: `browser-evidence.json`.

## Limits

Desktop Chrome emulation does not establish physical Android/iPhone keyboard or Safari behavior. Production authentication and real transaction writes were not exercised.

## Production

- Production alias: https://herbal-consignment.vercel.app/
- Deployment: `dpl_ARQdJC33KBhovfxxyVMMG6giJbqb`, target `production`, state `READY`.
- Canonical page, JavaScript, CSS and service worker each returned HTTP 200.
- Live JavaScript contains release `2026-11-02.5` and the compact transaction UI; live CSS contains the new forest-green palette; the service worker uses the matching cache version.
- Synthetic fixture controls are absent from the production bundle. The preview files and evidence stay under the ignored `outputs/` directory.
