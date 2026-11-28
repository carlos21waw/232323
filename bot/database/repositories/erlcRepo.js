import { getDb } from '../connection.js';

export const erlcRepo = {
  recordApiStatus({ endpoint, status, ok, error = null, latencyMs = 0, rateRemaining = null, rateReset = null }) {
    const db = getDb();
    const now = Date.now();
    const prev = db.prepare('SELECT last_success_at, last_failure_at FROM erlc_api_status WHERE endpoint = ?').get(endpoint);
    const lastSuccessAt = ok ? now : (prev?.last_success_at ?? null);
    const lastFailureAt = ok ? (prev?.last_failure_at ?? null) : now;
    db.prepare(`
      INSERT INTO erlc_api_status (endpoint, last_status, last_ok, last_error, last_latency_ms, rate_limit_remaining, rate_limit_reset, last_success_at, last_failure_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(endpoint) DO UPDATE SET
        last_status = excluded.last_status,
        last_ok = excluded.last_ok,
        last_error = excluded.last_error,
        last_latency_ms = excluded.last_latency_ms,
        rate_limit_remaining = excluded.rate_limit_remaining,
        rate_limit_reset = excluded.rate_limit_reset,
        last_success_at = excluded.last_success_at,
        last_failure_at = excluded.last_failure_at,
        updated_at = excluded.updated_at
    `).run(endpoint, status, ok ? 1 : 0, error, latencyMs, rateRemaining, rateReset, lastSuccessAt, lastFailureAt, now);
  },

  getAllApiStatuses() {
    return getDb().prepare('SELECT * FROM erlc_api_status ORDER BY endpoint ASC').all();
  },

  upsertAccountMapping(discordId, robloxId, robloxUsername, verifiedBy) {
    getDb().prepare(`
      INSERT INTO erlc_account_mappings (discord_id, roblox_id, roblox_username, verified_by, created_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(discord_id) DO UPDATE SET roblox_id = excluded.roblox_id, roblox_username = excluded.roblox_username, verified_by = excluded.verified_by
    `).run(discordId, String(robloxId), robloxUsername, verifiedBy, Date.now());
  },

  getMappingByDiscordId(discordId) {
    return getDb().prepare('SELECT * FROM erlc_account_mappings WHERE discord_id = ?').get(discordId) || null;
  },

  getAllMappings() {
    return getDb().prepare('SELECT * FROM erlc_account_mappings').all();
  },

  insertKillLog({ fingerprint, killer, victim, timestampRaw, raw }) {
    const res = getDb().prepare(`
      INSERT OR IGNORE INTO erlc_kill_logs (fingerprint, killer, victim, timestamp_raw, raw_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(fingerprint, killer, victim, timestampRaw, JSON.stringify(raw), Date.now());
    return res.changes > 0;
  },

  insertJoinLog({ fingerprint, player, joinType, timestampRaw, raw }) {
    const res = getDb().prepare(`
      INSERT OR IGNORE INTO erlc_join_logs (fingerprint, player, join_type, timestamp_raw, raw_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(fingerprint, player, joinType, timestampRaw, JSON.stringify(raw), Date.now());
    return res.changes > 0;
  },

  insertModLog({ fingerprint, moderator, action, reason, timestampRaw, raw }) {
    const res = getDb().prepare(`
      INSERT OR IGNORE INTO erlc_mod_logs (fingerprint, moderator, action, reason, timestamp_raw, raw_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(fingerprint, moderator, action, reason, timestampRaw, JSON.stringify(raw), Date.now());
    return res.changes > 0;
  },

  insertVehicleEvent({ fingerprint, owner, vehicleName, texture, raw }) {
    const res = getDb().prepare(`
      INSERT OR IGNORE INTO erlc_vehicle_events (fingerprint, owner, vehicle_name, texture, raw_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(fingerprint, owner, vehicleName, texture, JSON.stringify(raw), Date.now());
    return res.changes > 0;
  },

  insertEmergencyCall({ fingerprint, caller, position, callText, raw }) {
    const res = getDb().prepare(`
      INSERT OR IGNORE INTO erlc_emergency_calls (fingerprint, caller, position, call_text, raw_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(fingerprint, caller, position, callText, JSON.stringify(raw), Date.now());
    return res.changes > 0;
  },

  recordCommandExecution({ guildId, executorId, commandText, success, statusCode, responseText }) {
    getDb().prepare(`
      INSERT INTO erlc_command_history (guild_id, executor_id, command_text, success, status_code, response_text, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(guildId, executorId, commandText, success ? 1 : 0, statusCode, responseText, Date.now());
  },

  addWhitelist(guildId, type, identifier, notes, addedBy) {
    getDb().prepare(`
      INSERT OR REPLACE INTO erlc_whitelists (guild_id, whitelist_type, identifier, notes, added_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(guildId, type, identifier.trim(), notes || null, addedBy, Date.now());
  },

  removeWhitelist(guildId, type, identifier) {
    const res = getDb().prepare(`
      DELETE FROM erlc_whitelists WHERE guild_id = ? AND whitelist_type = ? AND LOWER(identifier) = LOWER(?)
    `).run(guildId, type, identifier.trim());
    return res.changes > 0;
  },

  listWhitelists(guildId, type) {
    return getDb().prepare(`
      SELECT * FROM erlc_whitelists WHERE guild_id = ? AND whitelist_type = ? ORDER BY created_at DESC
    `).all(guildId, type);
  },

  getCommsMessage(guildId) {
    const row = getDb().prepare('SELECT comms_message FROM erlc_config WHERE guild_id = ?').get(guildId);
    return row?.comms_message || 'All active personnel must remain in an authorized communications channel.';
  },

  setCommsMessage(guildId, message) {
    getDb().prepare(`
      INSERT INTO erlc_config (guild_id, comms_message, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(guild_id) DO UPDATE SET comms_message = excluded.comms_message, updated_at = excluded.updated_at
    `).run(guildId, message, Date.now());
  },

  recentKills(limit = 25) {
    return getDb().prepare('SELECT * FROM erlc_kill_logs ORDER BY timestamp_raw DESC LIMIT ?').all(limit);
  },

  recentJoins(limit = 25) {
    return getDb().prepare('SELECT * FROM erlc_join_logs ORDER BY timestamp_raw DESC LIMIT ?').all(limit);
  },

  recentModLogs(limit = 25) {
    return getDb().prepare('SELECT * FROM erlc_mod_logs ORDER BY timestamp_raw DESC LIMIT ?').all(limit);
  },
};
