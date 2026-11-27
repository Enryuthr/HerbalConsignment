# FIFA Herbal: UI references and user ratings

Research date: 2 November 2026, Asia/Jakarta.

## Recommendation

Use a **mobile-first pharmacy account workspace**. The daily sequence should be: choose an apotek, record sold quantities or money received, then see the remaining balance and history. Use Loyverse's readable phone product lists for sales and Kasir Pintar's customer-payment composition for collecting money. Consignloop supplies a useful live reference for consistent page structure, but its retailer-to-consignor payout model differs from FIFA Herbal's supplier-to-pharmacy receivables.

This is a design recommendation from the evidence below, not a claim that one vendor is objectively best for this owner.

Open [the visual reference board](reference-board.html) for the accepted screen captures. Detailed [official-source notes](reference-sources.md) and [review-rating notes](ratings-note.md) are saved alongside this report.

## User-review comparison

These are explicit Capterra ease-of-use ratings from the same platform, retrieved on 2 November 2026. They are an illustrative shortlist, not a market-wide UI league table.

| Product | Overall / 5 | Ease of use / 5 | Reviews |
| --- | ---: | ---: | ---: |
| [Loyverse POS](https://www.capterra.com/p/150632/Loyverse-POS/reviews/) | 4.8 | 4.8 | 458 |
| [SimpleConsign](https://www.capterra.com/p/121828/SimpleConsign/reviews/) | 4.7 | 4.7 | 355 |
| [ConsignCloud](https://www.capterra.com/p/144157/ConsignCloud/reviews/) | 4.6 | 4.5 | 52 |

Loyverse leads this sample on the displayed ease score. The ratings concern the whole product experience and do not isolate visual design, mobile accessibility, older users, or Indonesian pharmacy consignment. A small numerical gap does not establish a meaningful advantage for this owner. GetApp displayed some different counts/scores, so its values were not mixed into this table.

Retrieval limit: exact review pages were available through the search tool's indexed platform content, reported crawled on the research day. Direct access was blocked or could not be rendered. Treat these as retrieved review-page figures rather than a live browser verification; counts and ratings can change.

## References and transferable patterns

| Reference | What was actually examined | Useful adaptation |
| --- | --- | --- |
| [Consignloop live demo](https://app.consignloop.com/?demo=1) | REA opened its sample-store dashboard and navigated to the sales form. The dashboard had a short named sidebar, a bounded summary, and separate task actions. The empty sales screen separated item search from sale details, with price and submission disabled in that state. | A coherent visual system and focused task pages. Keep owner reporting separate from routine recording. Do not import commission splits, payouts, or 90-day consignment rules into FIFA Herbal. |
| [Loyverse phone layouts](https://help.loyverse.com/help/home-sale-screen-layouts) and [sales guide](https://help.loyverse.com/help/make-sales) | First-party published phone/tablet screenshots and instructions. The phone guide favors a list to keep names readable; the sales guide documents selection, quantity adjustment and payment as a sequence. | One-column product rows with full names, available quantities and visible quantity controls. Avoid copying a tablet image grid onto a phone. |
| [Kasir Pintar receivables](https://help.kasirpintar.co.id/knowledge-base/fitur-manajemen-piutang/) | First-party published phone screenshots and payment instructions. Customer and remaining balance sit together; payment entry, full settlement and installment history are documented. | Keep apotek and outstanding balance visible above a focused amount entry and a plainly labeled save action. Avoid its deeply nested navigation and unrelated cash-drawer/restaurant controls. |

Kasir Pintar's published images contain tutorial highlights and older sample dates. Those colored annotation rectangles are not interface decoration to copy. Neither native app was installed or operated in this research.

## Current payment-screen findings

REA captured the current FIFA Herbal source running locally with synthetic records at 375 × 812. These are representative interface captures, not a live authenticated account audit.

| Observed in the capture | Proposed change |
| --- | --- |
| Two headings describe the same payment page, followed by a tall filter panel before the transaction list. | One title, compact period/filter controls, then concise transaction rows. |
| The payment form starts with date and apotek before reaching the main amount entry. | Apotek and balance as compact context at the top, followed by the amount as the main field. Keep today's date as the default. |
| A large debt card and another amount/balance preview repeat information at different levels. | One visible initial balance and one concise remaining-balance preview while entering an amount. |
| Optional notes are always expanded, and the save controls are at the lower edge of the first viewport. | Put optional date/notes controls under Details and use a persistent, clearly named save action with phone safe-area/keyboard handling. |
| Transaction cards give code, creator, date and actions comparable visual emphasis to apotek and money. | Lead with apotek, amount and date; put secondary metadata and correction actions in expandable details. |

Retain the existing useful behavior: editable full-payment amounts, separate customer credits, confirmed versus queued status, recoverable drafts, stock constraints, historical prices, and Back returning to Mulai. A visual revision must preserve those rules. Any overdue classification requires an explicitly recorded/agreed due date.

## Suggested next design scope

Start with two coordinated screens: **Catat penjualan** and **Terima pembayaran**. Keep the green identity and use a consistent type/spacing scale, restrained borders, readable product/customer names, and one dominant action per task. Reporting can remain available separately.

Before applying broadly, test three tasks with the owner on his phone: record sold quantities, record a partial payment, and find the remaining balance. Compare completion, mistakes and requests for help. This owner test is more decisive than a general review average.

## REA evidence and limits

- Consignloop dashboard: `ev_c2992d53943c4aa239563f485261ec62ba9a858087f5650ab243888b9492e53d`.
- Consignloop sales form: `ev_6269e8eca107ddd3e3693dd7ccba0b9aa8ef688f8ad42b0be37d60cedcddfa3c`.
- FIFA Herbal payment list: `ev_12b737761addbde498af74b3ac1ff27ba7d2fd5fa6402afd62d8bddddee0943b`.
- FIFA Herbal payment form: `ev_52df067939fbc3e94be68db7645a20246df64c823a8eb5b2a05d78f80e670e68`.
- Full accepted capture records are in `browser-evidence.json`; matching PNGs are in this folder.

Later attempts to enter Consignloop's payout flow and Loyverse's demo did not complete browser navigation. A read-only REA diagnostic found the active Codex registration healthy, and direct HTTP requests reached the sites, but those checks do not establish app interaction. No payout or Loyverse Back Office workflow is claimed as verified.

No accounts were created, no external payment or sale was submitted, and no production code or deployment was changed. Native-app behavior and physical-device accessibility remain untested.
