import fs from 'node:fs';
import path from 'node:path';
import { redactSecrets } from './redact.js';

const LEVELS = { debug: 0, info: 1, warn: 2, error: 3 };
const MAX_LOG_FILE_BYTES = 5 * 1024 * 1024;
const LOG_RETENTION_DAYS = 14;

class Logger {
  constructor() {
    this.logDir = path.resolve(process.cwd(), 'data/logs');
    this.lastPruneAt = 0;
  }

  get threshold() {
    const lvl = (process.env.LOG_LEVEL || 'info').toLowerCase();
    return LEVELS[lvl] ?? LEVELS.info;
  }

  resolveLogFile(dateStr) {
    const primary = path.join(this.logDir, `wvrp-${dateStr}.log`);
    try {
      if (fs.existsSync(primary) && fs.statSync(primary).size >= MAX_LOG_FILE_BYTES) {
        const rotated = path.join(this.logDir, `wvrp-${dateStr}-${Date.now()}.log`);
        fs.renameSync(primary, rotated);
      }
    } catch {
      // Ignore rotation errors
    }
    return primary;
  }

  pruneOldLogs() {
    const now = Date.now();
    if (now - this.lastPruneAt < 6 * 60 * 60 * 1000) return;
    this.lastPruneAt = now;
    try {
      const cutoff = now - LOG_RETENTION_DAYS * 24 * 60 * 60 * 1000;
      for (const file of fs.readdirSync(this.logDir)) {
        if (!file.endsWith('.log')) continue;
        const full = path.join(this.logDir, file);
        const stat = fs.statSync(full);
        if (stat.mtimeMs < cutoff) {
          fs.unlinkSync(full);
        }
      }
    } catch {
      // Ignore cleanup errors
    }
  }

  write(level, scope, message, meta) {
    if ((LEVELS[level] ?? 1) < this.threshold) return;
    const timestamp = new Date().toISOString();
    const safeMsg = redactSecrets(message);
    const safeMeta = meta !== undefined ? redactSecrets(meta) : undefined;
    const line = safeMeta !== undefined
      ? `[${timestamp}] [${level.toUpperCase()}] [${scope}] ${safeMsg} ${JSON.stringify(safeMeta)}`
      : `[${timestamp}] [${level.toUpperCase()}] [${scope}] ${safeMsg}`;

    if (level === 'error') {
      console.error(line);
    } else if (level === 'warn') {
      console.warn(line);
    } else {
      console.log(line);
    }

    try {
      if (!fs.existsSync(this.logDir)) {
        fs.mkdirSync(this.logDir, { recursive: true });
      }
      const dateStr = timestamp.slice(0, 10);
      const target = this.resolveLogFile(dateStr);
      fs.appendFileSync(target, `${line}\n`, 'utf8');
      this.pruneOldLogs();
    } catch {
      // Never crash bot if log file append fails
    }
  }

  debug(scope, msg, meta) { this.write('debug', scope, msg, meta); }
  info(scope, msg, meta) { this.write('info', scope, msg, meta); }
  warn(scope, msg, meta) { this.write('warn', scope, msg, meta); }
  error(scope, msg, meta) { this.write('error', scope, msg, meta); }
}

export const logger = new Logger();
