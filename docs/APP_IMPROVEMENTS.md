# Ongoing app improvements

User goal: improve the frontend, UI/UX and backend continuously. The objective remains unfinished. The automatic goal reports usageLimited as of 2026-11-04; the manual continuation completed the release below. Individual releases are checkpoints, not a claim that all improvements are complete.

## Current priorities

1. Review expanded mobile fields near sticky form actions and native date clarity, preserving the compact entry flow and existing drafts.
2. Review remaining recording, offline retry, data validation, permissions and stock consistency for concrete gaps. Implement supported fixes with regressions rather than adding speculative features.
3. Review navigation/history friction and phone accessibility while preserving verified draft and filter recovery.
4. Review actual query plans and overlapping indexes before changing performance-related database structures. Restore isolated SQL testing when the local database engine is available.

## Release gates

- Focused regression checks and full `npm test`.
- Production build and whitespace check.
- Browser verification of relevant workflows at phone, tablet and desktop sizes, including staff permissions and offline/error cases where affected.
- Deploy to the existing Vercel project, require READY and verify live assets/version. Do not create production test transactions.

## Current checkpoint

- Last verified release when this goal began: 2026-11-03.2, detailed delivery confirmations.
- Repeat delivery and compact delivery form: shipped and verified as 2026-11-03.3, deployment dpl_4NZu4txMmcupZUJsGqvqNi81cYS8. All 15 test groups, build, browser checks and live asset checks passed.
- Backend metadata/permission/function-source baseline: checked read-only; see BACKEND_REVIEW.md. Isolated SQL tests are unavailable because Docker fails to start.
- Complete history loading under lower server limits and malformed/short/repeated responses, plus current-request loading feedback: shipped as 2026-11-03.4, deployment dpl_qGnUJxiAsjUofBBY2GWURBfn11Pa. All 17 test groups, build, capped-API browser cases and live asset checks passed.
- Startup rendering and offline-cache reconciliation: shipped as 2026-11-03.5, deployment dpl_3Bx7gv5enVrUtJVpzyMwUxB8z8oS (READY, production). All 18 test groups, build, controlled browser checks at 375/768/1440 px and canonical live asset/version checks pass. Unvisited tabs defer rendering; failed initial loads do not show zero stock; restrictive server-known roles are preserved in offline cache without changing snapshot age. Evidence in outputs/startup-cache-2026-11-03/VALIDATION.md.
- Auth initialization, login retry and local logout: shipped as 2026-11-03.6, deployment dpl_8z86oykjcKBoqu62tZBS3xP3njoa (READY, production). All 19 app test groups, build and 375/768/1440 px controlled browser checks pass. The real production client reaches the anonymous login screen without page errors; live files/version verified. Draft recovery survives token refresh and logout/login. Evidence in outputs/auth-2026-11-03/VALIDATION.md.
- Business membership refresh and explicit setup: shipped as 2026-11-03.8, deployment dpl_yajWoNMSrH4Vt4dJVoMNREAcPrQz (READY, production). All 20 app test groups, build, controlled browser cases and live asset/client-startup checks pass. Missing membership no longer silently creates a workspace or publishes zero reports. Drafts survive access loss/recovery; stale shortcut/filter selections are cleared; owner promotion waits for complete data. Evidence in outputs/business-access-2026-11-03/VALIDATION.md.
- Existing-edit permission changes and active business: shipped as 2026-11-04.1, deployment dpl_Fqgk5Nj4azYyD3exQSnGWCabqFMF (READY, production). All 21 app test groups, build, scoped whitespace, 375/768/1440 px controlled browser cases and live assets/startup checks pass. Visible edits return to Mulai on permission loss with recoverable drafts; hidden edits clear without redirecting another task; new entries stay open for staff. Expired context lookups keep the current business ID. Evidence/result IDs in outputs/edit-access-2026-11-03/VALIDATION.md; exporting the final extra browser bundle was blocked by the tool's approval policy.
- Broader backend/UX review: ongoing. No claim that the overall goal is complete.

## Next evidence checks

- Review mobile expanded notes near the sticky footer and date readability. Edit permission transitions, hidden-page navigation and active-business refresh scoping now have controlled verification; completely offline clients cannot learn new server-side changes until reconnection.
- Inspect remaining navigation/history friction with visited pages retained. Startup deferral and draft/filter retention are now verified.
- Review query plans and overlapping indexes before acting on performance-advisor notices. Do not drop indexes solely because the advisor calls them unused.
- Restore isolated SQL testing when the Docker startup issue is resolved; keep production transactions out of tests.

Physical phone/Safari checks require access to those environments and are not established by browser emulation.
