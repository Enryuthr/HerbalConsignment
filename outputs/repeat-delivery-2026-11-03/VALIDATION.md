# Repeat delivery and compact delivery form

Release 2026-11-03.3. This is a checkpoint of the ongoing frontend/UI/UX/backend improvement goal.

- Ulangi pengiriman terakhir copies only active, available product IDs and quantities from the selected apotek's latest non-voided delivery. Duplicate product rows from separate old lots are merged.
- A new draft uses today's Jakarta date and a fresh request ID. Historical costs, batch/expiry, notes and record IDs are excluded. Saving remains explicit. Replacing unfinished fields requires confirmation.
- The delivery form places apotek/products first, collapses date/notes, shows restored-draft status, and keeps a quantity/save footer visible.
- Existing edit, owner/staff permissions, confirmed receipts and offline behavior remain.

## Verification

- All 15 test groups and the production build passed. Added coverage for latest/voided/pharmacy selection, missing products, invalid quantities, nonmutation, omitted historical metadata, fresh draft identity/date, explicit save, replacement cancellation/acceptance and reload recovery.
- Browser at 375 px: copied 25 units without saving, changed to 26, returned to Mulai and restored the draft, revealed a collapsed invalid required date, saved exactly one new delivery and saw its confirmed 26 units. Evidence `ev_887ed58b9ff502fcceaaf20ef12cc0a50bd79b916959923066118e6c818ab566`.
- Staff/dark at 768 px: copied, adjusted and displayed the compact form/summary. Evidence `ev_24c45f62906b5d3fe21c1e9896119f0bfc0bffe102a11bc381019ea51b969bfe`.
- Owner at 1440 px: readable product names, copy action and summary. Evidence `ev_587183c8979b641538c1b28b0e097db2d22e86e58e4bdd6e24668ffcb71d52f9`.
- Final scenarios had no page errors. The bundle retains a corrected preliminary locator failure that matched optional expiry fields as well as the transaction date.

## Production

- Deployment `dpl_4NZu4txMmcupZUJsGqvqNi81cYS8`, target production, state READY.
- https://herbal-consignment.vercel.app/ and its JS/CSS/service worker returned HTTP 200.
- Live version 2026-11-03.3, repeat action, delivery summary styles and matching cache were verified. Synthetic fixture controls are absent from the production bundle.

Physical phones/Safari were not tested. Production business transactions were not written during validation. Broader backend review remains in progress in docs/APP_IMPROVEMENTS.md.
