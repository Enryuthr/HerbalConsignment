# Sidebar spacing fix — 2026-10-19.2

- Cause: navigation buttons inherited centered text alignment, so wrapped labels appeared indented relative to single-line labels.
- Change: `text-align: left` in the existing shared sidebar/mobile-menu button rule. No layout or data logic changes.
- Existing navigation regression test passed; production build passed. Existing bundle-size warning remains.
- Browser checked at 1440 px, 1074 px (wrapped payment labels), and 375 px (phone menu). Wrapped labels align left with neighboring labels; no horizontal page overflow on phones.
- Screenshots: `desktop.png`, `wrapped-sidebar.png`, `mobile-menu.png`.
- Full data/report tests were not rerun for this CSS-only fix. Physical-device rendering was not checked.

Production deployment `dpl_3xK1Mbq1NVpG1H1yHsVBmoBvR5fk` reported READY. Canonical page and stylesheet returned HTTP 200; the deployed script contains release `2026-10-19.2`. The signed-in dashboard shows left-aligned payment labels, including wrapped labels, at the same text start as neighboring menu entries. Screenshot: `production.png`. Temporary preview tab and server were closed; viewport override reset.
