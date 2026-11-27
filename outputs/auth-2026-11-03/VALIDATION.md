# Auth and account lifecycle — 2026-11-03

Released 2026-11-03.6. Deployment dpl_8z86oykjcKBoqu62tZBS3xP3njoa is READY / production. Canonical HTML, hashed JavaScript/CSS and worker return HTTP 200; app/cache versions, local logout scope and auth progress text are present; fixture controls are absent.

## Changes

- App initialization consumes the provider's INITIAL_SESSION event, removing the competing getSession result that could hold startup or overwrite a later signed-out state. The synchronous subscription only updates React state and is unsubscribed on cleanup.
- Login and registration use a native form, required fields, Enter submission and distinct submit-button actions. Pending requests disable controls; a ref also protects against rapid repeated calls. Network failures and provider-returned errors display existing localized messages and preserve the entered values. Email is trimmed, passwords are unchanged.
- Confirmation resend shares the same pending/error handling and rejects an empty email before sending.
- Logout explicitly uses local session scope, handles returned and thrown errors, and prevents duplicate requests. It clears only the current user's offline snapshot after a successful logout. Drafts and queued writes are preserved for the same account.
- No schema, auth-provider settings, dependencies, password policy or subscription-plan changes.

## References checked

- Installed supabase-js and auth-js: 2.108.2. GoTrueClient.onAuthStateChange / _emitInitialSession confirms the initial event is emitted by the subscription, including null when no usable session exists.
- [Auth event reference](https://supabase.com/docs/reference/javascript/auth-onauthstatechange), [initialization reference](https://supabase.com/docs/reference/javascript/auth-initialize), [local/global logout scopes](https://supabase.com/docs/reference/javascript/auth-signout), and the provider changelog checked on 2026-11-03.

## Automated verification

The new auth regression failed on the old startup path, which stayed on the loading shell after INITIAL_SESSION while its independent lookup remained pending.

All 19 app test groups and the production build pass. Focused tests exercise initial/sign-in/token-refresh/sign-out events, changing account keys, cleanup, single-flight login, password preservation, provider and thrown errors, signup/resend routing, local logout scope, retry and user-scoped snapshot cleanup. Whitespace check passes. The existing >500 kB JavaScript bundle warning remains.

## Controlled Chromium verification

Real app against a local synthetic backend. Auth calls have an artificial 650 ms delay to exercise pending UI. No production accounts, emails or transactions were created. Each successful scenario reported no page errors.

| Case | Result | REA evidence |
| --- | --- | --- |
| Login, 375 px light | Enter submits; pending controls disable; simulated network failure is localized; values remain; retry enters Mulai; exactly two requests total | ev_33fff7b4cb188f4e848c365652a1b668b5e39e974c1c752ddc870f52f121d500 |
| Signup/resend, 768 px dark | Invalid email is stopped by native validation with zero requests; valid signup and resend each issue one request and show the correct status | ev_bc73690a71f0425a9d239fa0fc90331bbb1adf77994ad702bc03cfc5681d0774 |
| Session/logout/draft, 1440 px light | Open delivery draft keeps quantity 4 through TOKEN_REFRESHED; logout failure shows retry; successful logout/login restores the same user's draft with the recovery notice | ev_0e3d7007295cf06352921fb48eec0a56362053669f5d10bc692f90eed795ddc6 |

Screenshots inspected at all three widths. `evidence.json` includes these scenarios and earlier evidence in the same REA session. The preview folder is excluded from deployment.

The production app's real Supabase client also reached the anonymous login screen at 375 px, displaying 2026-11-03.6 with no page errors. Evidence: ev_89abdb72dbff465235453632915e91de2ebd2bce5d2e1e76efb695de03aade44. No credentials were entered or submitted on production.

## Limits

Physical phones and Safari are unverified. Browser request/error behavior here uses a controlled provider substitute; it does not prove real password/email delivery or remote session revocation. Production anonymous initialization is verified separately. Completely offline clients cannot learn server-side role/access changes until reconnecting.

Docker was rechecked: the local Linux-engine pipe is unavailable, and no local psql/initdb command was found. SQL/concurrency runtime tests remain unavailable. No Docker reset/restart or production database mutations were attempted in this batch.
