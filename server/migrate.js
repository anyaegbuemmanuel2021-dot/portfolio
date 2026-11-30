// Versioned migrations: server/migrations/NNN_name.sql, tracked in migration_history with checksums.
import { readdirSync, readFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('./migrations/', import.meta.url));
const MIGRATION_LOCK_ID = 741852963;
const KNOWN_LEGACY_DRIFT = new Set(['018_article_background_music.sql']);

export const listMigrations = () => readdirSync(dir)
  .filter(f => /^\d+_.+\.sql$/.test(f))
  .sort()
  .map(f => {
    const sql = readFileSync(dir + f, 'utf8');
    return { version: f.split('_')[0], name: f, sql, checksum: createHash('sha256').update(sql).digest('hex') };
  });

const ensureHistory = db => db.exec(
  'CREATE TABLE IF NOT EXISTS migration_history (id UUID PRIMARY KEY, version TEXT NOT NULL UNIQUE, name TEXT NOT NULL, checksum TEXT NOT NULL, applied_at TIMESTAMPTZ NOT NULL)'
);

function classifyDrift(all, applied) {
  const seen = new Map(applied.map(a => [a.version, a]));
  const drift = [];
  const legacyDrift = [];
  for (const migration of all) {
    const record = seen.get(migration.version);
    if (!record || record.checksum === migration.checksum) continue;
    (KNOWN_LEGACY_DRIFT.has(migration.name) ? legacyDrift : drift).push({
      name: migration.name, recordedChecksum: record.checksum, currentChecksum: migration.checksum
    });
  }
  return { drift, legacyDrift };
}

export async function migrationStatus(db) {
  await ensureHistory(db);
  const applied = (await db.query('SELECT version, name, checksum, applied_at FROM migration_history ORDER BY version')).rows;
  const all = listMigrations();
  const seen = new Map(applied.map(a => [a.version, a]));
  return {
    applied,
    pending: all.filter(m => !seen.has(m.version)),
    ...classifyDrift(all, applied)
  };
}

export async function migrate(db, log = console.log) {
  const initial = await migrationStatus(db);
  if (initial.drift.length) {
    throw new Error('Migration checksum drift: ' + initial.drift.map(x => x.name).join(', ') +
      '. Do not edit an applied migration; create a new numbered migration.');
  }
  for (const item of initial.legacyDrift) {
    log('WARNING: known legacy checksum mismatch for ' + item.name +
      '; preserving the recorded production migration and never replaying it.');
  }

  const appliedNow = [];
  for (const migration of initial.pending) {
    const outcome = await db.tx(async tx => {
      // The transaction-scoped lock prevents two app instances from applying the
      // same migration concurrently. Re-check history only after taking the lock.
      if (tx.dialect === 'postgres') {
        await tx.query('SELECT pg_advisory_xact_lock($1)', [MIGRATION_LOCK_ID]);
      }
      const current = (await tx.query(
        'SELECT version, name, checksum FROM migration_history WHERE version = $1',
        [migration.version]
      )).rows[0];
      if (current) {
        if (current.checksum !== migration.checksum && !KNOWN_LEGACY_DRIFT.has(migration.name)) {
          throw new Error('Migration checksum drift: ' + migration.name +
            '. Do not edit an applied migration; create a new numbered migration.');
        }
        return false;
      }

      for (const stmt of migration.sql.split(/;\s*\n/)
        .map(s => s.replace(/^(\s*--.*\n)+/g, '').trim()).filter(Boolean)) {
        // SQLite does not support PostgreSQL's ADD COLUMN IF NOT EXISTS syntax.
        const addColumn = tx.dialect === 'sqlite' &&
          stmt.match(/^ALTER TABLE\s+([a-z_][a-z0-9_]*)\s+ADD COLUMN IF NOT EXISTS\s+([a-z_][a-z0-9_]*\s+.+)$/i);
        if (addColumn) {
          const columns = (await tx.query('PRAGMA table_info(' + addColumn[1] + ')')).rows;
          if (!columns.some(column => column.name === addColumn[2].split(/\s+/, 1)[0])) {
            await tx.exec('ALTER TABLE ' + addColumn[1] + ' ADD COLUMN ' + addColumn[2]);
          }
        } else if (tx.dialect === 'sqlite' &&
          /^ALTER TABLE\s+[a-z_][a-z0-9_]*\s+ALTER COLUMN\s+/i.test(stmt)) {
          // SQLite cannot change a column's default or NOT NULL constraint in place.
          // The application assigns this value on every article save.
        } else {
          await tx.exec(stmt);
        }
      }
      await tx.query(
        'INSERT INTO migration_history (id, version, name, checksum, applied_at) VALUES ($1,$2,$3,$4,$5)',
        [randomUUID(), migration.version, migration.name, migration.checksum, new Date().toISOString()]
      );
      return true;
    });
    if (outcome) {
      appliedNow.push(migration.name);
      log('applied ' + migration.name);
    }
  }
  const final = await migrationStatus(db);
  if (final.drift.length) {
    throw new Error('Migration checksum drift after applying migrations: ' + final.drift.map(x => x.name).join(', '));
  }
  return appliedNow;
}
