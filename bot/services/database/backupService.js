import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { getDb } from '../../database/connection.js';
import { getConfig } from '../../config/index.js';
import { logger } from '../../utils/logger.js';

export const backupService = {
  getBackupDir(customDir = null) {
    const dir = customDir ? path.resolve(customDir) : path.resolve(process.cwd(), 'data/exports');
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    return dir;
  },

  async createBackup({ backupDir = null, prefix = 'wvrp-backup' } = {}) {
    const db = getDb();
    const dir = this.getBackupDir(backupDir);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const dest = path.join(dir, `${prefix}-${stamp}.db`);

    try {
      db.pragma('wal_checkpoint(PASSIVE)');
      await db.backup(dest);
    } catch (err) {
      // Fallback copy if backup API throws on in-memory or special handle
      const cfg = getConfig();
      if (fs.existsSync(cfg.database.path)) {
        fs.copyFileSync(cfg.database.path, dest);
      } else {
        throw err;
      }
    }

    const integrity = this.verifyBackupFile(dest);
    if (!integrity.ok) {
      throw new Error(`Backup created at ${dest} failed integrity check: ${integrity.result}`);
    }

    const stats = fs.statSync(dest);
    const pruned = this.pruneOldBackups({ backupDir: dir });
    logger.info('Backup', `Created verified SQLite backup ${path.basename(dest)} (${stats.size} bytes, pruned ${pruned}).`);
    return { ok: true, path: dest, fileName: path.basename(dest), sizeBytes: stats.size, prunedCount: pruned };
  },

  verifyBackupFile(filePath) {
    const resolved = path.resolve(filePath);
    if (!fs.existsSync(resolved)) {
      return { ok: false, result: 'Backup file does not exist.' };
    }
    let testDb = null;
    try {
      testDb = new Database(resolved, { readonly: true, fileMustExist: true });
      const row = testDb.prepare('PRAGMA integrity_check').get();
      const val = row ? String(Object.values(row)[0]) : 'unknown';
      return { ok: val.toLowerCase() === 'ok', result: val };
    } catch (err) {
      return { ok: false, result: err.message };
    } finally {
      if (testDb) {
        try { testDb.close(); } catch { /* noop */ }
      }
    }
  },

  listBackups(backupDir = null) {
    const dir = this.getBackupDir(backupDir);
    return fs.readdirSync(dir)
      .filter((f) => f.endsWith('.db'))
      .map((f) => {
        const full = path.join(dir, f);
        const st = fs.statSync(full);
        return { fileName: f, path: full, sizeBytes: st.size, modifiedAt: st.mtimeMs };
      })
      .sort((a, b) => b.modifiedAt - a.modifiedAt);
  },

  pruneOldBackups({ backupDir = null, retentionDays = null } = {}) {
    const cfg = getConfig();
    const days = retentionDays ?? cfg.database.backupRetentionDays ?? 14;
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    const backups = this.listBackups(backupDir);
    let removed = 0;

    // Always retain at least the newest 3 backups regardless of age
    for (const item of backups.slice(3)) {
      if (item.modifiedAt < cutoff) {
        try {
          fs.unlinkSync(item.path);
          removed += 1;
        } catch {
          // Ignore file removal error
        }
      }
    }
    return removed;
  },

  restoreBackup({ backupPath, targetDbPath = null }) {
    const cfg = getConfig();
    const target = path.resolve(targetDbPath || cfg.database.path);
    const source = path.resolve(backupPath);

    const check = this.verifyBackupFile(source);
    if (!check.ok) {
      return { ok: false, error: `Refusing restore — backup integrity check failed: ${check.result}` };
    }

    let safetyBackup = null;
    if (fs.existsSync(target)) {
      const safetyDir = this.getBackupDir();
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      safetyBackup = path.join(safetyDir, `pre-restore-safety-${stamp}.db`);
      fs.copyFileSync(target, safetyBackup);
    }

    fs.mkdirSync(path.dirname(target), { recursive: true });
    for (const suffix of ['-wal', '-shm']) {
      if (fs.existsSync(`${target}${suffix}`)) {
        fs.unlinkSync(`${target}${suffix}`);
      }
    }
    fs.copyFileSync(source, target);

    const verifyTarget = this.verifyBackupFile(target);
    return {
      ok: verifyTarget.ok,
      restoredFrom: source,
      targetPath: target,
      safetyBackup,
      integrityResult: verifyTarget.result,
    };
  },
};
