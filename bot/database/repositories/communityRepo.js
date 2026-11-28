import { getDb } from '../connection.js';

export const communityRepo = {
  // Sessions V2
  createSession({
    guildId,
    hostId,
    status,
    channelId = null,
    messageId = null,
    notes = null,
    votesRequired = 5,
    serverName = null,
    joinKey = null,
    peakPlayers = 0,
    peakQueue = 0,
  }) {
    const db = getDb();
    const now = Date.now();
    const isShutdown = status === 'shutdown';
    const res = db.prepare(`
      INSERT INTO sessions (
        guild_id, host_id, status, channel_id, message_id, notes, votes_required,
        server_name, join_key, peak_players, peak_queue, created_at, ended_at, duration_ms
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
    `).run(
      guildId,
      hostId,
      status,
      channelId,
      messageId,
      notes,
      votesRequired,
      serverName,
      joinKey,
      peakPlayers,
      peakQueue,
      now,
      isShutdown ? now : null
    );
    return db.prepare('SELECT * FROM sessions WHERE id = ?').get(res.lastInsertRowid);
  },

  getSession(id) {
    return getDb().prepare('SELECT * FROM sessions WHERE id = ?').get(id) || null;
  },

  getActiveSession(guildId) {
    return getDb().prepare(`
      SELECT * FROM sessions
      WHERE guild_id = ? AND status IN ('startup', 'low', 'full') AND ended_at IS NULL
      ORDER BY created_at DESC LIMIT 1
    `).get(guildId) || null;
  },

  updateSessionMetrics(sessionId, { playerCount = 0, queueCount = 0 } = {}) {
    getDb().prepare(`
      UPDATE sessions
      SET peak_players = MAX(COALESCE(peak_players, 0), ?),
          peak_queue = MAX(COALESCE(peak_queue, 0), ?)
      WHERE id = ?
    `).run(Number(playerCount) || 0, Number(queueCount) || 0, sessionId);
    return this.getSession(sessionId);
  },

  endActiveSession(guildId) {
    const db = getDb();
    const now = Date.now();
    const active = db.prepare(`
      SELECT * FROM sessions
      WHERE guild_id = ? AND status IN ('startup', 'low', 'full') AND ended_at IS NULL
    `).all(guildId);

    const tx = db.transaction(() => {
      for (const s of active) {
        const dur = Math.max(0, now - s.created_at);
        db.prepare('UPDATE sessions SET ended_at = ?, duration_ms = ? WHERE id = ?').run(now, dur, s.id);
        const openAtt = db.prepare('SELECT * FROM session_attendance WHERE session_id = ? AND left_at IS NULL').all(s.id);
        for (const a of openAtt) {
          const sec = Math.max(0, Math.floor((now - a.joined_at) / 1000));
          db.prepare('UPDATE session_attendance SET left_at = ?, duration_seconds = ? WHERE id = ?').run(now, sec, a.id);
        }
      }
    });
    tx();
    return active.length;
  },

  syncSessionStaffAttendance(sessionId, guildId, staffPlayers = [], robloxMappings = new Map()) {
    const db = getDb();
    const now = Date.now();
    const activeByUsername = new Map();
    for (const p of staffPlayers) {
      if (p?.username) {
        activeByUsername.set(p.username.toLowerCase(), p);
      }
    }

    const openRows = db.prepare('SELECT * FROM session_attendance WHERE session_id = ? AND left_at IS NULL').all(sessionId);
    const openMap = new Map(openRows.map((r) => [r.roblox_username.toLowerCase(), r]));

    const tx = db.transaction(() => {
      for (const [unameLower, p] of activeByUsername.entries()) {
        const discordId = p.robloxId && robloxMappings.has(p.robloxId) ? robloxMappings.get(p.robloxId) : null;
        if (!openMap.has(unameLower)) {
          db.prepare(`
            INSERT INTO session_attendance (session_id, guild_id, discord_id, roblox_username, role_label, joined_at, duration_seconds)
            VALUES (?, ?, ?, ?, ?, ?, 0)
          `).run(sessionId, guildId, discordId, p.username, p.permission || 'Staff', now);
        } else {
          const existing = openMap.get(unameLower);
          const sec = Math.max(0, Math.floor((now - existing.joined_at) / 1000));
          db.prepare('UPDATE session_attendance SET duration_seconds = ?, discord_id = COALESCE(discord_id, ?) WHERE id = ?')
            .run(sec, discordId, existing.id);
        }
      }

      for (const [unameLower, row] of openMap.entries()) {
        if (!activeByUsername.has(unameLower)) {
          const sec = Math.max(0, Math.floor((now - row.joined_at) / 1000));
          db.prepare('UPDATE session_attendance SET left_at = ?, duration_seconds = ? WHERE id = ?').run(now, sec, row.id);
        }
      }
    });
    tx();
  },

  listSessionHistory(guildId, limit = 15) {
    return getDb().prepare(`
      SELECT * FROM sessions WHERE guild_id = ? ORDER BY created_at DESC LIMIT ?
    `).all(guildId, Math.max(1, Math.min(40, Number(limit) || 15)));
  },

  getSessionStats(guildId, days = 30) {
    const db = getDb();
    const since = Date.now() - days * 24 * 60 * 60 * 1000;
    const agg = db.prepare(`
      SELECT
        COUNT(*) AS total_events,
        SUM(CASE WHEN status = 'startup' THEN 1 ELSE 0 END) AS startups,
        SUM(CASE WHEN status = 'shutdown' THEN 1 ELSE 0 END) AS shutdowns,
        SUM(CASE WHEN status = 'full' THEN 1 ELSE 0 END) AS full_count,
        MAX(COALESCE(peak_players, 0)) AS max_peak_players,
        AVG(CASE WHEN duration_ms > 0 THEN duration_ms ELSE NULL END) AS avg_duration_ms
      FROM sessions
      WHERE guild_id = ? AND created_at >= ?
    `).get(guildId, since);

    const topHosts = db.prepare(`
      SELECT host_id, COUNT(*) AS cnt
      FROM sessions
      WHERE guild_id = ? AND status = 'startup' AND created_at >= ?
      GROUP BY host_id
      ORDER BY cnt DESC LIMIT 5
    `).all(guildId, since);

    return {
      guildId,
      days,
      totalEvents: agg?.total_events || 0,
      startups: agg?.startups || 0,
      shutdowns: agg?.shutdowns || 0,
      fullCount: agg?.full_count || 0,
      maxPeakPlayers: agg?.max_peak_players || 0,
      avgDurationMs: agg?.avg_duration_ms ? Math.round(agg.avg_duration_ms) : null,
      topHosts,
    };
  },

  listSessionAttendance(sessionId) {
    return getDb().prepare(`
      SELECT * FROM session_attendance WHERE session_id = ? ORDER BY duration_seconds DESC, joined_at ASC
    `).all(sessionId);
  },

  toggleSessionVote(sessionId, userId) {
    const db = getDb();
    const existing = db.prepare('SELECT 1 FROM session_votes WHERE session_id = ? AND user_id = ?').get(sessionId, userId);
    if (existing) {
      db.prepare('DELETE FROM session_votes WHERE session_id = ? AND user_id = ?').run(sessionId, userId);
    } else {
      db.prepare('INSERT INTO session_votes (session_id, user_id, voted_at) VALUES (?, ?, ?)').run(sessionId, userId, Date.now());
    }
    const count = db.prepare('SELECT COUNT(*) AS cnt FROM session_votes WHERE session_id = ?').get(sessionId).cnt;
    return { voted: !existing, count };
  },

  // Giveaways
  createGiveaway({ giveawayCode, guildId, channelId, messageId = null, hostId, prize, winnerCount, endsAt }) {
    const res = getDb().prepare(`
      INSERT INTO giveaways (giveaway_code, guild_id, channel_id, message_id, host_id, prize, winner_count, ends_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(giveawayCode, guildId, channelId, messageId, hostId, prize, winnerCount, endsAt, Date.now());
    return this.getGiveawayById(res.lastInsertRowid);
  },

  getGiveawayById(id) {
    return getDb().prepare('SELECT * FROM giveaways WHERE id = ?').get(id) || null;
  },

  getGiveawayByCode(code) {
    return getDb().prepare('SELECT * FROM giveaways WHERE giveaway_code = ?').get(code) || null;
  },

  attachGiveawayMessage(id, messageId) {
    getDb().prepare('UPDATE giveaways SET message_id = ? WHERE id = ?').run(messageId, id);
  },

  toggleGiveawayEntry(giveawayId, userId) {
    const db = getDb();
    const exists = db.prepare('SELECT 1 FROM giveaway_entries WHERE giveaway_id = ? AND user_id = ?').get(giveawayId, userId);
    if (exists) {
      db.prepare('DELETE FROM giveaway_entries WHERE giveaway_id = ? AND user_id = ?').run(giveawayId, userId);
    } else {
      db.prepare('INSERT INTO giveaway_entries (giveaway_id, user_id, entered_at) VALUES (?, ?, ?)').run(giveawayId, userId, Date.now());
    }
    const count = db.prepare('SELECT COUNT(*) AS cnt FROM giveaway_entries WHERE giveaway_id = ?').get(giveawayId).cnt;
    return { entered: !exists, count };
  },

  getGiveawayEntries(giveawayId) {
    return getDb().prepare('SELECT user_id FROM giveaway_entries WHERE giveaway_id = ?').all(giveawayId).map((r) => r.user_id);
  },

  listDueGiveaways(now = Date.now()) {
    return getDb().prepare('SELECT * FROM giveaways WHERE ended = 0 AND ends_at <= ?').all(now);
  },

  markGiveawayEnded(id, winners) {
    getDb().prepare('UPDATE giveaways SET ended = 1, winners_json = ? WHERE id = ?').run(JSON.stringify(winners), id);
  },

  // AFK
  setAfk(guildId, userId, reason) {
    getDb().prepare(`
      INSERT OR REPLACE INTO afk_statuses (guild_id, user_id, reason, since_at) VALUES (?, ?, ?, ?)
    `).run(guildId, userId, reason, Date.now());
  },

  getAfk(guildId, userId) {
    return getDb().prepare('SELECT * FROM afk_statuses WHERE guild_id = ? AND user_id = ?').get(guildId, userId) || null;
  },

  clearAfk(guildId, userId) {
    const existing = this.getAfk(guildId, userId);
    if (!existing) return null;
    getDb().prepare('DELETE FROM afk_statuses WHERE guild_id = ? AND user_id = ?').run(guildId, userId);
    return existing;
  },

  // Playtime
  addPlaytime(guildId, userId, seconds, field = 'total_seconds') {
    const allowed = new Set(['total_seconds', 'voice_seconds', 'shift_seconds', 'erlc_seconds']);
    if (!allowed.has(field)) throw new Error('Invalid playtime column');
    const db = getDb();
    db.prepare(`
      INSERT INTO playtime_records (guild_id, user_id, ${field}, last_seen_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(guild_id, user_id) DO UPDATE SET
        ${field} = ${field} + excluded.${field},
        total_seconds = CASE WHEN '${field}' != 'total_seconds' THEN total_seconds + excluded.${field} ELSE total_seconds + excluded.${field} END,
        last_seen_at = excluded.last_seen_at
    `).run(guildId, userId, seconds, Date.now());
  },

  getPlaytime(guildId, userId) {
    return getDb().prepare('SELECT * FROM playtime_records WHERE guild_id = ? AND user_id = ?').get(guildId, userId) || {
      guild_id: guildId,
      user_id: userId,
      total_seconds: 0,
      voice_seconds: 0,
      shift_seconds: 0,
      erlc_seconds: 0,
    };
  },

  getPlaytimeLeaderboard(guildId, limit = 10) {
    return getDb().prepare('SELECT * FROM playtime_records WHERE guild_id = ? ORDER BY total_seconds DESC LIMIT ?').all(guildId, limit);
  },

  // Roblox accounts
  upsertRobloxAccount({ discordId, robloxId, robloxUsername, displayName = null, verifiedVia = 'bloxlink' }) {
    getDb().prepare(`
      INSERT INTO roblox_accounts (discord_id, roblox_id, roblox_username, display_name, verified_via, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(discord_id) DO UPDATE SET
        roblox_id = excluded.roblox_id,
        roblox_username = excluded.roblox_username,
        display_name = excluded.display_name,
        verified_via = excluded.verified_via,
        updated_at = excluded.updated_at
    `).run(discordId, String(robloxId), robloxUsername, displayName, verifiedVia, Date.now());
  },

  getRobloxAccount(discordId) {
    return getDb().prepare('SELECT * FROM roblox_accounts WHERE discord_id = ?').get(discordId) || null;
  },

  // AI Config
  getAiConfig(guildId) {
    const db = getDb();
    let cfg = db.prepare('SELECT * FROM ai_config WHERE guild_id = ?').get(guildId);
    if (!cfg) {
      db.prepare('INSERT INTO ai_config (guild_id, updated_at) VALUES (?, ?)').run(guildId, Date.now());
      cfg = db.prepare('SELECT * FROM ai_config WHERE guild_id = ?').get(guildId);
    }
    return cfg;
  },

  updateAiConfig(guildId, patch) {
    const current = this.getAiConfig(guildId);
    const next = {
      enabled: patch.enabled !== undefined ? (patch.enabled ? 1 : 0) : current.enabled,
      watchdog_enabled: patch.watchdog_enabled !== undefined ? (patch.watchdog_enabled ? 1 : 0) : current.watchdog_enabled,
      watchdog_auto_actions: patch.watchdog_auto_actions !== undefined ? (patch.watchdog_auto_actions ? 1 : 0) : current.watchdog_auto_actions,
      cooldown_ms: patch.cooldown_ms !== undefined ? patch.cooldown_ms : current.cooldown_ms,
      allowed_channels_json: patch.allowed_channels_json !== undefined ? patch.allowed_channels_json : current.allowed_channels_json,
      escalation_role_id: patch.escalation_role_id !== undefined ? patch.escalation_role_id : current.escalation_role_id,
      personality: patch.personality !== undefined ? String(patch.personality) : (current.personality || 'professional'),
      escalation_rules_json: patch.escalation_rules_json !== undefined ? patch.escalation_rules_json : (current.escalation_rules_json || '[]'),
      staff_min_level: patch.staff_min_level !== undefined ? Number(patch.staff_min_level) : (current.staff_min_level ?? 2),
      allow_staff_assistant: patch.allow_staff_assistant !== undefined ? (patch.allow_staff_assistant ? 1 : 0) : (current.allow_staff_assistant ?? 1),
    };
    getDb().prepare(`
      UPDATE ai_config
      SET enabled = ?, watchdog_enabled = ?, watchdog_auto_actions = ?, cooldown_ms = ?, allowed_channels_json = ?, escalation_role_id = ?, personality = ?, escalation_rules_json = ?, staff_min_level = ?, allow_staff_assistant = ?, updated_at = ?
      WHERE guild_id = ?
    `).run(
      next.enabled,
      next.watchdog_enabled,
      next.watchdog_auto_actions,
      next.cooldown_ms,
      next.allowed_channels_json,
      next.escalation_role_id,
      next.personality,
      next.escalation_rules_json,
      next.staff_min_level,
      next.allow_staff_assistant,
      Date.now(),
      guildId
    );
    return this.getAiConfig(guildId);
  },

  // OAuth sessions
  createOAuthSession({ sessionToken, discordId, username, globalName, avatar, accessToken, expiresAt }) {
    getDb().prepare(`
      INSERT OR REPLACE INTO oauth_sessions (session_token, discord_id, username, global_name, avatar, access_token, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(sessionToken, discordId, username, globalName, avatar, accessToken, expiresAt, Date.now());
  },

  getOAuthSession(sessionToken) {
    if (!sessionToken) return null;
    const row = getDb().prepare('SELECT * FROM oauth_sessions WHERE session_token = ?').get(sessionToken);
    if (!row || row.expires_at < Date.now()) return null;
    return row;
  },

  // Verification Codes (Roblox bio verification)
  createVerificationCode({ discordId, robloxId, robloxUsername, code, ttlMs = 15 * 60 * 1000 }) {
    const now = Date.now();
    getDb().prepare(`
      INSERT OR REPLACE INTO verification_codes (discord_id, roblox_id, roblox_username, code, created_at, expires_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(discordId, String(robloxId), robloxUsername, code, now, now + ttlMs);
    return this.getVerificationCode(discordId);
  },

  getVerificationCode(discordId) {
    const row = getDb().prepare('SELECT * FROM verification_codes WHERE discord_id = ?').get(discordId);
    if (!row || row.expires_at < Date.now()) return null;
    return row;
  },

  deleteVerificationCode(discordId) {
    getDb().prepare('DELETE FROM verification_codes WHERE discord_id = ?').run(discordId);
  },

  // Live Session Status Panels
  upsertSessionStatusPanel({ guildId, channelId, messageId, startedAt = Date.now() }) {
    const now = Date.now();
    getDb().prepare(`
      INSERT INTO session_status_panels (guild_id, channel_id, message_id, started_at, updated_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(guild_id) DO UPDATE SET
        channel_id = excluded.channel_id,
        message_id = excluded.message_id,
        updated_at = excluded.updated_at
    `).run(guildId, channelId, messageId, startedAt, now);
    return this.getSessionStatusPanel(guildId);
  },

  getSessionStatusPanel(guildId) {
    return getDb().prepare('SELECT * FROM session_status_panels WHERE guild_id = ?').get(guildId) || null;
  },
};
