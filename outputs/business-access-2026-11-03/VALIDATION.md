# Business access and explicit setup — 2026-11-03

Released 2026-11-03.8. Deployment dpl_yajWoNMSrH4Vt4dJVoMNREAcPrQz is READY / production. Canonical HTML, hashed JS/CSS and worker return HTTP 200; app/cache versions, access guard and explicit setup action are present. The compiled client points to the audited Supabase project, and fixture controls are absent.

## Evidence and changes

- The old no-membership path performed two writes automatically: business upsert and owner-membership upsert. A regression reproduced this before the change. It could open an unrelated empty workspace after membership removal.
- Access lookup now reports `business_access_required` without creating anything. An explicit **Buat usaha sendiri** action performs setup, with one request at a time and retryable errors. If the user already owns a business, its name and records are retained; only the missing owner membership is restored.
- Every successful dataset refresh checks the signed-in user's membership from the freshly loaded, scoped business_members rows. Cached role context no longer determines permissions alone. A missing/invalid membership hides the workspace, stops the old write scope, clears the offline snapshot and existing receipt, and shows a persistent access message. It does not delete drafts or the durable outbox.
- Staff downgrades remove owner-only financial arrays and other members' profile rows from in-memory/cache projections. Staff-to-owner promotion fetches complete owner data before publishing owner reports, and rechecks membership on that dataset.
- A known denial prevents fallback to the old cache. A later confirmed membership recovery is distinguished from a subsequent data-load failure. Superseded refreshes cannot clear a newer session or cache.
- A denial also clears stale shortcut actions and pharmacy/product selections, preserving the reporting month and saved drafts. Verification caught a stale shortcut reopening a form after recovery; that action is now reset before another workspace can load.
- Successful refreshes clear stale error messages. Refresh failures use the persistent error panel without a duplicate toast.
- Existing null-business/legacy loader interface is retained. No new dependency, schema, migration, role grant or provider configuration change.

## Verification

All 20 app test groups, production build and scoped whitespace check pass. The existing >500 kB bundle warning remains. Regression coverage includes missing/wrong-business/invalid-role membership, active downgrades/promotions, complete owner costs after promotion, repeated creation taps, creation failure/retry, owned-name preservation, lost-access cleanup, forbidden cached fallback, membership recovery with loading failure, and stale-denial races.

Production SELECT/INSERT/UPDATE policy definitions were inspected read-only: users can read their own membership; business owners can read their own business; business creation is scoped to auth.uid(); restoring an owner membership requires ownership of that business. These checks support the client flow but do not replace SQL runtime tests.

## Controlled browser evidence

Actual app against a local synthetic backend with a one-row API cap and modeled membership visibility. No production account memberships or transactions were changed.

| Case | Result | REA evidence |
| --- | --- | --- |
| 375 px setup/retry | No initial writes; no empty report; explicit setup pending state; network failure allows retry; new own workspace opens only after successful setup | ev_a86ed2d97ebcb41f742fe710ca055a15fc7bdac6e8f5051b59c48eb4218774b9 |
| 768 px dark access loss/reload/recovery | Stock is hidden on membership loss; reload stays gated with zero setup writes; restored staff access returns 2 positions / 23 units; delivery draft quantity 4 survives | ev_b1a3d41b74bf633ead08b8769d69c71aeafa6654c0e9f81c9706d237c4bfcdb0 |
| 1440 px existing owned business | Explicit setup performs only the membership write, retains existing records and shows 23 units | ev_4882278969247c302931c500b5cad9dee07ae818a3b774e73994daffa3766280 |
| 1440 px role changes | Owner dashboard closes on downgrade, owner finance navigation disappears, and promotion restores owner controls and the dashboard after the complete load | ev_847fd669ee022dd097294b771371cbe2c651de2fba40b8f93c27fc7736db6e8e |
| Final 375 px recovery | Access warning clears, no stale access toast remains, and stock returns to 23 units | ev_d2b453caec5b7f4017ab2a89d7b5a899d2d5378e590c1d36e618d8214ec19c69 |
| Open-form 375 px recovery | Access loss closes an open delivery form, recovery does not launch a stale form, and reopening restores quantity 4 | ev_f37b2f7cbc603f2de67eb1d9ae675a3ee47cae53921ee1c342d87f7c41507bf8 |

All listed business-access scenarios passed without page errors. Screenshots inspected at 375/768/1440 px. evidence.json includes session evidence, including earlier release cases. Preview controls are excluded from deployment.

The production real client reaches the anonymous login form at 375 px, displaying 2026-11-03.8 without page errors: ev_410a7968a799bb9379c5ab6e410f4cb5457a344cd2c134299c581995c9e5698a. No credentials or memberships were submitted on production. The evidence bundle also retains the pre-fix open-form case that exposed the stale shortcut.

## Limits

Physical devices/Safari and isolated SQL runtime/concurrency tests remain unverified. The local Docker engine is unavailable; no reset or production test writes were used. Browser policy behavior is modeled, not a real permission-revocation test. Access changes are detected at the next successful refresh; a fully offline client cannot learn new server-side changes. In-flight writes remain subject to server authorization and normal outbox retry behavior.
