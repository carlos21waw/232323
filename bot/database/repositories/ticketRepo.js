import { getDb } from '../connection.js';

export const ticketRepo = {
  create({ ticketCode, guildId, channelId, openerId, category, subject = null, linkedApplicationId = null }) {
    const db = getDb();
    const now = Date.now();
    const tx = db.transaction(() => {
      const res = db.prepare(`
        INSERT INTO tickets (ticket_code, guild_id, channel_id, opener_id, category, status, priority, subject, linked_application_id, last_activity_at, created_at)
        VALUES (?, ?, ?, ?, ?, 'open', 'normal', ?, ?, ?, ?)
      `).run(ticketCode, guildId, channelId, openerId, category, subject, linkedApplicationId, now, now);
      const ticketId = res.lastInsertRowid;
      db.prepare(`
        INSERT OR IGNORE INTO ticket_participants (ticket_id, user_id, role, added_by, added_at)
        VALUES (?, ?, 'opener', ?, ?)
      `).run(ticketId, openerId, openerId, now);
      db.prepare(`
        INSERT INTO ticket_events (ticket_id, event_type, actor_id, summary, created_at)
        VALUES (?, 'opened', ?, ?, ?)
      `).run(ticketId, openerId, `Ticket ${ticketCode} opened in category ${category}`, now);
      return ticketId;
    });
    const ticketId = tx();
    return this.getById(ticketId);
  },

  logEvent({ ticketId, eventType, actorId = null, targetId = null, summary = null, details = null }) {
    getDb().prepare(`
      INSERT INTO ticket_events (ticket_id, event_type, actor_id, target_id, summary, details_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(ticketId, eventType, actorId, targetId, summary, details ? JSON.stringify(details) : null, Date.now());
  },

  listEvents(ticketId, limit = 50) {
    return getDb().prepare('SELECT * FROM ticket_events WHERE ticket_id = ? ORDER BY created_at DESC LIMIT ?').all(ticketId, limit);
  },

  getById(id) {
    return getDb().prepare('SELECT * FROM tickets WHERE id = ?').get(id) || null;
  },

  getByChannelId(channelId) {
    return getDb().prepare('SELECT * FROM tickets WHERE channel_id = ?').get(channelId) || null;
  },

  getByCode(ticketCode) {
    return getDb().prepare('SELECT * FROM tickets WHERE UPPER(ticket_code) = UPPER(?)').get(ticketCode) || null;
  },

  listOpenByGuild(guildId) {
    return getDb().prepare("SELECT * FROM tickets WHERE guild_id = ? AND status IN ('open', 'pending') ORDER BY created_at DESC").all(guildId);
  },

  listOpenByOpener(guildId, openerId) {
    return getDb().prepare("SELECT * FROM tickets WHERE guild_id = ? AND opener_id = ? AND status IN ('open', 'pending')").all(guildId, openerId);
  },

  updateClaim(ticketId, claimedBy) {
    getDb().prepare('UPDATE tickets SET claimed_by = ?, last_activity_at = ? WHERE id = ?').run(claimedBy, Date.now(), ticketId);
    return this.getById(ticketId);
  },

  assignManagement(ticketId, managementUserId) {
    const now = Date.now();
    getDb().prepare(`
      UPDATE tickets SET assigned_management_id = ?, escalated = 1, last_activity_at = ? WHERE id = ?
    `).run(managementUserId, now, ticketId);
    return this.getById(ticketId);
  },

  updatePriority(ticketId, priority) {
    getDb().prepare('UPDATE tickets SET priority = ?, last_activity_at = ? WHERE id = ?').run(priority, Date.now(), ticketId);
    return this.getById(ticketId);
  },

  setEscalated(ticketId, escalated = true) {
    getDb().prepare('UPDATE tickets SET escalated = ?, last_activity_at = ? WHERE id = ?').run(escalated ? 1 : 0, Date.now(), ticketId);
    return this.getById(ticketId);
  },

  setAiPaused(ticketId, paused) {
    getDb().prepare('UPDATE tickets SET ai_paused = ? WHERE id = ?').run(paused ? 1 : 0, ticketId);
    return this.getById(ticketId);
  },

  setPendingStatus(ticketId, { pending = true, infoRequested = false } = {}) {
    const now = Date.now();
    const nextStatus = pending ? 'pending' : 'open';
    getDb().prepare(`
      UPDATE tickets
      SET status = ?, pending_info = ?, pending_at = ?, last_activity_at = ?
      WHERE id = ?
    `).run(nextStatus, infoRequested ? 1 : 0, pending ? now : null, now, ticketId);
    return this.getById(ticketId);
  },

  reopenTicket(ticketId, reopenedBy) {
    const now = Date.now();
    getDb().prepare(`
      UPDATE tickets
      SET status = 'open', pending_info = 0, closed_by = NULL, close_reason = NULL, closed_at = NULL,
          reopened_at = ?, reopened_by = ?, last_activity_at = ?
      WHERE id = ?
    `).run(now, reopenedBy, now, ticketId);
    return this.getById(ticketId);
  },

  touchActivity(channelId) {
    getDb().prepare('UPDATE tickets SET last_activity_at = ?, idle_warned_at = NULL, pending_info = 0 WHERE channel_id = ?').run(Date.now(), channelId);
  },

  markIdleWarned(ticketId) {
    getDb().prepare('UPDATE tickets SET idle_warned_at = ? WHERE id = ?').run(Date.now(), ticketId);
  },

  close(ticketId, closedBy, reason = null) {
    getDb().prepare(`
      UPDATE tickets SET status = 'closed', closed_by = ?, close_reason = ?, closed_at = ? WHERE id = ?
    `).run(closedBy, reason, Date.now(), ticketId);
    return this.getById(ticketId);
  },

  addParticipant(ticketId, userId, role = 'participant', addedBy = null) {
    getDb().prepare(`
      INSERT OR IGNORE INTO ticket_participants (ticket_id, user_id, role, added_by, added_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(ticketId, userId, role, addedBy, Date.now());
  },

  removeParticipant(ticketId, userId) {
    getDb().prepare("DELETE FROM ticket_participants WHERE ticket_id = ? AND user_id = ? AND role != 'opener'").run(ticketId, userId);
  },

  listParticipants(ticketId) {
    return getDb().prepare('SELECT * FROM ticket_participants WHERE ticket_id = ? ORDER BY added_at ASC').all(ticketId);
  },

  recordMessage({ ticketId, messageId, authorId, authorTag, authorAvatar = null, isBot = false, content = '', attachments = [] }) {
    getDb().prepare(`
      INSERT OR IGNORE INTO ticket_messages (ticket_id, message_id, author_id, author_tag, author_avatar, is_bot, content, attachments_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(ticketId, messageId, authorId, authorTag, authorAvatar, isBot ? 1 : 0, content, JSON.stringify(attachments), Date.now());
  },

  getMessages(ticketId, limit = 500) {
    return getDb().prepare('SELECT * FROM ticket_messages WHERE ticket_id = ? ORDER BY created_at ASC LIMIT ?').all(ticketId, limit);
  },

  saveTranscript({ ticketId, ticketCode, openerId, filePath, messageCount, participants, transcriptUrl = null, provider = 'local' }) {
    getDb().prepare(`
      INSERT OR REPLACE INTO ticket_transcripts (ticket_id, ticket_code, opener_id, file_path, message_count, participants_json, transcript_url, provider, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(ticketId, ticketCode, openerId, filePath, messageCount, JSON.stringify(participants), transcriptUrl, provider, Date.now());
  },

  updateTranscriptUrl(ticketId, transcriptUrl, provider = 'cookieapi') {
    getDb().prepare('UPDATE ticket_transcripts SET transcript_url = ?, provider = ? WHERE ticket_id = ?')
      .run(transcriptUrl, provider, ticketId);
  },

  getTranscriptByCode(ticketCode) {
    return getDb().prepare('SELECT * FROM ticket_transcripts WHERE ticket_code = ?').get(ticketCode) || null;
  },

  isBlacklisted(guildId, userId) {
    return Boolean(getDb().prepare('SELECT 1 FROM ticket_blacklists WHERE guild_id = ? AND user_id = ?').get(guildId, userId));
  },

  blacklistUser(guildId, userId, reason, addedBy) {
    getDb().prepare(`
      INSERT OR REPLACE INTO ticket_blacklists (guild_id, user_id, reason, added_by, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(guildId, userId, reason, addedBy, Date.now());
  },

  unblacklistUser(guildId, userId) {
    const res = getDb().prepare('DELETE FROM ticket_blacklists WHERE guild_id = ? AND user_id = ?').run(guildId, userId);
    return res.changes > 0;
  },
};
