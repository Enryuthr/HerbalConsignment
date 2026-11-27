# Edit permissions and active business — 2026-11-03–04

Released 2026-11-04.1. Deployment dpl_Fqgk5Nj4azYyD3exQSnGWCabqFMF is READY / production. Canonical HTML, hashed JS/CSS and worker return HTTP 200. App/cache versions, hidden-page permission comparison and permission feedback are present. The client points to the audited database project; synthetic controls and clock changes are absent.

## Changes and scope

- Delivery, sales and payment edit dialogs are immediately hidden when owner editing permission is lost. The page clears its edit/open state and returns to Mulai, without running the form's cancel/reset action.
- Owner edit drafts remain scoped in session storage and recover if owner permission returns. Already closed edits do not redirect navigation. New recordings remain available to staff and keep their entered values.
- Hidden recording pages also receive edit-permission changes through the memoized page wrapper. They clear forbidden edit state without redirecting the user's current page. Reopening history after browser Back no longer bounces to Mulai.
- A brief status explains the owner-to-staff change. Server authorization remains the authority for all writes; this change does not cancel a request already accepted by the server.
- Expired business-context refreshes pass the active business ID into membership lookup. Both the initial lookup and invitation-settlement retry use that ID. A newer membership cannot silently replace the active workspace or its draft. Missing access stays an access failure instead of selecting another company.
- Initial lookup with no active context keeps the existing newest-membership selection. This is not a new business-switching interface or a persisted selection across a fresh login/reload.
- No dependency, database migration, grant or provider-setting change.

## Automated verification

Red regressions reproduced an edit dialog staying open after permission loss and a scoped membership lookup selecting another, newer business. The refresh caller also failed to pass the current business ID before the fix.

All 21 app test groups and production build pass. New component checks exercise all three real pages/forms: immediate dialog gating, return to Mulai, preserved edit drafts, recovery after permission restoration, no redirect for already closed edits, and continued new entry. Membership tests cover default selection, active scoping, invitation retries and removal without workspace switching. Refresh tests cover the caller's business ID and permission status message. Scoped whitespace check passes.

The production membership-pair query was executed read-only and returned one matching pair. It checks the live schema/filter shape; it is not a real-user permission revocation test. No production user membership or transaction was changed.

## Controlled Chromium evidence

The real app was bundled against the synthetic backend. Role changes are simulated using server membership rows. The active-context case advances only the test browser's Date.now by six minutes so expiration is deterministic; this is not a performance timing measurement.

| Case | Result | Evidence |
| --- | --- | --- |
| Delivery edit, 375 px light | Owner-to-staff change closes edit and reaches actual Mulai; restoring owner and reopening recovers typed notes | ev_c0568a45cf6761a4fa3cd30d4ec792f3e22448bf06c8690c5181a4c128e9fd62 |
| Sales edit, 768 px dark | Same closure/Mulai/recovery behavior for the sale draft | ev_14dfacf20897db7d8dd50cef136779476f06acf2e8e61158835593ca1c5eaaa4 |
| Payment edit, 1440 px light | Same closure/Mulai/recovery behavior for payment notes and original amount | ev_9ade3c65c7bacc8d83a9e35262f60aa9788cd45087daeeb5c7760fdc88eb09a4 |
| New payment, 375 px dark | Staff downgrade keeps the new form open, Rp25,000 and notes retained, no extra payment created | ev_c7923dab88890d3a2457e9c69b58385aff13b19e47407eeffb7548fdd5f1802d |
| Active business, 768 px light | A newer other-business membership plus expired context still queries the original business; the open delivery notes survive, and Mulai retains the same apotek / 23 units | ev_086aa3c99a10c5907f70f94c0b09b5be7d581e623f77f72370ac21fd0ef5af97 |
| Hidden delivery edit, 375 px light | Browser Back, hidden-page downgrade, history revisit stays on Pengiriman; restoring owner recovers notes | ev_ecfc923e9bc64a20d097a82305e4f1834046be6cc0b3e7a16e6006afe72d2f08 |
| Hidden sales edit, 768 px dark | Same navigation stability and recovered notes on Penjualan | ev_8fcc6697a517513b45147e15338edcbc500ef9ed5851ab0f4a333afed9d50d20 |
| Hidden payment edit, 1440 px light | Same navigation stability and recovered notes on Pembayaran | ev_de933fad42d87da3bbb822a006b067aa47261f829e8c28a78f2170da3efde543 |

All listed cases passed with no page errors. Screenshots inspected at 375/768/1440 px. Keyboard activation was exercised for existing-record actions. Preliminary pointer attempts were obstructed by the synthetic controls; the controls were compacted, and the phone new-entry pointer scenario passed. evidence.json retains preliminary captures as well as successful reruns. Preview controls and artifacts are excluded from deployment.

The browser-Back case reproduced a redirect to Mulai before the hidden-page fix (ev_1cf9d7cf5f1328762558b4633b04d40b98ac5a2d822d6d71f202846a119e79fa). New component checks cover hidden-page cleanup without navigation, and the page-memo test confirms permission changes reach hidden forms while ordinary hidden refreshes stay skipped. All 21 groups and the build passed again after that fix. The final rerun IDs above are retained in tool results; exporting a separate final evidence bundle was blocked with `MCP tool call requires approval, but approval policy is never`. The earlier evidence.json export remains intact. The local preview was restarted after the session change, following confirmed missing process/listener state.

Production anonymous startup also passes with the real client at 375 px, showing 2026-11-04.1 and no page errors: ev_c06b0d996523d0aff7ca802ed9a2a3474c0f360ec8ac8c7aa3a42229f840175a. No credentials, membership changes or transactions were submitted on production.

## Limits and next checks

Physical phones/Safari and isolated SQL runtime/concurrency checks remain unverified. No real authentication credentials or permission changes were used on production. Existing backend write permissions were not changed.

Mobile screenshots show an expanded notes field close to the sticky footer; review field visibility/scroll padding and native date clarity in a separate UI check. This batch changes no form layout CSS.
