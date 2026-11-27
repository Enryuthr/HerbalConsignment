# FIFA Herbal improvement validation — 2026-11-01

Release: `2026-11-01.1`.

## Completed checks

- Full `npm test`: all 14 regression groups pass, including reconciliation, unchanged reporting, historical prices, offline snapshots/queue, encryption, forms, navigation, UI labels, and exports.
- `npm run build`: passes. Vite reports the existing single JavaScript chunk above 500 kB; there is no new charting dependency.
- Source `git diff --check`: passes, with Windows line-ending notices only.
- Isolated PostgreSQL 17: bootstrap, baseline, every versioned migration, existing transaction/enforcement assertions, and the new operational assertions pass. The database test report is `database-test.json`.
- Concurrent oversell and code-generation tests pass against that isolated database.
- A real encrypted application backup round trip passes locally: 19 restored table row counts, row checksums, and foreign keys match. Test data and an ephemeral test key were used; this was not a production backup.

## Browser checks

Controlled Chrome scenarios use the actual app and forms against a synthetic local Supabase substitute. The substitute is excluded from deployment. Viewports: 375, 768, and 1440 pixels, including dark theme.

- Record a sale and customer payment online; correct pharmacy, totals, and server-save confirmation.
- Save a sale offline, reload, return online: the pending entry survives and is sent once.
- Save a payment offline, reload, return online: one new payment is confirmed and the pending queue clears.
- Switch between two pharmacies while editing: their notes and sale lines remain separate. Return without clearing, reopen, and recover the selected pharmacy's draft.
- Keyboard navigation reaches the save action inside the native dialog.
- Owner monthly review: confirm the three checks, save, and show that the source hash still matches after refresh.
- Owner physical count of zero saves and shows the expected variance; it does not silently change stock.
- Collection follow-up saves an explicit next-contact date and leaves the unagreed due date empty. Statement totals match sales and receipts.
- CSV statement action triggers the correctly named browser download; the capture tool intentionally cancels downloads. CSV contents and escaping are covered by regression tests.
- Batch/expiry details distinguish dated batches from unknown dates and describe estimated FEFO allocation.
- No application page errors were recorded in completed scenarios.

Screenshots: `home-375.png`, `sale-draft-375.png`, `home-1440.png`, `owner-review-dark-768.png`, and `collections-1440.png`. Browser evidence is retained in `browser-evidence.json`.

## Production

- Applied `operational_controls` only to the existing active Supabase project `juebqjnzyzxezkquvmjt`. No synthetic transactions were written to production.
- Confirmed all three new tables have RLS; anonymous RPC execution, direct authenticated review insertion, and direct access to the private delivery helper are denied.
- Supabase advisor reports eight intentional authenticated security-definer transaction APIs. The new API enforces business membership/owner permissions; regression tests cover access denial. Pre-existing leaked-password protection remains disabled: https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection . Authentication settings were not changed in this task.
- Vercel deployment `dpl_8ZqDbd7qWq9i9zWZq9b8DysefqZn`, target production, state `READY`.
- Canonical page, current JavaScript, and `/sw.js` return HTTP 200. Live JavaScript contains the new release, daily home, operational RPC, and pending queue; fixture controls are absent. Worker version is `herbal-shell-2026-11-01.1`.
- The real production login page also renders at 375 pixels without application page errors; see `production-login-375.png`.
- Closed the task's local preview server and removed its verified, isolated PostgreSQL container and synthetic encrypted archive after testing. Evidence files remain in this folder.

Live app: https://herbal-consignment.vercel.app/#page=Start

## Remaining activation and verification limits

- Daily production backups are not active from this work. Publish the reviewed workflow and matching source/migrations to the default GitHub branch, configure `HERBAL_BACKUP_DATABASE_URL` and `HERBAL_BACKUP_ENCRYPTION_KEY` privately, and run a first manual backup/restore check. See `docs/BACKUPS.md`.
- Backup scope is application records, not Supabase Auth passwords/sessions, Storage files, or platform settings.
- Actual sales/payments were tested in the controlled browser environment. Live authenticated business screens were not available to this automation, so production verification uses the real public page, assets, worker, and schema/access metadata.
- No physical phone, native print preview, or installed home-screen app test was performed. Offline availability requires a prior successful online load and permitted browser storage; browser storage clearing removes local drafts and pending entries.
