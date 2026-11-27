# Daily recording improvements — 2026-11-02

Release: `2026-11-02.2`.

Implemented:
- Bayar lunas fills the positive outstanding balance and remains editable. It handles replacing an existing payment, changing apotek during an edit, existing credits, and payments already in the queue. Manual partial payments and prepayments remain supported.
- Up to three recently selected apotek, remembered separately for each user/business on this browser. The previous remembered-apotek preference remains compatible. Unknown or removed apotek are filtered out; unavailable storage does not block recording.
- Large + / − buttons on sale, delivery, and return quantities, alongside the existing numeric input. Controls stop at the minimum and available-stock maximum; server stock validation remains unchanged.
- A compact confirmed receipt with apotek, recorded amount, Jakarta time, and expandable transaction details. Owners can open the existing edit form using Perbaiki catatan. Staff can review their receipt without gaining edit permission.
- Offline entries remain pending until server acknowledgment. After synchronization, the receipt uses freshly loaded records. When a save succeeds but refresh fails, the receipt amount waits for a subsequent successful refresh; cached pre-edit amounts are not shown as the new receipt.

Validation:
- Full `npm test`: all 15 groups pass. New focused checks cover recent-choice isolation, quantity limits, historical-price receipts, payment autofill/edits/credits/queue guards, confirmation scope, and receipt permission/freshness rendering.
- `npm run build`: passes. The existing Vite warning about a JavaScript chunk above 500 kB remains; no dependency was added.
- Source `git diff --check`: passes with Windows line-ending notices only.
- Controlled Chrome scenarios use the actual app with a local synthetic Supabase substitute. No production transactions were written.
- At 1440 pixels: save a sale; exercise + / − and maximum stock; review and correct the sale; use Bayar lunas; review and correct the payment. Counts remain one new sale and one new payment after corrections, preserving their record IDs/codes.
- At 375 pixels: quantity controls and manual entry; offline payment survives reload and synchronizes once; a queued payment disables Bayar lunas; staff cannot access the receipt correction action.
- At 768 pixels, dark theme: choose three apotek, reload, recover the recent list, and select a recent apotek with Enter. Long names remain readable.
- Injected refresh failure after a successful payment correction: confirmed-save status remains, the old amount is not shown in the receipt, and the corrected receipt appears after refresh recovery.
- No application page errors were recorded in completed scenarios.

Evidence: `browser-evidence.json`, `receipt-correction-1440.png`, `quantity-controls-375.png`, `recent-apotek-dark-768.png`, `offline-receipt-375.png`, and `recovered-receipt-375.png`.

Production verification:
- Deployed to https://herbal-consignment.vercel.app/#page=Start . Vercel deployment `dpl_8iQ3chF8M6SZgFYgY9ekeFtL3ANn` is `READY`, target `production`.
- Canonical page, current JavaScript, and `/sw.js` return HTTP 200.
- The live bundle contains Bayar lunas, scoped recent-apotek preferences, quantity controls, receipt correction, and the refresh-freshness guard. Worker version is `herbal-shell-2026-11-02.2`.
- Synthetic fixture controls and test backend strings are absent from the deployed bundle.
- The task's local preview server was closed after verification.

Limits: responsive browser checks rather than a physical-phone trial. Live authenticated transactions were not used for testing. No database migration or environment change was needed. Existing staged and uncommitted work was preserved; no commit or GitHub publication was performed.
