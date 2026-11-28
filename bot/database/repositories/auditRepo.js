import { getDb } from '../connection.js';

export const auditRepo = {
  log({ guildId = null, actorId, action, targetId = null, details = null }) {
    const db = getDb();
    db.prepare(`
      INSERT INTO audit_logs (guild_id, actor_id, action, target_id, details_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(guildId, actorId, action, targetId, details ? JSON.stringify(details) : null, Date.now());
  },

  recent(guildId, limit = 25) {
    const db = getDb();
    return db.prepare(`
      SELECT * FROM audit_logs WHERE guild_id = ? ORDER BY created_at DESC LIMIT ?
    `).all(guildId, limit);
  },

  logAiActivity({ guildId = null, channelId = null, userId = null, feature, promptSummary = '', responseSummary = '', escalated = false, success = true, errorText = null, latencyMs = 0 }) {
    const db = getDb();
    db.prepare(`
      INSERT INTO ai_activity_logs (guild_id, channel_id, user_id, feature, prompt_summary, response_summary, escalated, success, error_text, latency_ms, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(guildId, channelId, userId, feature, promptSummary, responseSummary, escalated ? 1 : 0, success ? 1 : 0, errorText, latencyMs, Date.now());
  },

  recentAiActivity(guildId, limit = 20) {
    const db = getDb();
    return db.prepare(`
      SELECT * FROM ai_activity_logs WHERE guild_id = ? ORDER BY created_at DESC LIMIT ?
    `).all(guildId, limit);
  },

  recentFailedAiActivity(guildId, limit = 15) {
    const db = getDb();
    return db.prepare(`
      SELECT * FROM ai_activity_logs WHERE guild_id = ? AND success = 0 ORDER BY created_at DESC LIMIT ?
    `).all(guildId, limit);
  },

  getDmByDedupeKey(dedupeKey) {
    if (!dedupeKey) return null;
    return getDb().prepare('SELECT * FROM dm_notifications WHERE dedupe_key = ?').get(dedupeKey) || null;
  },

  upsertDmNotification({
    dedupeKey,
    guildId = null,
    recipientId,
    actorId = null,
    eventType,
    referenceCode = null,
    status,
    errorText = null,
  }) {
    const now = Date.now();
    getDb().prepare(`
      INSERT INTO dm_notifications (dedupe_key, guild_id, recipient_id, actor_id, event_type, reference_code, status, error_text, attempts, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
      ON CONFLICT(dedupe_key) DO UPDATE SET
        status = excluded.status,
        error_text = excluded.error_text,
        attempts = dm_notifications.attempts + 1,
        updated_at = excluded.updated_at
    `).run(dedupeKey, guildId, recipientId, actorId, eventType, referenceCode, status, errorText, now, now);
    return this.getDmByDedupeKey(dedupeKey);
  },

  listDmNotifications(guildId, { status = null, limit = 25 } = {}) {
    const db = getDb();
    if (status) {
      return db.prepare(`
        SELECT * FROM dm_notifications WHERE guild_id = ? AND status = ? ORDER BY updated_at DESC LIMIT ?
      `).all(guildId, status, limit);
    }
    return db.prepare(`
      SELECT * FROM dm_notifications WHERE guild_id = ? ORDER BY updated_at DESC LIMIT ?
    `).all(guildId, limit);
  },
};

