# Minimalist home screen — 2026-11-02

Scope: simplify the Start screen and shared header/draft wording while preserving transaction behavior, all figures, existing compact dashboards, offline protection, and the Indonesian green theme.

Changes:
- One apotek selector, with outstanding bills or customer credit and recorded stock shown as two labelled values.
- Removed repeated headings, numbered instructions, duplicate apotek names, and descriptions beneath the sales/payment actions.
- Shortened secondary navigation to Riwayat apotek, Tagihan, and Stok.
- Kept save-status and queue guidance inside a keyboard-accessible, collapsed Bantuan disclosure.
- Reduced the shared brand caption and draft-recovery copy. Buttons retain readable labels and touch sizes.

Verification:
- Full `npm test`: all 14 regression groups pass. Updated the existing rendering assertion to match the shorter Apotek label.
- Final production build passes. The pre-existing Vite warning about a JavaScript chunk above 500 kB remains.
- Source `git diff --check` passes; Windows line-ending notices only.
- Actual app against the isolated synthetic browser backend: selected-apotek home at 375 pixels; complete sale and payment saves at 1440 pixels; empty state, dark theme, and opening Bantuan with Enter at 768 pixels. No application page errors in completed scenarios.
- Saved screenshots: `mobile-375.png`, `desktop-1440.png`, `tablet-dark-768.png`. Full browser evidence: `browser-evidence.json`.
- The first preview attempt could not reach a network-restricted local server. Relaunched only the owned preview server with the needed local network access, confirmed HTTP 200, and completed browser verification.

Release `2026-11-02.1` deployed to https://herbal-consignment.vercel.app/#page=Start . Vercel deployment `dpl_8nSTwWvp5Bx32NDNrQFXUhyiRzjA` is `READY`, target `production`.

Canonical page, current JavaScript, and service worker return HTTP 200. The live bundle contains the shorter home screen, Bantuan, and both recording actions; the old repeated instructions and synthetic fixture controls are absent. Worker cache version is `herbal-shell-2026-11-02.1`. No production transactions were written during verification.

The owned local preview server was closed after verification. Source was deployed directly using the existing Vercel link; no local commit or GitHub publication was performed.

Limits: responsive browser checks only, no physical-phone test or signed-in production transaction test. No database/schema change was needed. Existing staged and uncommitted files were preserved.
