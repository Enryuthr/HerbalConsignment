# Startup and offline-cache verification — 2026-11-03

Released version: 2026-11-03.5. Deployment dpl_3Bx7gv5enVrUtJVpzyMwUxB8z8oS is READY / production. Canonical HTML, hashed JavaScript/CSS and service worker returned HTTP 200. App/cache version and compiled snapshot validation are present; fixture controls are absent.

## Scope

- Defer never-visited tabs. Keep visited pages mounted, preserving local filters and unfinished forms; inactive-page dialog visibility remains enforced.
- Hide shared stock/transaction pages until a complete server dataset or valid scoped snapshot is available. An initial loading failure is not a zero balance.
- Limit a fallback snapshot to its recorded role and any more restrictive server-known role. Do not promote incomplete staff data into owner financial reports. Persist owner-to-staff cache downgrades without changing the original snapshot time; remove obsolete cache when downgrade persistence fails.
- Reject malformed cached rows and timestamps. Ignore superseded business-context lookups before they can replace the current context or start obsolete data fetching.
- No database migration, grant, or server authorization changes. Completely offline clients cannot learn server-side access changes until reconnection.

## Automated checks

- Red checks reproduced hidden page calculations, malformed cached-row acceptance and false owner promotion before the fix.
- Focused offline, refresh and page-lifecycle tests pass.
- Full `npm test`: all 18 groups pass.
- Production build passes. Existing warning about a JS chunk above 500 kB remains; this change defers rendering, not downloading that chunk.
- Scoped whitespace check passes.

## Controlled Chromium checks

Actual app bundled against a local synthetic backend on loopback only. API responses capped at one row; no production records were created.

| Case | Result | Evidence ID suffix |
| --- | --- | --- |
| Fresh Mulai, 375 px, before | 18 page sections, 26 tables, 9 dialogs; DOM text 159,526 chars | fbad73a1460804655cedbb4816bec6f17fe1a588627f265a42cb664165a8a475 |
| Fresh Mulai, 375 px, after | 1 page section, 0 tables, 1 dialog; DOM text 32,021 chars | 21bff7333ae7c1d6057187002f0d54299f9f9c229a35bfdd37cd59da793afa67 |
| First load failure, stock | Error shown, stock table absent; recovery shows 2 positions / 23 units | ff88f8fca9e172460f3934082907ac03bce2e8517ee9a1faafdf7bbd159e5318 |
| Sales filter navigation | Selected pharmacy survives Sales → Payments → Sales | b568f6bce939de175fbf8aaeff81881674f734374e7efc988d04ee52e70657e9 |
| Delivery draft | Quantity 4 survives Escape → Mulai → reopen | 1510f61ec61595b26c0a05c8604e7ef467e38356732f4ca8d39abfd39c3d1968 |
| Server-known staff downgrade | Owner cache becomes staff; fully offline reload retains staff and original snapshot timestamp; owner pages absent in DOM | 91a78488169bac70fcb38c4d67dd9c5b139f034125f387c87e155fa0495b8a99 |
| Owner promotion / 768 px dark | Failed owner load keeps staff pages; full recovery restores owner reports and clears cached banner | 131d9ef1730fd5927821760ad3514550e5f9d5924cb51202225b5b2353c6f748 |
| Dashboard / 1440 px | First visit works; Enter expands a chart and displays its SVG | 0eab461030cb934b48743358c3186c6f47e7a0e06d55f15f5f1fcbdd28942931 |
| Payment / 768 px dark | First-visit save confirms Rp25,000; table has exactly 2 records including the seeded record | 512827c7947ca761d901653f697763581a4563072724631cfa3f4bfda5e56495 |
| Sale / 375 px | First-visit save confirms 1 unit / Rp90,000 and correct receipt | b2df8855d2181833ce4159000de351d1de0d02c9f464d1dd6883bd2f8bce3008 |
| Delivery / 375 px | First-visit save confirms 1 unit, correct product and quantity-only receipt | 2fb60234976add9f48f13f2e3373ec6c6e248f622c3a2c3e6b61cdbce0ef26cb |

Successful cases report no page errors. Screenshot inspections covered 375 px light forms, 768 px dark payments, and 1440 px light dashboard. Some preliminary scenarios timed out on incorrect test selectors; corrected selectors passed. Evidence export includes both these attempts and the successful reruns.

DOM counts are structural comparisons, not startup timing or physical-device measurements. Android/iOS and Safari were not tested. Isolated SQL runtime tests remain unavailable because Docker startup fails; no new SQL was introduced in this batch.

`evidence.json` contains the REA evidence export. The synthetic backend, controls and output folder are excluded from deployment.
