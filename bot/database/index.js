import { getDb, closeDatabase, resetDbForTesting } from './connection.js';
import { migration001 } from './migrations/001_initial_schema.js';
import { migration002 } from './migrations/002_screenshot_systems.js';
import { migration003 } from './migrations/003_audit_dm_ai_cookie.js';
import { migration004 } from './migrations/004_v2_enterprise_systems.js';
import { logger } from '../utils/logger.js';

const MIGRATIONS = [migration001, migration002, migration003, migration004];

export function runMigrations(db = getDb()) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS migrations (
      id TEXT PRIMARY KEY,
      applied_at INTEGER NOT NULL
    );
  `);

  const appliedRows = db.prepare('SELECT id FROM migrations').all();
  const applied = new Set(appliedRows.map((r) => r.id));

  let ran = 0;
  for (const migration of MIGRATIONS) {
    if (applied.has(migration.id)) continue;
    const tx = db.transaction(() => {
      migration.up(db);
      db.prepare('INSERT INTO migrations (id, applied_at) VALUES (?, ?)').run(migration.id, Date.now());
    });
    tx();
    ran++;
    logger.info('Database', `Applied migration: ${migration.id}`);
  }
  return { total: MIGRATIONS.length, appliedNow: ran };
}

export function initializeDatabase(customPath = null) {
  const db = getDb(customPath);
  const result = runMigrations(db);
  return { db, ...result };
}

export { getDb, closeDatabase, resetDbForTesting };
