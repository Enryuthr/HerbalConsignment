# Complete data loading and refresh ordering

Release: 2026-11-03.4. This is a second checkpoint under the ongoing app-improvement goal.

## Changes

- The loader no longer assumes every API page can contain 1,000 rows. It advances by the actual number received and uses the first page's exact count when available; without count metadata it continues to an empty page.
- Business filters and created_at/primary-key ordering remain on every page.
- Missing/non-array responses, missing row identities, repeated pages and reads that end before the declared count raise an error instead of yielding partial report totals.
- Older overlapping refreshes cannot clear the loading state while the current refresh is still pending. Existing guards continue to reject old data/errors/snapshots and prevent stale saved-record confirmations.
- Removed an unreachable duplicate return from refresh.

No database schema, grants, business records, prices or accounting formulas changed.

## Tests

- Added data-loading assertions that failed against the previous implementation, then passed: 2,505 records, a 333-row server cap, absent count metadata, page failures, malformed responses, premature empty pages, repeated identities, member composite identity, optional schemas, business filters and ordering.
- Added a deferred-request race regression that failed before the loading-state fix, then passed. It also checks that superseded requests do not publish data/errors/snapshots or unlock a pending receipt.
- All 17 npm test groups passed. Build and whitespace check passed; the existing large-chunk advisory remains.

## Browser verification

The actual React UI ran with a local backend deliberately capped to one row per API page and no count metadata.

| Scenario | Result | Evidence |
| --- | --- | --- |
| Owner, 375 px | Complete last-delivery products loaded despite the cap: 25 units copied, then editable to 26 | `ev_76d7ca3071c3e7d9fe17df041f55db5279f9587b967f760200d65cff30754cae` |
| Owner, 1440 px | A later delivery-item page fails; dashboard totals remain hidden; after recovery the error panel clears and complete stock totals 23 units | `ev_a1e7908ef1bb4b6367a710b4b4b98fef729f6eb97148155735ecb7602e2590c6` |
| Staff, 768 px, dark | Both inventory products load and show the complete 23-unit total | `ev_f28d9be3e8a1f3fec689ff9cd094fdd44af68bce53b06b78722024a0f3467615` |

All scenarios completed with no page errors. Full captures: browser-evidence.json. Production transactions were not used for tests.

## Limits

SQL regression execution remains unavailable because the local Docker engine fails during startup. These changes affect the API client rather than SQL/RLS; live database review was read-only. Physical phones and Safari were not tested.

## Production

- Deployment dpl_qGnUJxiAsjUofBBY2GWURBfn11Pa, target production, state READY.
- https://herbal-consignment.vercel.app/ and its JavaScript, CSS and service worker returned HTTP 200.
- Live version 2026-11-03.4, incomplete/repeated-page guards, retained repeat-delivery action and matching cache version were verified. Synthetic fixture controls are absent from production.
- Saved previews: capped-api-phone.png and recovered-dashboard-desktop.png.
