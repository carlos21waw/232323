import { getDb } from '../connection.js';

export const engagementRepo = {
  getConfig(guildId) {
    const db = getDb();
    let row = db.prepare('SELECT * FROM community_config WHERE guild_id = ?').get(guildId);
    if (!row) {
      db.prepare('INSERT INTO community_config (guild_id, updated_at) VALUES (?, ?)').run(guildId, Date.now());
      row = db.prepare('SELECT * FROM community_config WHERE guild_id = ?').get(guildId);
    }
    return row;
  },

  updateConfig(guildId, patch = {}) {
    const cur = this.getConfig(guildId);
    const next = {
      welcome_enabled: patch.welcome_enabled !== undefined ? (patch.welcome_enabled ? 1 : 0) : cur.welcome_enabled,
      goodbye_enabled: patch.goodbye_enabled !== undefined ? (patch.goodbye_enabled ? 1 : 0) : cur.goodbye_enabled,
      boost_enabled: patch.boost_enabled !== undefined ? (patch.boost_enabled ? 1 : 0) : cur.boost_enabled,
      tag_enabled: patch.tag_enabled !== undefined ? (patch.tag_enabled ? 1 : 0) : cur.tag_enabled,
      milestones_enabled: patch.milestones_enabled !== undefined ? (patch.milestones_enabled ? 1 : 0) : cur.milestones_enabled,
      announcements_channel_id: patch.announcements_channel_id !== undefined ? patch.announcements_channel_id : cur.announcements_channel_id,
      suggestions_channel_id: patch.suggestions_channel_id !== undefined ? patch.suggestions_channel_id : cur.suggestions_channel_id,
      polls_channel_id: patch.polls_channel_id !== undefined ? patch.polls_channel_id : cur.polls_channel_id,
      goodbye_channel_id: patch.goodbye_channel_id !== undefined ? patch.goodbye_channel_id : cur.goodbye_channel_id,
      updated_at: Date.now(),
    };
    getDb().prepare(`
      UPDATE community_config
      SET welcome_enabled = ?, goodbye_enabled = ?, boost_enabled = ?, tag_enabled = ?, milestones_enabled = ?,
          announcements_channel_id = ?, suggestions_channel_id = ?, polls_channel_id = ?, goodbye_channel_id = ?, updated_at = ?
      WHERE guild_id = ?
    `).run(
      next.welcome_enabled,
      next.goodbye_enabled,
      next.boost_enabled,
      next.tag_enabled,
      next.milestones_enabled,
      next.announcements_channel_id,
      next.suggestions_channel_id,
      next.polls_channel_id,
      next.goodbye_channel_id,
      next.updated_at,
      guildId
    );
    return this.getConfig(guildId);
  },

  recordMilestoneIfNew(guildId, milestoneType, milestoneValue) {
    const res = getDb().prepare(`
      INSERT OR IGNORE INTO community_milestones_sent (guild_id, milestone_type, milestone_value, sent_at)
      VALUES (?, ?, ?, ?)
    `).run(guildId, milestoneType, milestoneValue, Date.now());
    return res.changes > 0;
  },

  // Polls
  createPoll({ pollCode, guildId, channelId, creatorId, question, options, endsAt = null }) {
    const db = getDb();
    const res = db.prepare(`
      INSERT INTO polls (poll_code, guild_id, channel_id, creator_id, question, options_json, ends_at, closed, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
    `).run(pollCode, guildId, channelId, creatorId, question, JSON.stringify(options), endsAt, Date.now());
    return this.getPollById(res.lastInsertRowid);
  },

  attachPollMessage(pollId, messageId) {
    getDb().prepare('UPDATE polls SET message_id = ? WHERE id = ?').run(messageId, pollId);
  },

  getPollById(id) {
    return getDb().prepare('SELECT * FROM polls WHERE id = ?').get(id) || null;
  },

  getPollByCode(guildId, pollCode) {
    return getDb().prepare('SELECT * FROM polls WHERE guild_id = ? AND UPPER(poll_code) = UPPER(?)').get(guildId, pollCode) || null;
  },

  votePoll(pollId, userId, optionIndex) {
    const db = getDb();
    const existing = db.prepare('SELECT option_index FROM poll_votes WHERE poll_id = ? AND user_id = ?').get(pollId, userId);
    let action = 'voted';
    if (existing && existing.option_index === optionIndex) {
      db.prepare('DELETE FROM poll_votes WHERE poll_id = ? AND user_id = ?').run(pollId, userId);
      action = 'removed';
    } else if (existing) {
      db.prepare('UPDATE poll_votes SET option_index = ?, voted_at = ? WHERE poll_id = ? AND user_id = ?').run(optionIndex, Date.now(), pollId, userId);
      action = 'switched';
    } else {
      db.prepare('INSERT INTO poll_votes (poll_id, user_id, option_index, voted_at) VALUES (?, ?, ?, ?)').run(pollId, userId, optionIndex, Date.now());
    }
    return { action, results: this.getPollResults(pollId) };
  },

  getPollResults(pollId) {
    const poll = this.getPollById(pollId);
    if (!poll) return { total: 0, counts: [] };
    const options = JSON.parse(poll.options_json || '[]');
    const rows = getDb().prepare('SELECT option_index, COUNT(*) AS cnt FROM poll_votes WHERE poll_id = ? GROUP BY option_index').all(pollId);
    const counts = options.map(() => 0);
    let total = 0;
    for (const r of rows) {
      if (r.option_index >= 0 && r.option_index < counts.length) {
        counts[r.option_index] = r.cnt;
        total += r.cnt;
      }
    }
    return { total, counts };
  },

  listDuePolls(now = Date.now()) {
    return getDb().prepare('SELECT * FROM polls WHERE closed = 0 AND ends_at IS NOT NULL AND ends_at <= ?').all(now);
  },

  closePoll(pollId) {
    getDb().prepare('UPDATE polls SET closed = 1 WHERE id = ?').run(pollId);
    return this.getPollById(pollId);
  },

  // Suggestions
  createSuggestion({ suggestionCode, guildId, channelId, authorId, title, content }) {
    const db = getDb();
    const res = db.prepare(`
      INSERT INTO suggestions (suggestion_code, guild_id, channel_id, author_id, title, content, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 'open', ?)
    `).run(suggestionCode, guildId, channelId, authorId, title, content, Date.now());
    return this.getSuggestionById(res.lastInsertRowid);
  },

  attachSuggestionMessage(id, messageId) {
    getDb().prepare('UPDATE suggestions SET message_id = ? WHERE id = ?').run(messageId, id);
  },

  getSuggestionById(id) {
    return getDb().prepare('SELECT * FROM suggestions WHERE id = ?').get(id) || null;
  },

  getSuggestionByCode(guildId, code) {
    return getDb().prepare('SELECT * FROM suggestions WHERE guild_id = ? AND UPPER(suggestion_code) = UPPER(?)').get(guildId, code) || null;
  },

  voteSuggestion(suggestionId, userId, voteValue) {
    const db = getDb();
    const val = voteValue >= 0 ? 1 : -1;
    const existing = db.prepare('SELECT vote FROM suggestion_votes WHERE suggestion_id = ? AND user_id = ?').get(suggestionId, userId);
    let action = 'voted';
    if (existing && existing.vote === val) {
      db.prepare('DELETE FROM suggestion_votes WHERE suggestion_id = ? AND user_id = ?').run(suggestionId, userId);
      action = 'removed';
    } else if (existing) {
      db.prepare('UPDATE suggestion_votes SET vote = ?, voted_at = ? WHERE suggestion_id = ? AND user_id = ?').run(val, Date.now(), suggestionId, userId);
      action = 'switched';
    } else {
      db.prepare('INSERT INTO suggestion_votes (suggestion_id, user_id, vote, voted_at) VALUES (?, ?, ?, ?)').run(suggestionId, userId, val, Date.now());
    }
    return { action, counts: this.getSuggestionCounts(suggestionId) };
  },

  getSuggestionCounts(suggestionId) {
    const row = getDb().prepare(`
      SELECT
        SUM(CASE WHEN vote = 1 THEN 1 ELSE 0 END) AS up,
        SUM(CASE WHEN vote = -1 THEN 1 ELSE 0 END) AS down
      FROM suggestion_votes WHERE suggestion_id = ?
    `).get(suggestionId);
    return { up: row?.up || 0, down: row?.down || 0 };
  },

  updateSuggestionStatus(suggestionId, status, reviewerId, reason = null) {
    getDb().prepare(`
      UPDATE suggestions SET status = ?, reviewed_by = ?, staff_reason = ?, reviewed_at = ? WHERE id = ?
    `).run(status, reviewerId, reason, Date.now(), suggestionId);
    return this.getSuggestionById(suggestionId);
  },

  // Scheduled announcements & reminders
  scheduleAnnouncement({ guildId, channelId, authorId, title, content, pingRoleId = null, scheduledFor }) {
    const db = getDb();
    const res = db.prepare(`
      INSERT INTO scheduled_announcements (guild_id, channel_id, author_id, title, content, ping_role_id, scheduled_for, sent, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
    `).run(guildId, channelId, authorId, title, content, pingRoleId, scheduledFor, Date.now());
    return db.prepare('SELECT * FROM scheduled_announcements WHERE id = ?').get(res.lastInsertRowid);
  },

  listDueAnnouncements(now = Date.now()) {
    return getDb().prepare('SELECT * FROM scheduled_announcements WHERE sent = 0 AND scheduled_for <= ? ORDER BY scheduled_for ASC').all(now);
  },

  markAnnouncementSent(id) {
    getDb().prepare('UPDATE scheduled_announcements SET sent = 1, sent_at = ? WHERE id = ?').run(Date.now(), id);
  },

  createReminder({ guildId, channelId, authorId, message, intervalMinutes }) {
    const db = getDb();
    const now = Date.now();
    const mins = Math.max(5, Math.min(10080, Number(intervalMinutes) || 60));
    const res = db.prepare(`
      INSERT INTO community_reminders (guild_id, channel_id, author_id, message, interval_minutes, next_run_at, active, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?)
    `).run(guildId, channelId, authorId, message, mins, now + mins * 60 * 1000, now);
    return db.prepare('SELECT * FROM community_reminders WHERE id = ?').get(res.lastInsertRowid);
  },

  listDueReminders(now = Date.now()) {
    return getDb().prepare('SELECT * FROM community_reminders WHERE active = 1 AND next_run_at <= ?').all(now);
  },

  advanceReminderNextRun(id, intervalMinutes) {
    const nextAt = Date.now() + Math.max(5, Number(intervalMinutes) || 60) * 60 * 1000;
    getDb().prepare('UPDATE community_reminders SET next_run_at = ? WHERE id = ?').run(nextAt, id);
  },

  getCommunityStats(guildId) {
    const db = getDb();
    const pollsOpen = db.prepare('SELECT COUNT(*) AS cnt FROM polls WHERE guild_id = ? AND closed = 0').get(guildId)?.cnt || 0;
    const pollVotes = db.prepare('SELECT COUNT(*) AS cnt FROM poll_votes pv JOIN polls p ON p.id = pv.poll_id WHERE p.guild_id = ?').get(guildId)?.cnt || 0;
    const suggestionsTotal = db.prepare('SELECT COUNT(*) AS cnt FROM suggestions WHERE guild_id = ?').get(guildId)?.cnt || 0;
    const suggestionsOpen = db.prepare("SELECT COUNT(*) AS cnt FROM suggestions WHERE guild_id = ? AND status = 'open'").get(guildId)?.cnt || 0;
    const suggestionsApproved = db.prepare("SELECT COUNT(*) AS cnt FROM suggestions WHERE guild_id = ? AND status IN ('approved','implemented')").get(guildId)?.cnt || 0;
    const giveawaysActive = db.prepare('SELECT COUNT(*) AS cnt FROM giveaways WHERE guild_id = ? AND ended = 0').get(guildId)?.cnt || 0;
    const pendingAnnouncements = db.prepare('SELECT COUNT(*) AS cnt FROM scheduled_announcements WHERE guild_id = ? AND sent = 0').get(guildId)?.cnt || 0;
    const milestones = db.prepare('SELECT * FROM community_milestones_sent WHERE guild_id = ? ORDER BY sent_at DESC LIMIT 10').all(guildId);
    const totalTrackedHours = Math.round(
      ((db.prepare('SELECT SUM(total_seconds) AS s FROM playtime_records WHERE guild_id = ?').get(guildId)?.s || 0) / 3600)
    );
    return {
      guildId,
      pollsOpen,
      pollVotes,
      suggestionsTotal,
      suggestionsOpen,
      suggestionsApproved,
      giveawaysActive,
      pendingAnnouncements,
      milestones,
      totalTrackedHours,
    };
  },
};
