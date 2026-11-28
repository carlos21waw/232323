import crypto from 'node:crypto';
import { getDb } from '../../database/connection.js';
import { checkRateLimit } from '../../middleware/rateLimits.js';
import { getChannelsConfig } from '../../config/channels.js';
import { redactSecrets } from '../../utils/redact.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { logger } from '../../utils/logger.js';

export const securityService = {
  async recordIncident({
    client = null,
    guildId = null,
    category,
    severity = 'medium',
    userId = null,
    actorId = null,
    targetId = null,
    summary,
    details = {},
  }) {
    const db = getDb();
    const code = `SEC-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const safeSummary = redactSecrets(String(summary || category)).slice(0, 400);
    const safeDetails = redactSecrets(details);
    const now = Date.now();

    db.prepare(`
      INSERT INTO security_incidents (
        incident_code, guild_id, category, severity, user_id, actor_id, target_id,
        summary, details_json, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)
    `).run(
      code,
      guildId,
      String(category),
      String(severity),
      userId,
      actorId,
      targetId,
      safeSummary,
      JSON.stringify(safeDetails),
      now
    );

    const incident = db.prepare('SELECT * FROM security_incidents WHERE incident_code = ?').get(code);
    logger.warn('Security', `[${code}] (${severity}/${category}) ${safeSummary}`);

    if (client && (severity === 'high' || severity === 'critical')) {
      const channels = getChannelsConfig();
      const chId = channels.securityLogs || channels.monitoringAlerts || channels.auditLogs;
      if (chId) {
        const ch = await client.channels.fetch(chId).catch(() => null);
        if (ch?.isTextBased()) {
          await ch.send(statusPayload({
            type: severity === 'critical' ? 'error' : 'warning',
            title: `Security Alert — ${code}`,
            message: [
              `**Category:** \`${category}\` • **Severity:** \`${severity.toUpperCase()}\``,
              userId ? `**Subject User:** <@${userId}> (\`${userId}\`)` : null,
              `**Summary:** ${safeSummary}`,
              '-# Advisory alert only — automated punishments are disabled by policy.',
            ].filter(Boolean).join('\n'),
          })).catch(() => null);
        }
      }
    }

    return incident;
  },

  listIncidents(guildId = null, { status = null, limit = 20 } = {}) {
    const db = getDb();
    const safeLimit = Math.max(1, Math.min(50, Number(limit) || 20));
    if (guildId && status) {
      return db.prepare('SELECT * FROM security_incidents WHERE guild_id = ? AND status = ? ORDER BY created_at DESC LIMIT ?').all(guildId, status, safeLimit);
    }
    if (guildId) {
      return db.prepare('SELECT * FROM security_incidents WHERE guild_id = ? ORDER BY created_at DESC LIMIT ?').all(guildId, safeLimit);
    }
    if (status) {
      return db.prepare('SELECT * FROM security_incidents WHERE status = ? ORDER BY created_at DESC LIMIT ?').all(status, safeLimit);
    }
    return db.prepare('SELECT * FROM security_incidents ORDER BY created_at DESC LIMIT ?').all(safeLimit);
  },

  reviewIncident(incidentCode, reviewerId, status = 'reviewed') {
    const db = getDb();
    const res = db.prepare(`
      UPDATE security_incidents SET status = ?, reviewed_by = ?, reviewed_at = ? WHERE UPPER(incident_code) = UPPER(?)
    `).run(status, reviewerId, Date.now(), incidentCode);
    if (res.changes === 0) return null;
    return db.prepare('SELECT * FROM security_incidents WHERE UPPER(incident_code) = UPPER(?)').get(incidentCode);
  },

  async checkRateLimitAndRecord({ client = null, guildId = null, userId, scope, maxHits = 6, windowMs = 10000 }) {
    const key = `${scope}:${guildId || 'global'}:${userId}`;
    const rl = checkRateLimit(key, maxHits, windowMs);
    if (!rl.limited) return rl;

    const db = getDb();
    const now = Date.now();
    db.prepare(`
      INSERT INTO rate_limit_events (guild_id, user_id, scope, hits, blocked, created_at)
      VALUES (?, ?, ?, ?, 1, ?)
    `).run(guildId, userId, scope, maxHits + 1, now);

    const recentBlocks = db.prepare(`
      SELECT COUNT(*) AS cnt FROM rate_limit_events
      WHERE user_id = ? AND blocked = 1 AND created_at >= ?
    `).get(userId, now - 5 * 60 * 1000)?.cnt || 0;

    if (recentBlocks === 3 || recentBlocks % 10 === 0) {
      await this.recordIncident({
        client,
        guildId,
        category: 'rate_limit_abuse',
        severity: recentBlocks >= 10 ? 'high' : 'medium',
        userId,
        summary: `Repeated rate-limit triggers in scope "${scope}" (${recentBlocks} blocked hits in 5m).`,
        details: { scope, recentBlocks },
      });
    }
    return rl;
  },

  async detectTicketBurst({ client = null, guildId, userId }) {
    const db = getDb();
    const cutoff = Date.now() - 10 * 60 * 1000;
    const recentCount = db.prepare(`
      SELECT COUNT(*) AS cnt FROM tickets WHERE guild_id = ? AND opener_id = ? AND created_at >= ?
    `).get(guildId, userId, cutoff)?.cnt || 0;

    if (recentCount >= 4) {
      await this.recordIncident({
        client,
        guildId,
        category: 'suspicious_ticket_activity',
        severity: 'medium',
        userId,
        summary: `User opened ${recentCount} support tickets within 10 minutes.`,
        details: { recentCount, windowMinutes: 10 },
      });
      return { suspicious: true, recentCount };
    }
    return { suspicious: false, recentCount };
  },

  async detectApplicationSpam({ client = null, guildId, userId }) {
    const db = getDb();
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    const recentCount = db.prepare(`
      SELECT COUNT(*) AS cnt FROM applications WHERE guild_id = ? AND applicant_discord_id = ? AND submitted_at >= ?
    `).get(guildId, userId, cutoff)?.cnt || 0;

    if (recentCount >= 3) {
      await this.recordIncident({
        client,
        guildId,
        category: 'application_spam',
        severity: 'medium',
        userId,
        summary: `User has ${recentCount} application submissions inside 24 hours.`,
        details: { recentCount },
      });
      return { suspicious: true, recentCount };
    }
    return { suspicious: false, recentCount };
  },

  checkDatabaseIntegrity() {
    try {
      const db = getDb();
      const row = db.prepare('PRAGMA quick_check').get();
      const msg = row ? Object.values(row)[0] : 'unknown';
      return { ok: String(msg).toLowerCase() === 'ok', result: String(msg) };
    } catch (err) {
      return { ok: false, result: redactSecrets(err.message) };
    }
  },

  verifySecretRedaction() {
    const probe = 'Bearer testsecret1234567890abcdef gsk_abcdefghijklmnop';
    const masked = redactSecrets(probe);
    const leaked = masked.includes('testsecret1234567890abcdef') || masked.includes('gsk_abcdefghijklmnop');
    return { ok: !leaked, sampleOutput: masked };
  },
};
