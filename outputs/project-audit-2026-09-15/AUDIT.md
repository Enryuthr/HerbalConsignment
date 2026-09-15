# HerbalConsignment improvement review

Reviewed 15 September 2026. Recommendations apply to the current local working tree and the connected Supabase project.

## Recommendation

Start with reliable transaction saves and stock integrity. Then improve the screens people use to find an apotek, check stock, record a sale, and collect a payment. Keep the existing React, Vite, Supabase, shared controls, and visual style.

Effort below is relative: **small** is a focused helper or screen change; **medium** crosses a few flows; **large** changes the transaction or data model. These are planning estimates, not implementation commitments.

## What was verified

- All seven existing test scripts passed with `npm.cmd test`.
- `npm.cmd run build` passed. The main JavaScript bundle is **640.19 kB**, or **189.99 kB gzip**; Vite reported its bundle-size warning.
- `git diff --check` passed. The working tree already had substantial uncommitted changes before this review.
- Read-only SQL found **5 negative stock positions, totaling 9 units below zero**, and **83 zero-stock positions** across the connected project. These are recorded balances; their causes and physical stock were not established.
- No empty sales reports or delivery batches were found. The checked sales/delivery item joins had no mismatched business IDs.
- All **13 public application tables** have row-level security enabled. Only inventory returns have a custom stock-validation trigger in the live database.
- `npm audit` reported **3 high and 1 moderate affected packages**. Dependency inspection places these in the Vite/Babel build toolchain; this review did not establish an exploit against the deployed application.
- Four screenshots below were generated from the current components with synthetic data. Desktop inspection used 1440 × 900 and mobile inspection used 375 × 812. The inspected mobile sales screen had no page-wide horizontal overflow, and the preview produced no captured console errors.

Application source and production data were not changed. The review generated a build, refreshed existing sample previews, and saved this report and screenshots.

## Fix first: backend and business logic

| Priority | Improvement | Evidence and impact | Effort |
|---|---|---|---|
| 1 | Save each sale/delivery in one database transaction | Both edit paths update a header, delete old lines, and insert replacements through separate requests. An offline failure reproduction confirmed that a failed replacement insert leaves the original delivery lines deleted. Move validation and writes into a database function so failure rolls back the whole operation. | Large |
| 1 | Enforce stock availability for every stock-changing path | Sale quantities are checked against browser data, but the live database only validates returns. Sales, delivery reductions/deletes, and returns need a shared concurrency-safe rule. Reconcile the five existing negative positions against source transactions separately. | Large |
| 1 | Generate record codes safely | `nextCode()` reads existing codes and calculates maximum + 1. Two callers reading the same list get the same next code; the read is also unpaginated. Assign codes in the database, keep uniqueness constraints, and use ID-based updates. Add request deduplication for safely retrying a save whose response was lost. | Medium |
| 2 | Correct the default business date | `today()` uses UTC. At 01:00 on 15 September in Jakarta, the current helper returns 14 September. Use the agreed business timezone and test the midnight boundary. This affects form defaults, monthly defaults, and daily summaries. | Small |
| 2 | Correct CSV escaping | `exportCsv()` uses JSON string escaping for CSV cells. A sample apotek name containing quotes produced backslash-escaped quotes instead of doubled CSV quotes. Round-trip quoted names, commas, and line breaks through a CSV parser, and handle formula-like text safely. | Small |

Sources: [saveDelivery and saveSale](C:/Users/User/HerbalConsignment/src/main.jsx:1502), [sale form stock limits](C:/Users/User/HerbalConsignment/src/main.jsx:723), [return validation trigger](C:/Users/User/HerbalConsignment/supabase/schema.sql:554), [nextCode](C:/Users/User/HerbalConsignment/src/main.jsx:1622), [today](C:/Users/User/HerbalConsignment/src/reports.js:16), [CSV export](C:/Users/User/HerbalConsignment/src/main.jsx:1821).

Database functions are already supported by the existing backend: [Supabase database functions](https://supabase.com/docs/guides/database/functions). CSV quoting rules are documented in [RFC 4180, section 2](https://datatracker.ietf.org/doc/html/rfc4180#section-2).

### Reporting decisions to resolve

These are visible inconsistencies or product choices, not all arithmetic bugs:

- **One filter should have one clear scope.** Finance applies an apotek filter to its first three figures and table, while the other figures remain business-wide. Reports also keep the summary business-wide while filtering tables. Explanatory text discloses this, but a consistent filter or a clearly separate business summary would be easier to use.
- **Align monthly performance comparisons.** Product sales follow the selected month, but the best-apotek and expense breakdowns use cumulative history. The current UI explicitly labels those as cumulative. Prefer selected-month performance for these comparisons; keep outstanding debt and ending stock cumulative.
- **Simplify the opening stock cost definition.** Prior-month returns reduce remaining stock cost but not the `modal` figure. In an offline example, ten units at cost 100 with two returned before the month produced 8 opening units, remaining cost 800, and a capital metric of 1,000. The current notes disclose this. A reconciled opening cost + deliveries figure would be more useful than carrying this exception forward.
- **Show actual cash movement separately from delivery value.** Finance currently includes delivered stock cost in a combined outflow figure and clearly warns that a delivery is not proof of payment. If actual cash management is required, record supplier payments with their own dates and amounts, then keep consignment transfers as stock movements.
- **Show the balance after a proposed payment.** Keep the current outstanding amount, add the projected remaining amount, and flag an overpayment before saving. Decide whether advance payments are part of the intended business workflow before restricting them.

Sources: [Finance](C:/Users/User/HerbalConsignment/src/main.jsx:948), [Reports](C:/Users/User/HerbalConsignment/src/main.jsx:982), [dashboard filtering](C:/Users/User/HerbalConsignment/src/reports.js:404), [monthly stock](C:/Users/User/HerbalConsignment/src/reports.js:233), [metric definitions](C:/Users/User/HerbalConsignment/src/metricLabels.js:14), [PaymentForm](C:/Users/User/HerbalConsignment/src/main.jsx:830).

## UI/UX: make daily work faster

| Priority | Change | Why it helps | Effort |
|---|---|---|---|
| 1 | Show stock exceptions | Inventory currently removes every row with remaining stock ≤ 0. Add visible Negative, Empty, Low, and Available states, with negative quantities marked as requiring reconciliation. The positive-only total should not look like the complete stock total. | Medium |
| 2 | Add apotek/status filters, quantity sorting, and pagination to Inventory | The screen currently has product search only and disables the shared table pagination. Reuse the existing lookup and 25-row table controls. Keep the search, filters, count, and total in one compact toolbar. | Small–medium |
| 2 | Add an attention section to the dashboard | Surface recorded stock exceptions, low-stock items, and largest unpaid balances with links to the existing apotek detail. Keep revenue, payments, debt, and profit prominent; put secondary cost calculations lower down. | Medium |
| 2 | Preserve form drafts | In the sample preview, typing a sale note, pressing Escape, and reopening the form lost the note without warning. Keep an in-session draft or confirm dismissal only when a form has changes. Existing failed-save value preservation is useful and should remain. | Small–medium |
| 2 | Shorten mobile sale records | One sample record with long names occupies much of the viewport. Put product, apotek, quantity, and sale value first; reveal secondary details on demand. Keep edit/delete actions clearly associated with the record. | Medium |
| 3 | Make searchable selectors more discoverable | Use action-specific placeholders such as “Cari apotek” and “Cari produk.” Keep the existing accessible combobox rather than adding another selection component. | Small |

Sources: [Inventory](C:/Users/User/HerbalConsignment/src/main.jsx:555), [Dashboard](C:/Users/User/HerbalConsignment/src/main.jsx:335), [Dialog](C:/Users/User/HerbalConsignment/src/main.jsx:1112), [Sales](C:/Users/User/HerbalConsignment/src/main.jsx:673), [Lookup](C:/Users/User/HerbalConsignment/src/main.jsx:1221).

## Security, performance, and maintenance

1. **Patch the dependency advisories.** The affected installed packages are Browserslist 4.28.4, Nano ID 3.3.15, PostCSS 8.5.15, and baseline-browser-mapping 2.10.38. The audit reports fixes available. Refresh the affected lockfile entries and rerun tests/build/audit. These are build-tool dependencies; their severity labels do not demonstrate production exploitability.
2. **Reduce unnecessary database function exposure.** Supabase flags four authorization helper functions as executable by anonymous users and signed-in users. Review their grants and move internal helpers to a private schema where appropriate. Preserve their required use by RLS policies; switching every function to security invoker without checking policy recursion would be unsafe. See the [Supabase function exposure advisor](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable).
3. **Review password protection.** The live advisor reports leaked-password protection disabled. Enable it if available for the project's plan and auth configuration. See [Supabase password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).
4. **Enforce relationships within a business.** Existing foreign keys establish that the referenced product, apotek, and parent document exist, but do not pair their IDs with `business_id`. Use composite constraints or validated database writes to prevent inconsistent cross-business references. No mismatched sales/delivery item joins were found in the live read-only check.
5. **Make audit history part of the write.** `logAudit()` runs after mutations and only logs a warning if its insert fails. Record actor and useful before/after values within the same transaction. For financial records that need correction history, consider explicit reversal/void operations rather than irreversible removal.
6. **Load and calculate only what is needed.** The owner refresh fetches 12 tables every 30 seconds, plus on focus and after saves. Hidden page components stay mounted and repeat reporting work. Cache business context for the session, prevent overlapping refreshes from applying stale results, refresh affected data after writes, and share computed lookups. Measure before introducing more infrastructure.
7. **Use the database advisors selectively.** The current performance report lists 11 unindexed foreign keys, 15 auth-expression warnings, and 40 overlapping-policy findings. Review actual queries and execution plans before adding/removing indexes. The three “unused index” notices alone are not a reason to delete foreign-key support indexes.
8. **Make important failures testable.** Several existing tests match source text rather than exercising database behavior. Add focused checks for partial-write failure, simultaneous stock changes, business ownership, month boundaries, timezone defaults, and CSV round-trips. Extract database operations from `main.jsx` into one small module when doing the transaction work; no broad framework rewrite is necessary.
9. **Make releases and recovery reproducible.** Add a simple test/build CI check and versioned database migrations. Document and verify a backup/restore procedure. The README still describes a Backup tab absent from current navigation. No production restore was attempted or verified in this review.

Sources: [refresh](C:/Users/User/HerbalConsignment/src/main.jsx:172), [mounted pages](C:/Users/User/HerbalConsignment/src/main.jsx:237), [loadAll](C:/Users/User/HerbalConsignment/src/main.jsx:1389), [audit logging](C:/Users/User/HerbalConsignment/src/main.jsx:1616), [schema](C:/Users/User/HerbalConsignment/supabase/schema.sql:89), [current tests](C:/Users/User/HerbalConsignment/tests/delivery-save.test.js:4), [README](C:/Users/User/HerbalConsignment/README.md:41).

### Small complexity cuts

- `shrink:` use one shared form submission lock. `FormGrid` and `useSubmitLock` both maintain pending state; consolidate while preserving save feedback and successful-form reset.
- `shrink:` filter the existing stock rows directly. Inventory constructs every product/apotek pair even when that intermediate result will not be used.
- `delete:` remove the four-line `stockAt()` forwarding wrapper and call `availableStock()` directly at its callers.

The wrapper deletion alone has a measurable net of **−4 lines, 0 dependencies**. Other cleanup savings depend on the final implementation. Keep the existing stack and shared UI controls.

## Screen evidence

These screenshots use **synthetic records**, not production transactions. The production URL failed with a connection reset during browser access; this is not evidence of a production outage. The local preview renders current components but replaces backend writes and some application-level routing callbacks, so it cannot establish production save or end-to-end routing correctness.

### 1. Desktop dashboard — usable, but priorities could be clearer

Consistent colors, readable money formatting, named quick actions, and metric explanations are strengths. Secondary cost information competes with the figures needed for daily decisions. Add a visible attention section and reduce the number of equally prominent figures. Full contrast compliance and screen-reader behavior were not tested.

![Current desktop dashboard with sample data](C:/Users/User/HerbalConsignment/outputs/project-audit-2026-09-15/01-dashboard-desktop.png)

### 2. Desktop inventory — readable, but missing operational filters

The page explicitly says it only shows positive stock, matching the source filter. It has no apotek or stock-state control. The helper text and metric also occupy separate grid cells that spread a small toolbar over two rows. Add exception visibility and a compact filter toolbar.

![Current inventory screen with sample data](C:/Users/User/HerbalConsignment/outputs/project-audit-2026-09-15/02-inventory-desktop.png)

### 3. Mobile sale form — clear layout, weak draft recovery

Labels and controls fit the inspected mobile viewport, and the sale total/save action are clear for one line. The form discarded an entered note after Escape and reopening. Preserve drafts. Multi-line forms with the on-screen keyboard and assistive technology still need device testing.

![Current mobile sale form with sample data](C:/Users/User/HerbalConsignment/outputs/project-audit-2026-09-15/03-sale-mobile.png)

### 4. Mobile sales list — readable, but each record is tall

The bottom navigation and labeled record layout work in the inspected sample. Long apotek and product names make a record tall and push secondary actions below the initial viewport. A compact summary with expandable details would speed scanning. No page-wide horizontal overflow or captured console errors were found in this inspected preview.

![Current mobile sales list with sample data](C:/Users/User/HerbalConsignment/outputs/project-audit-2026-09-15/04-sales-mobile.png)

## Suggested order

1. **Reliability:** atomic saves, stock guards, safe codes/retries, reconciliation of existing negative records.
2. **Quick correctness fixes:** timezone, CSV quoting, dependency patches, and focused regression coverage.
3. **Daily workflow:** stock filters/exceptions, dashboard attention, draft preservation, compact mobile records.
4. **Reporting and maintenance:** consistent filter scope, reconciled cost definitions, actual cash tracking if needed, durable audit records, measured performance work, migrations and recovery checks.

Later, add expiry/batch tracking, payment allocation/aging, or sellable stock returns only if those reflect the actual workflow. Accurate aging needs due dates and payment allocation; expiry alerts need recorded batch expiry dates.
