import { getDb } from '../connection.js';

export const watchdogRepo = {
  createIncident({ incidentCode, guildId, playerUsername, playerId = null, category, severity = 'medium', confidence = null, summary, evidence = [], aiAnalysis = null, eventTimestamp = Date.now() }) {
    const res = getDb().prepare(`
      INSERT INTO watchdog_incidents (
        incident_code, guild_id, player_username, player_id, category, severity,
        confidence, summary, evidence_json, ai_analysis, status, event_timestamp, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)
    `).run(
      incidentCode,
      guildId,
      playerUsername,
      playerId,
      category,
      severity,
      confidence,
      summary,
      JSON.stringify(evidence),
      aiAnalysis,
      eventTimestamp,
      Date.now()
    );
    return this.getById(res.lastInsertRowid);
  },

  getById(id) {
    return getDb().prepare('SELECT * FROM watchdog_incidents WHERE id = ?').get(id) || null;
  },

  attachMessage(incidentId, channelId, messageId) {
    getDb().prepare('UPDATE watchdog_incidents SET channel_id = ?, message_id = ? WHERE id = ?').run(channelId, messageId, incidentId);
  },

  listRecent(guildId, limit = 15) {
    return getDb().prepare('SELECT * FROM watchdog_incidents WHERE guild_id = ? ORDER BY created_at DESC LIMIT ?').all(guildId, limit);
  },

  updateStatus(incidentId, status, reviewerId, notes = null) {
    const db = getDb();
    const tx = db.transaction(() => {
      db.prepare('UPDATE watchdog_incidents SET status = ? WHERE id = ?').run(status, incidentId);
      db.prepare(`
        INSERT INTO watchdog_reviews (incident_id, reviewer_id, action, notes, created_at)
        VALUES (?, ?, ?, ?, ?)
      `).run(incidentId, reviewerId, status, notes, Date.now());
    });
    tx();
    return this.getById(incidentId);
  },

  getReviews(incidentId) {
    return getDb().prepare('SELECT * FROM watchdog_reviews WHERE incident_id = ? ORDER BY created_at DESC').all(incidentId);
  },
};
