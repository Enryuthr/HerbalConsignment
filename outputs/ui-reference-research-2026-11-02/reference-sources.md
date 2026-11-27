# Official mobile UI references for HerbalConsignment

Research date: 2 November 2026. Scope: Loyverse POS and Kasir Pintar Pro, for an older Indonesian owner recording pharmacy sales and customer payments on a phone.

Evidence consists of first-party help instructions and visually inspected, unmodified screenshots published by the vendors. These are native-app documentation references. I did not operate either native app, create an account, install software, submit a transaction, or verify accessibility on a physical phone. This note complements the separate REA investigation; it does not claim REA runtime observations.

## Published patterns observed

| Reference | Evidence and useful pattern | Limit |
| --- | --- | --- |
| Loyverse: phone layout | The official guide says smartphones default to a single-column list for readable item names; tablet defaults differ. Its phone screenshot shows item name on the left, price on the right, small identifying images, category selection, and search. [Official layout guide](https://help.loyverse.com/help/home-sale-screen-layouts) | The inspected phone screenshot is only 315 pixels wide. It supports layout observations, not a measured claim that its font sizes suit older users. |
| Loyverse: sale flow | Published steps separate product selection, quantity adjustment with +/−, payment, and the resulting total/change summary. Search accepts names or SKU. The inspected screenshots for this article use a landscape tablet layout. [Official sale guide](https://help.loyverse.com/help/make-sales) | Use the sequence as a reference; the two-pane tablet composition is unsuitable as a direct phone template. |
| Loyverse: repeat items | The phone Favorites guide allows selected items to be added directly to a ticket, reducing repeated category browsing. [Official Indonesian phone Favorites guide](https://help.loyverse.com/idn/help/favorites-on-smartphones) | A possible later convenience; the stated need does not yet justify a configurable Favorites feature. |
| Loyverse: saved work | Open Tickets are saved, editable orders awaiting completion; the guide includes ticket search and sorting. [Official Open Tickets guide](https://help.loyverse.com/help/open-tickets) | This source does not establish a receivables ledger or partial-payment accounting. Do not equate an unfinished order with an outstanding pharmacy balance. |
| Kasir Pintar: phone sales | The current Pro article describes item search, quantity changes, a review step, and payment. Published phone screens use product rows and a wide bottom “Lanjut” action with the selected-item count. Quantity editing is documented through a long press. [Official Pro sales guide, updated 23 April 2026](https://help.kasirpintar.co.id/knowledge-base/cara-mencetak-struk-pada-aplikasi-kasir-pintar/) | The many top-row icons and hidden quantity gesture deserve simplification for this owner. |
| Kasir Pintar: credit sale | Credit sales associate a customer and due date; an initial payment is optional. The published phone payment screen shows the amount prominently but also exposes restaurant and tax controls and an icon-only confirmation. [Official Pro credit-sale guide, updated 7 May 2026](https://help.kasirpintar.co.id/knowledge-base/cara-melakukan-transaksi-piutang/) | Separate customer-payment logic is relevant; restaurant/table controls are outside HerbalConsignment’s stated need. |
| Kasir Pintar: collecting payments | The unpaid list supports customer search, due-date filtering/sorting, named status and remaining Rupiah balances. Collection supports full settlement or installments, payment date/method, notes and payment history. Published phone images place customer and remaining balance above the payment form and use a wide “Simpan” button. The documented entry route is Sidebar → Manajemen → Hutang dan Piutang → Piutang. [Official receivables guide, updated 6 November 2025](https://help.kasirpintar.co.id/knowledge-base/fitur-manajemen-piutang/) | Its nested navigation is too indirect for a frequent owner task. Screens include 2023 example dates; documentation availability does not prove the newest installed app looks identical. |

## Transfer to HerbalConsignment — recommendations, not observed behavior

1. Make **Catat Penjualan** and **Terima Pembayaran** the two prominent daily actions. Keep a short, labeled navigation with access to pharmacy balances and history. This is a proposed adaptation of the documented sale/receivable separation, not a navigation pattern verified in either app.
2. For a sale, select the pharmacy, show the date, then use a one-column product list with full product names, available stock and visible quantity controls. Review the calculated amount before saving. A retail basket cannot be copied mechanically: consignment stock placement, units sold, receivables and actual cash receipt require separate meanings.
3. For payment, choose the pharmacy from an outstanding-balance list. Keep its name and balance visible while entering the amount and payment date. Present a plainly labeled **Lunasi** convenience action, show the balance that will remain, and confirm with **Simpan Pembayaran**. Retain any existing allocation and validation rules; their correctness was outside this source review.
4. Prefer text labels alongside familiar icons, visible quantity editing and a named save action. Avoid requiring long presses, memorized sidebar paths, or an unlabeled checkmark to complete the owner’s core work.
5. Prototype readable type, generous row spacing and approximately 48-pixel touch areas, then test the two tasks with the actual owner on their phone. These sizes are a design proposal, not dimensions measured from the vendor screenshots. Use status text as well as color and keep optional fields secondary.

## Three useful published screenshots

| Screenshot | Direct official asset | Local inspected copy |
| --- | --- | --- |
| Loyverse phone product list | [Phone list screenshot](https://help.loyverse.com/sites/default/files/layout-004-en.jpg) | `loyverse-phone-list-published.jpg` |
| Kasir Pintar unpaid customers | [Unpaid-list screenshot](https://help.kasirpintar.co.id/wp-content/uploads/2023/02/5.-Filter-List-Belum-Lunas-e1675918468454.jpeg) | `kasirpintar-unpaid-published.jpeg` |
| Kasir Pintar payment form | [Payment-form screenshot](https://help.kasirpintar.co.id/wp-content/uploads/2023/02/Lengkapi-data-e1675935623820.jpeg) | `kasirpintar-payment-form-published.jpeg` |

The local copies in this directory are reference evidence, not HerbalConsignment interface assets. Other inspected source screenshots are also saved with `-published` filenames. Green/orange annotation rectangles in these images were added by the vendors for their tutorials and should not be copied as UI decoration.

Skipped: native-app interaction, device usability testing, authentication, payment processing, pricing, account suitability and production changes. Risk: documentation can lag the installed app, and a visually simple reference alone does not validate consignment accounting or usability for this owner.
