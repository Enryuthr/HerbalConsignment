# Metric wording audit

Implemented 2026-09-09. Calculations, filters, permissions, database fields and internal keys are unchanged by this audit. Existing working-tree changes were preserved.

| Old label | New label | Calculation / source |
|---|---|---|
| Omzet / Sales value | Sales revenue (Rp) | Sales items: quantity sold × recorded selling price. Missing prices fall back to the current product price. |
| Profit (sales/pharmacy) / Gross profit | Sales profit (Rp) | Sales revenue minus sold units × purchase price; before stock losses and expenses. |
| Net profit | Profit after losses & expenses (Rp) | Sales profit minus damaged/expired return cost and recorded business expenses. |
| Top net margin by product (Rp) | Products by profit after stock losses (Rp) | Sum sales profit minus damaged/expired return cost by product, descending. Shared expenses excluded; amount, not percentage. |
| Cash earned (summary) | Payments less sold cost & expenses (Rp) | Payments received minus sold-stock purchase cost minus expenses. No stock-loss deduction. |
| Cash earned (pharmacy report) | Payments less sold stock cost (Rp) | Pharmacy payments minus its sold-stock purchase cost. Expenses and losses excluded. |
| Cash in | Payments received (Rp) | Recorded payment amounts in the ledger's selected period/pharmacy. |
| Cash out | Expenses + delivered stock cost (Rp) | Recorded expenses plus delivery quantity × purchase price. Deliveries are valuations, not payment records. |
| Net cash / Net | Payments less expenses & deliveries (Rp) | Ledger payments minus recorded expenses and delivery purchase-cost valuations. |
| Capital cost | Stock cost before sales & returns (Rp) | Monthly: prior delivered cost less prior sold cost, plus this month's delivered cost. Prior returns are not deducted. Without a month: delivered cost in the range. |
| Monthly capital sent | Delivered stock at cost (Rp) | Delivery quantity × purchase price within the activity period. |
| Cost of sold items | Sold stock at cost (Rp) | Sold units × purchase price within the activity period. |
| Stock value | Remaining stock at selling price (Rp) | Remaining quantity × current product selling price. |
| Inventory / Remaining / Last stock | Remaining stock (units) / Opening stock (units) | Deliveries less sales and returns; monthly closing/opening balances. Date ranges exclude earlier movements. |
| Unpaid balance / Receivables | Sales less payments (Rp) | Sales revenue less payments; negative means payments exceed sales. |
| Best pharmacy | Pharmacies by sales revenue (Rp) | Revenue summed by pharmacy, descending. |
| Top selling products | Products by units sold | Quantity sold summed by product, descending. |
| Slow moving stock | Unsold stock by units remaining | Positive remaining stock and zero sold units in the activity period; descending remaining quantity. |
| Low stock products | Stock with 1–5 units remaining | Positive remaining quantity at most five, ascending, per product/pharmacy. |
| Monthly omzet trend | Sales revenue by month (Rp) | Latest six months containing sales, ignoring the selected period. |

## Trace and period boundaries

- `src/reports.js`: `sales` joins sales items to their report's date/pharmacy; `deliveries` joins delivery items to batch date/pharmacy. `priceFor` uses recorded prices, falling back to the current product when missing.
- `stockReportRows` / `monthlyStockReportRows`: selected-month activity plus opening stock; custom date ranges use only in-range movements. Purchase-cost and current-selling-price valuations are distinguished in headings.
- `balanceReportRows`: monthly sales and payments are cumulative through month-end. Custom date ranges exclude earlier sales and payments; this is a period difference, not cumulative outstanding debt.
- `totals`: all pharmacies, even when a pharmacy is selected. Profit uses selected-period stock rows and expenses; payments use the balance period. `pharmacyMoneyRows` combines cumulative monthly payments with selected-month sold cost.
- `financeCashbookRows`: selected-period payments, expenses and delivery valuations; pharmacy filtering excludes shared expenses. The first three Finance cards follow this ledger; the other cards use all-pharmacy totals.
- `dashboardInsight`: product units, pharmacy revenue, positive balances and expense-category rankings are cumulative through the selected month. Product profit and unsold-stock conditions use selected-month stock activity. Lists retain the existing 15-row limit.
- Sales, Deliveries, Payments, Returns and Expenses lists filter by selected month and retain their existing pharmacy filters. Inventory and pharmacy details use all recorded activity. Individual transaction values describe their dated record.
- Export helpers retain row keys and values. Stock/balance CSV headers now describe measures and periods. Summary CSV records scope, period and definitions and no longer describes all-time/custom-range data as the current month's report.

## Calculation concerns left unchanged

1. Finance delivery valuations cannot establish actual cash paid. The data has no corresponding purchase-payment linkage in this calculation.
2. Monthly summary/pharmacy payment-minus-cost metrics mix cumulative payments with selected-month costs. They should not be interpreted as cash flow or profit.
3. Monthly capital `modal` omits prior returns, potentially overstating opening purchase cost. Its intended accounting purpose cannot be established from code.
4. Custom date-range stock and sales-minus-payments exclude opening history; they are period changes, not closing balances.
5. Some dashboard rankings are cumulative while profit/activity cards are monthly. Summary totals ignore pharmacy filtering; the UI now discloses these scopes.
6. Historical rows missing transaction prices fall back to current product prices; current inventory selling values also move with product price changes.

## Verification

- `npm test`: all seven scripts passed, including the new metric/export/render regression check.
- `npm run build`: passed; existing large-chunk advisory remains.
- `git diff --check`: passed (line-ending notices only).
- Browser layout QA: Dashboard, Finance, Reports, Inventory, Movements, Sales, Products, Pharmacies and PharmacyDetail at 375, 768 and 1440 pixels: 27 checks, no page-wide horizontal overflow, no numeric-header alignment failures. Visually inspected mobile Finance/Reports/Inventory, tablet Sales and desktop Dashboard. Expanded the native metric explanation successfully. Dense tables retain contained horizontal scrolling.
- QA uses the actual React components rendered with synthetic records, not authenticated production data. It covers labels/layouts rather than live transaction submission.
- Nine generated CSV samples were checked across month, all-time and custom-range headings, including negative balances and the distinct pharmacy cash formula. Samples contain synthetic data only. Regenerate layouts and exports with `node tests/metric-labels.test.js --render`.
- Not deployed: the workspace includes unrelated pending changes; this audit does not validate those changes for release.
