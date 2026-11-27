# Encrypted daily application backups

The workflow `.github/workflows/backup.yml` takes an application-data backup at 02:15 Jakarta, keeps the encrypted artifact for 14 days, and verifies restoration in a separate temporary PostgreSQL 17 database. A failed restore check fails the job but retains the encrypted backup for investigation.

The archive is encrypted with AES-256-GCM before upload. Its consistent PostgreSQL snapshot includes `public` and `private` table data, document prices, void history, audit records, request IDs, and operational records. Verification compares every table's row count and row checksum and validates its foreign keys. Restore verification refuses a production hostname.

## Required private configuration

Publish the reviewed source files, schema/migrations, scripts, and workflow to the repository's default branch. Do not include `outputs/`, `.env`, or backup archives in that commit.

In [GitHub Actions secrets](https://github.com/Enryuthr/HerbalConsignment/settings/secrets/actions), configure:

- `HERBAL_BACKUP_DATABASE_URL`: the PostgreSQL connection URL from the existing Supabase project's Connect panel. This is a private database credential, not `VITE_SUPABASE_URL` or a publishable app key. Use a direct connection or session pooler, not transaction pooling, because an exported snapshot stays open during the dump.
- `HERBAL_BACKUP_ENCRYPTION_KEY`: a random key of at least 32 characters. Generate one privately, for example with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"`. Keep a separate copy in a password manager. Losing this key makes existing backups unrecoverable.

Never put either credential in a `VITE_` variable, a tracked file, a workflow log, or a chat message.

Run the workflow manually once from the Actions tab. Confirm both the backup and restore-verification steps pass before relying on the schedule. Download an encrypted artifact and retain a copy outside GitHub if a longer recovery window is needed.

## Scope and recovery

This protects application records. Supabase Auth passwords, active sessions, Storage files, and platform configuration are outside this archive. Test restores create placeholder Auth IDs only, so the application's foreign keys can be checked without copying login credentials. Full project disaster recovery still needs an Auth/Storage recovery plan or the provider's platform backups.

The encrypted manifest records source-file hashes and the workflow commit. Use the matching source revision to verify an older backup. Data is never restored automatically into production. Production recovery requires an explicitly selected target and a separately reviewed recovery procedure.

Local commands use only explicit environment variables:

```text
node scripts/backup-db.mjs backup .backups/manual.hcb
node scripts/backup-db.mjs verify .backups/manual.hcb
```

`backup` reads `HERBAL_BACKUP_DATABASE_URL`; `verify` reads `HERBAL_RESTORE_DATABASE_URL` and accepts only loopback hosts. Both read `HERBAL_BACKUP_ENCRYPTION_KEY`. If PostgreSQL clients are supplied by a local Docker container, set `HERBAL_BACKUP_DOCKER_CONTAINER` to that container's name or ID. Only the necessary PostgreSQL connection variables are forwarded to the container.
