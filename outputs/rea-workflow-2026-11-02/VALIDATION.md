# REA-guided workflow refinements

Release: 2026-11-02.6

Applied the remaining practical recommendations from the UI reference study:

- Chosen products display their full name in a readable row. Tap Ganti to reopen the existing search control. New rows open the chooser immediately.
- Sales and delivery share the same product entry. Quantity, stock limits, recorded prices and optional batch/expiry fields retain their existing behavior.
- Stock hints are shorter, redundant product/page headings are removed, and save/back buttons stretch to a consistent height.
- Sales/payment history leads with the transaction information. Its dated Rincian disclosure contains code, secondary metadata and owner-only correction actions.
- Staff sales use the same readable mobile layout without exposing owner corrections or profit.

No dependencies, report calculations, database schema or transaction APIs were changed.

## Checks

- All 15 `npm test` groups passed.
- Focused form-draft tests cover full product names, initial picker visibility, revealing invalid selections, retained quantities and same-product historical prices, and clearing old prices when selecting a different product.
- Rendering tests verify that payment corrections stay inside Rincian and staff permissions remain intact.
- Production build passed; the existing large JavaScript chunk advisory remains.
- `git diff --check` passed, with Windows line-ending notices only.

## REA browser evidence

All scenarios used the real React UI against an isolated local sample-data backend. No production financial transactions were written.

| Scenario | Observed result | Evidence |
| --- | --- | --- |
| Sales at 375 px | Full long product name; keyboard Ganti; changing product retained quantity; two-product total and confirmed receipt reconciled to Rp 300.000 | `ev_2b6188c3bcafb262ee3c74c35bde11e4c9bf8e867512d70f599f6b392535c314` |
| Payments at 375 px | Corrections hidden until Rincian; keyboard expansion and edit worked; replacing Rp 50.000 with Rp 40.000 correctly previewed Rp 140.000 remaining and confirmed the corrected receipt | `ev_38fa439f048ee412f0bddf90ce6df03d9c083f9f548ee807e8351109b2212427` |
| Sales at 375 px, dark | Reload preserved the chosen product and 3 units; saving the restored draft confirmed Rp 45.000; sales corrections remained available through Rincian | `ev_e995bdab88dfd7886531421b891d50f26f27518f0aac659fd238663f488591c7` |
| Sales at 1440 px | Full product name, quantity controls and summary readable together | `ev_bbaa810d014315fe11530549e7fa0db2f1194acdcbc84079eae075bdede82775` |
| Staff payments at 768 px, dark | Rincian opens; owner edit/cancel and creator controls absent | `ev_5bc7cd41422c94be04fd644987ba853b910ab5626e72dec20a0e18267ebf417f` |
| Delivery at 768 px | Product selection and quantity work with the existing optional lot/expiry controls | `ev_2e1974ad9b118bf002c36e91af720f1b7394963ea7c0fdbf66bd88623e1cf260` |

All six scenarios completed without page errors. Capture records: `browser-evidence.json`. Saved previews: `sale-phone.png`, `payments-phone.png`, `sale-desktop.png`.

## Limits

Checks used desktop Chrome with emulated viewports, not physical phones or Safari. Production authentication and real transaction writes were not exercised. Delivery lot entry was inspected but not submitted in the browser.

## Production

- Production alias: https://herbal-consignment.vercel.app/
- Deployment: `dpl_EXSdTUckuhQVXT67aFste6ZUUfTv`; target `production`; state `READY`.
- Canonical page, JavaScript, CSS and service worker each returned HTTP 200.
- The published bundle contains release `2026-11-02.6` and the readable product controls. Matching CSS and service-worker cache version were verified.
- Synthetic fixture controls are absent from the production bundle. Preview/evidence files remain under the deployment-ignored `outputs/` directory.
