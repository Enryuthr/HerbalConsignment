# FIFA Herbal reliability and daily workflow improvements

User authorization: implement the six recommended improvements and simplify navigation. Father primarily records sales and payments.

Scope:
- Owner-only stock reconciliation against physical counts, plus historical negative-stock checks. No automatic stock corrections.
- Monthly cost/expense checks and recorded owner review; changes to the underlying source require another review.
- Pharmacy collection follow-ups, explicit agreed due dates, and printable/downloadable statements.
- Delivery batch numbers and expiry dates, with clearly labelled expected FEFO stock allocation. Existing records without dates remain unknown.
- Durable account/business-scoped pending transaction queue, safe idempotent retries, explicit failed/pending/saved states.
- Encrypted scheduled backups and an isolated restore verification workflow. External activation depends on available credentials; never invent credentials or purchase hosting.
- A simple daily home for sales and payments, remembered pharmacy, larger controls, progressive navigation, and clear save confirmation.

Preserve all prior uncommitted/staged changes. Reuse existing report calculations, transaction RPCs, draft recovery, and Indonesian/green themes. Add no chart dependency. Keep all historical records intact.

Status: app changes, operational database migration, and production deployment completed. Release `2026-11-01.1`, Vercel deployment `dpl_8ZqDbd7qWq9i9zWZq9b8DysefqZn` reached `READY`.

Live app: https://herbal-consignment.vercel.app/#page=Start

Father's workflow: Mulai → pilih apotek → Catat penjualan / Catat pembayaran → periksa rincian → Simpan. A visible confirmation distinguishes server storage from a pending upload. Other pages remain under Menu lainnya. Returning from an unfinished form preserves its pharmacy-specific draft.

The new operational tables have RLS. Counts and monthly review records are owner-only; pharmacy follow-ups are available to business members. Existing transaction history and historical prices remain intact. Physical counts do not automatically alter the ledger. Monthly review is a recorded owner check, not an accounting-period lock. Batch balances are explicitly estimated using FEFO because existing sales do not identify physical batches.

Backup activation remains pending. The encrypted workflow and local isolated restore verification are implemented and tested, but this turn did not publish the workflow to the default GitHub branch or configure its two private Actions secrets. No production backup has been claimed or created. Follow `docs/BACKUPS.md`; keep credentials out of chat and public files.

Validation and limits: see `VALIDATION.md` in this folder. Existing staged/uncommitted files were preserved; no local commit or GitHub publication was performed.
