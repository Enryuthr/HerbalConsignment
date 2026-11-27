# Return to Mulai — 2026-11-02

Release: `2026-11-02.4`.

Behavior:
- Form Kembali, close/X, and Escape return to Mulai. Unfinished Back/X/Escape drafts remain recoverable; explicitly canceling an edit retains its existing discard behavior.
- Browser history keeps a Mulai entry behind one secondary page. Switching tabs and repeatedly closing screens do not build a long trail of old pages.
- A direct link to another page also has a Mulai Back destination. Reloading does not add duplicate anchors.
- Leaving a page hides its native dialogs. The menu closes on browser Back, including when opened on Mulai itself.
- A successful save still displays its receipt. Back afterward returns to Mulai with that receipt available.
- Account Keluar remains the existing sign-out action; this change addresses returning from screens and closing dialogs.

Validation:
- All 15 `npm test` groups pass, including new navigation-history, deep-link, home-menu, X/Escape, and busy-save regression checks.
- Production build passes. The existing Vite chunk-size warning remains; no dependency was added.
- Source `git diff --check` passes, with Windows line-ending notices only.
- Controlled browser scenarios at 375 pixels verify form Back, X, Escape, browser history Back from an open payment, Back after switching multiple tabs, menu Back on Mulai, pharmacy-detail close, and recovering typed sale/payment drafts.
- At 1440 pixels, a direct Payments link returns to Mulai on history Back; saving a sale still shows the receipt, and Back returns to Mulai without losing the receipt.
- Browser history Back is exercised through a test-only keyboard handler that invokes the browser's real `history.back()`. This handler and all synthetic backend code are excluded from deployment.
- No application page errors were recorded in completed scenarios. No production transactions were written.

Evidence: `browser-evidence.json`, `back-to-mulai-375.png`, and `back-with-receipt-1440.png`.

Production verification:
- Live app: https://herbal-consignment.vercel.app/#page=Start . Deployment `dpl_7QQiWDJySGWfnKeJqa3cnedAKQoz` is `READY`, target `production`.
- Canonical page, current JavaScript, and `/sw.js` return HTTP 200.
- Live JavaScript includes the home-return event, controlled history policy, and dialog Back anchor. Worker cache version is `herbal-shell-2026-11-02.4`.
- Synthetic backend/test controls are excluded from the deployed bundle. The local preview server was closed after verification.

Limits: no physical-device Back-button test or live authenticated transaction test. No database/environment change was needed. Existing staged and uncommitted work was preserved; no commit or GitHub publication was performed.
