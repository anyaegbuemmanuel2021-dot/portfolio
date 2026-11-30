# Database safety and migration policy

The production database is the source of truth for portfolio content, articles, leads,
admin settings, social publishing records and media metadata. Application deploys must
not reset, recreate, truncate or reseed existing production data.

## Migration rules

1. Every schema change is a new, sequential file in `server/migrations/`
   (for example, `019_add_example_field.sql`). Never edit or rename a migration
   that may already have run in any environment.
2. Migrations are recorded in `migration_history` with a SHA-256 checksum.
   Unexpected checksum drift stops migration/startup. The explicitly documented
   legacy exception for `018_article_background_music.sql` is logged as a warning
   and is never replayed.
3. PostgreSQL migrations take a transaction-scoped advisory lock and re-check the
   migration ledger after acquiring it. This prevents multiple app instances from
   racing to apply the same pending migration.
4. Each migration and its ledger entry commit in the same transaction. If a
   statement fails, the migration and its ledger entry roll back together.
5. Prefer additive, backward-compatible changes: add nullable columns/tables and
   indexes first; deploy code that can read old and new shapes; backfill in bounded
   batches; enforce constraints only after validating existing rows.
6. Never put production data in seed defaults. Seeds may insert missing defaults,
   but must not overwrite admin-created or admin-edited rows.
7. Destructive changes require a separate reviewed migration, a tested recovery
   plan and an explicit maintenance window. Do not combine destructive cleanup
   with routine schema migrations.

## Backup policy

The repository includes `scripts/backup-postgres.sh`, `scripts/restore-postgres.sh`
and `.github/workflows/backup-postgres.yml` (scheduled daily at 02:30 UTC and
available for manual runs). The workflow fails clearly when required repository
secrets are missing; a green run therefore requires the backup steps to complete.

- Create an encrypted PostgreSQL custom-format backup before every production
  schema migration or bulk data change. The daily workflow is an additional safety
  net, not a replacement for the pre-migration backup.
- Configure these GitHub Actions repository secrets for the scheduled workflow:
  `NEON_BACKUP_DATABASE_URL` (direct PostgreSQL URL), `BACKUP_ENCRYPTION_PASSPHRASE`,
  `DBRIJ_BACKUP_BUCKET`, `DBRIJ_BACKUP_KEY_ID` and `DBRIJ_BACKUP_KEY_SECRET`.
  The workflow sets the Dbrij endpoint and region explicitly. Never commit secrets or dump files. A failed preflight means secrets need configuration; it never reports a skipped backup as successful.
- The backup script checks that the dump can be listed, encrypts it with AES-256,
  uploads it to the private bucket and checks the uploaded object's size and
  integrity sidecar objects. Keep the encryption passphrase separately from the
  bucket credentials.
- Retain backups according to the script's configured policy (default 56 days,
  with at least 4 retained backups). Do not prune the only known-good backup.
- After important releases, perform a restore drill into a separate, empty
  staging database. Verify row counts and key records before considering the
  backup strategy proven. Never run a restore drill against production.
- Keep media/object-storage backups separate from PostgreSQL backups. Database
  dumps contain media metadata, not the bytes stored in Cloudinary or other
  object storage.

## Safe production change procedure

1. Review the migration SQL and application compatibility.
2. Confirm the target is the intended production database.
3. Run `bash scripts/backup-postgres.sh` and retain the printed backup object key.
4. Confirm the backup object and its `.sha256` and `.hmac` sidecars exist.
5. Apply the release/migration. The application migration runner is transactional
   and concurrency-safe; it does not create the external backup itself.
6. Run `npm run verify:production`, inspect the migration ledger, and verify
   representative content in the admin and public site.
7. If recovery is needed, restore only to a verified target after checking the
   backup integrity. `scripts/restore-postgres.sh` requires
   `CONFIRM_DATABASE_RESTORE=YES` because restore can overwrite target objects.
8. Record the deployment commit, migration versions and backup object key.

## Important limitations

A successful encrypted upload is not proof that a complete restore will succeed.
A restore drill is required. A database backup also does not protect external media
objects or secrets. Render/Neon provider-level point-in-time recovery and retention
settings must be checked in their dashboards; repository code cannot prove those
account-level settings are enabled.
