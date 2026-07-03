# Repository Guidelines

## Project Structure & Module Organization

This is a Vite React app for herbal consignment tracking. Main UI code lives in `src/main.jsx`, with Supabase setup in `src/supabase.js` and reporting/data helpers in `src/reports.js`. Global styles are in `styles.css`; keep shared layout and responsive fixes there. Tests live in `tests/*.test.js`. Database setup is in `supabase/schema.sql`. Build output goes to `dist/` and is ignored.

## Build, Test, and Development Commands

- `npm run dev`: start the Vite dev server on all interfaces.
- `npm run build`: create a production build in `dist/`.
- `npm test`: run the Node-based regression tests.
- `npm run preview`: serve the built app locally for production-style checks.

Run `npm run build` before deployment-facing UI changes, and `npm test` after changing reports, totals, deletes, or data normalization.

## Coding Style & Naming Conventions

Use ES modules and React function components. Keep component names in PascalCase, helpers and variables in camelCase, and constants in UPPER_SNAKE_CASE only when they are true app constants. Match the existing 2-space indentation and compact JSX style. There is no separate lint or format script, so keep diffs small and consistent with nearby code. Prefer existing helpers in `src/reports.js` before adding new utilities.

## Testing Guidelines

Tests are plain Node scripts using assertions, not a separate test framework. Name new tests `tests/<feature>.test.js` and add them to the `npm test` script when needed. Keep tests focused on behavior with stable sample data. For UI-only CSS changes, at minimum run `npm run build`; manually verify affected desktop and mobile widths.

## Commit & Pull Request Guidelines

Recent history uses short imperative commits, often `feat: ...` or `Add ...`. Use concise messages like `fix: improve mobile workspace layout` or `Add payment report regression test`. Pull requests should include a brief summary, commands run, linked issue if any, and screenshots for visual changes. Note any Supabase schema or environment variable changes explicitly.

## Security & Configuration Tips

Keep secrets in `.env`; do not commit real Supabase keys. Mirror required keys in `.env.example` only as placeholder names. Apply `supabase/schema.sql` through Supabase when schema changes are intentional, and mention that in the PR.
