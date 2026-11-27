# Compact dashboard — 2026-10-19.3

- Six headline cards remain visible; their secondary values open via native “Rincian” disclosures. Other pages keep their existing card layout.
- All nine chart panels start collapsed and open independently. Existing rankings, point details, filters, and calculation tables remain available inside them.
- Stock queues start collapsed, with low-stock and unsold-stock counts visible in the summary. No calculation, database, or transaction changes.
- Full ten-group `npm test` suite passed, including updated default-collapse rendering assertions. `npm run build` and `git diff --check` passed. Existing bundle-size warning remains.
- Browser verified at 1440, 768, and 375 pixels. Phone cards use two columns; chart summaries use one. No horizontal page overflow.
- Enter, Space, click/tap controls, and keyboard Tab order checked. Closed chart contents are skipped by Tab. Opening one chart leaves other charts closed.
- Checked expanded phone profit SVG sizing, month changes, negative profit, the six-row calculation table, 10-to-20 ranking expansion, separate credit details, stock navigation, and dark mode. No browser errors/warnings observed.
- Production deployment `dpl_7j8zQHap3zgqJVmZN1SHER2JGTXU` reported READY. Canonical page and `/assets/index-DZiJxQ4d.js` returned HTTP 200; release 2026-10-19.3 confirmed.
- Signed-in live dashboard starts with six cards, nine closed chart disclosures, six closed card breakdowns, and closed stock queues with counts. Live profit chart and card details agree at Rp 5,873,000 and margin 22.6%. Opening/closing verified; restored the compact view afterwards.
- Production screenshot: `production.png`. Preview tab/server closed and viewport override reset.
- Physical handset testing was not performed.

Production: https://herbal-consignment.vercel.app/#page=Dashboard
