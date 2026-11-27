# Backend review checkpoint — 3 November 2026

Target is the existing HerbalConsignment project identified by the app configuration. Review queries were read-only; no production business records were created or changed.

## Verified

- All 17 public application tables have row-level security enabled.
- Private operation-request and code-counter tables grant no direct SELECT/INSERT/UPDATE/DELETE access to authenticated users; anonymous SELECT is also denied.
- Public transaction functions deny anonymous execution and pin an empty search path.
- All 21 live public/private function bodies match the schema/migrations after line-ending normalization. This includes the original delivery implementation explicitly moved and renamed to private.save_delivery_base by the operational-controls migration. Source matching is not a substitute for executing the SQL regression suite.
- Dataset metadata includes approximately 1,548 delivery-item and 1,134 sales-item rows, so multi-page loading is relevant to the current app.

## Shipped reliability improvements

- Release 2026-11-03.4 strengthens loading against a lower server cap, missing count metadata, malformed responses, short reads and repeated pages. Business scoping, stable ordering and error propagation are preserved. Tests cover 2,505 records, 333-row limits and absent metadata. A real-UI fixture with a one-row API cap loaded complete inventory and recovered from a later-page failure without zero dashboard totals.
- Older overlapping refreshes can no longer hide the current request's loading state. A deferred-request regression verifies data, errors, cache writes and pending receipt freshness.
- All 17 app test groups and build passed. The source/function/permission review remains distinct from executing SQL role/concurrency regressions.

## Advisor findings to review

- Eight authenticated SECURITY DEFINER RPCs are intentional transaction endpoints. Their anonymous grants and search paths are restricted. Validate role/business guards with the isolated SQL suite before changing privilege architecture. [Advisor documentation](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable).
- Leaked-password protection is disabled. The provider documents it as a Pro-and-above feature; account-plan/configuration review is required, without an automatic paid upgrade. [Password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).
- The performance advisor lists 23 foreign keys without a full covering index, plus 8 unused indexes. These are informational findings. Review actual query plans and existing overlapping indexes before adding or removing indexes. The largest current application table occupies approximately 1.1 MB. [Foreign-key index guidance](https://supabase.com/docs/guides/database/database-linter?lint=0001_unindexed_foreign_keys), [unused-index guidance](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index).

## Local database verification constraint

Docker Desktop was initially stopped. Starting the installed app failed during inference-manager initialization because its Docker/run/dockerInference endpoint could not be accessed. The database test query could not connect to the Linux engine. No Docker factory reset or production test transactions were performed. The SQL/concurrency regression suite remains unverified in this review.

The overall frontend/UI/UX/backend improvement goal remains active.

2026-11-03.6 verification recheck: Docker's Linux-engine pipe is still unavailable, and psql/initdb are not on PATH. The local SQL suite remains unavailable; this auth/UI batch introduces no SQL or provider configuration changes. Auth startup, pending/error handling and local logout have 19 passing app test groups plus controlled browser evidence; see outputs/auth-2026-11-03/VALIDATION.md.

2026-11-03.8 access review: live SELECT/INSERT/UPDATE policies for businesses and business_members were checked read-only. Client refreshes now verify the current user's membership from the complete loaded dataset; creation is explicit and reuses an owned business without overwriting its name. Role downgrades also remove other members' cached profile rows. All 20 app test groups, build and controlled access-loss/recovery/setup cases pass. Production deployment dpl_yajWoNMSrH4Vt4dJVoMNREAcPrQz is READY and uses the audited database project. No SQL, grant or provider setting was changed; isolated SQL runtime tests remain unverified. See outputs/business-access-2026-11-03/VALIDATION.md.

2026-11-04.1 recording review: client edit forms now follow current owner permission without discarding drafts or redirecting another active page. Active-business membership queries include both user_id and business_id across context-expiry and invite-settlement retries. A read-only live membership-pair query returned one scoped row. All 21 app test groups, build, controlled browser cases and live asset/startup checks pass; deployment dpl_Fqgk5Nj4azYyD3exQSnGWCabqFMF is READY. Backend write authorization remains unchanged, and SQL runtime/concurrency tests remain unverified. See outputs/edit-access-2026-11-03/VALIDATION.md.
