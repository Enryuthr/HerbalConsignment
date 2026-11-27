# Delivery, sales and payment as the main tasks

Release: 2026-11-03.1

- Mulai now shows Catat pengiriman, Catat penjualan and Catat pembayaran in that order.
- The desktop primary navigation and mobile bottom navigation prioritize Mulai, Pengiriman, Penjualan and Pembayaran. Menu remains available; Stok remains accessible from Mulai and Menu.
- The delivery shortcut reuses the existing form and prefills the selected apotek.
- Delivery now has the same Kembali action as sales/payments. It returns to Mulai while retaining the draft. Save/update buttons explicitly name pengiriman.
- Tablet button spacing keeps the three task names readable; decorative arrows are hidden on intermediate widths.

No database schema, transaction prices, stock calculations or financial formulas changed.

## Verification

The new regression checks failed against the previous implementation and passed after the change. All 15 test groups passed. Production build and whitespace checks passed; the existing JavaScript chunk advisory and Windows line-ending notices remain.

REA exercised the real UI against an isolated local sample-data backend:

| Scenario | Result | Evidence |
| --- | --- | --- |
| Owner, 375 px | All three shortcuts; delivery prefilled apotek; Back preserved product, 3 units and notes; delivery opened from bottom navigation; saving listed the shipment and raised stock from 23 to 26; sales/payment shortcuts still opened their forms; exit returned to Mulai | `ev_d2a07c68463f8078de422892e2d28cd70945540bd77db314a35defa7bfb85ddd` |
| Staff, 768 px, dark | Delivery shortcut and prefilled form available; Back worked; Stok remained accessible through Mulai | `ev_57cd6baebaafbc1e9636a8748afde432ec479b4f0182e4b151116d9952ce78dd` |
| Owner, 1440 px | Three prominent actions and revised sidebar ordering | `ev_b3a89c55a85b8821eeccee16309c9aabfc16280497de7d9d8bc0cf27551a92fb` |
| Staff, 768 px, dark, final spacing | All three names readable without overlapping arrows | `ev_e7217e401fba83857383cc8110eeb96ea0a92f68c9fa3b8fd36406e0935d7adc` |

All scenarios completed without page errors. The sample-data control bar in preview screenshots is absent from production. Full captures: `browser-evidence.json`. Saved previews: `mulai-phone.png`, `mulai-desktop.png`, `mulai-tablet-dark.png`.

## Limits

Browser checks used emulated viewports, not physical phones. No production transactions were written during testing.

## Production

- Production alias: https://herbal-consignment.vercel.app/
- Deployment: `dpl_DpXRhGQzsQASWKykRGbP6bodG7ts`; target `production`; state `READY`.
- The first attempt failed with a network fetch error after upload. Retrying the same verified source succeeded.
- Canonical page, JavaScript, CSS and service worker each returned HTTP 200.
- Live JavaScript contains release `2026-11-03.1`, Catat pengiriman, the primary task order Start/Deliveries/Sales/Payments, and the named delivery save action. The matching service-worker cache version was verified.
- Synthetic fixture controls are absent from the production bundle. Preview/evidence files remain excluded through `outputs/` in `.vercelignore`.
