import { getDb } from '../connection.js';

export const staffRepo = {
  upsertStaffRecord(guildId, userId, rankName = 'Staff', status = 'active') {
    const db = getDb();
    const now = Date.now();
    db.prepare(`
      INSERT INTO staff_records (guild_id, user_id, rank_name, status, joined_staff_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(guild_id, user_id) DO UPDATE SET rank_name = excluded.rank_name, status = excluded.status, updated_at = excluded.updated_at
    `).run(guildId, userId, rankName, status, now, now);
  },

  createInfraction({ caseCode, guildId, targetUserId, issuerUserId, type, reason, rolesRemoved = [] }) {
    const db = getDb();
    const now = Date.now();
    const res = db.prepare(`
      INSERT INTO infractions (case_code, guild_id, target_user_id, issuer_user_id, type, reason, roles_removed_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(caseCode, guildId, targetUserId, issuerUserId, type, reason, JSON.stringify(rolesRemoved), now);
    return db.prepare('SELECT * FROM infractions WHERE id = ?').get(res.lastInsertRowid);
  },

  getInfractionByCode(guildId, caseCode) {
    return getDb().prepare('SELECT * FROM infractions WHERE guild_id = ? AND case_code = ?').get(guildId, caseCode) || null;
  },

  listInfractionsByUser(guildId, userId) {
    return getDb().prepare('SELECT * FROM infractions WHERE guild_id = ? AND target_user_id = ? ORDER BY created_at DESC').all(guildId, userId);
  },

  revokeInfraction(guildId, caseCode, revokedBy, reason) {
    const db = getDb();
    const existing = this.getInfractionByCode(guildId, caseCode);
    if (!existing) return { ok: false, error: 'Infraction case not found.' };
    if (existing.revoked) return { ok: false, error: 'Infraction has already been revoked.' };
    db.prepare(`
      UPDATE infractions SET revoked = 1, revoked_by = ?, revoke_reason = ?, revoked_at = ? WHERE id = ?
    `).run(revokedBy, reason, Date.now(), existing.id);
    return { ok: true, infraction: this.getInfractionByCode(guildId, caseCode) };
  },

  createPromotion({ promoCode, guildId, targetUserId, issuerUserId, actionType = 'promotion', oldRank = null, newRank, reason }) {
    const db = getDb();
    const now = Date.now();
    const res = db.prepare(`
      INSERT INTO promotions (promo_code, guild_id, target_user_id, issuer_user_id, action_type, old_rank, new_rank, reason, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(promoCode, guildId, targetUserId, issuerUserId, actionType, oldRank, newRank, reason, now);
    this.upsertStaffRecord(guildId, targetUserId, newRank, 'active');
    return db.prepare('SELECT * FROM promotions WHERE id = ?').get(res.lastInsertRowid);
  },

  getPromotionByCode(guildId, promoCode) {
    return getDb().prepare('SELECT * FROM promotions WHERE guild_id = ? AND promo_code = ?').get(guildId, promoCode) || null;
  },

  listPromotionsByUser(guildId, userId) {
    return getDb().prepare('SELECT * FROM promotions WHERE guild_id = ? AND target_user_id = ? ORDER BY created_at DESC').all(guildId, userId);
  },

  revokePromotion(guildId, promoCode, revokedBy, reason) {
    const db = getDb();
    const existing = this.getPromotionByCode(guildId, promoCode);
    if (!existing) return { ok: false, error: 'Promotion record not found.' };
    if (existing.revoked) return { ok: false, error: 'Promotion has already been revoked.' };
    db.prepare(`
      UPDATE promotions SET revoked = 1, revoked_by = ?, revoke_reason = ?, revoked_at = ? WHERE id = ?
    `).run(revokedBy, reason, Date.now(), existing.id);
    return { ok: true, promotion: this.getPromotionByCode(guildId, promoCode) };
  },

  addBlacklist({ guildId, userId, type, reason, issuerId }) {
    const db = getDb();
    const existing = db.prepare('SELECT * FROM blacklists WHERE guild_id = ? AND user_id = ? AND blacklist_type = ? AND active = 1').get(guildId, userId, type);
    if (existing) return { ok: false, error: `User already has an active ${type} blacklist.` };
    db.prepare(`
      INSERT INTO blacklists (guild_id, user_id, blacklist_type, reason, issuer_id, active, created_at)
      VALUES (?, ?, ?, ?, ?, 1, ?)
    `).run(guildId, userId, type, reason, issuerId, Date.now());
    return { ok: true };
  },

  removeBlacklist({ guildId, userId, type, removedBy }) {
    const res = getDb().prepare(`
      UPDATE blacklists SET active = 0, removed_by = ?, removed_at = ?
      WHERE guild_id = ? AND user_id = ? AND blacklist_type = ? AND active = 1
    `).run(removedBy, Date.now(), guildId, userId, type);
    return res.changes > 0;
  },

  hasActiveBlacklist(guildId, userId, type) {
    return Boolean(getDb().prepare(`
      SELECT 1 FROM blacklists WHERE guild_id = ? AND user_id = ? AND blacklist_type = ? AND active = 1
    `).get(guildId, userId, type));
  },

  startShift(guildId, userId, department = 'General Staff', erlcVerified = false) {
    const db = getDb();
    const open = db.prepare('SELECT * FROM shifts WHERE guild_id = ? AND user_id = ? AND ended_at IS NULL').get(guildId, userId);
    if (open) return { ok: false, error: 'You already have an active shift.', shift: open };
    const now = Date.now();
    const res = db.prepare(`
      INSERT INTO shifts (guild_id, user_id, department, started_at, erlc_verified) VALUES (?, ?, ?, ?, ?)
    `).run(guildId, userId, department, now, erlcVerified ? 1 : 0);
    return { ok: true, shift: db.prepare('SELECT * FROM shifts WHERE id = ?').get(res.lastInsertRowid) };
  },

  endShift(guildId, userId, notes = null) {
    const db = getDb();
    const open = db.prepare('SELECT * FROM shifts WHERE guild_id = ? AND user_id = ? AND ended_at IS NULL').get(guildId, userId);
    if (!open) return { ok: false, error: 'No active shift found.' };
    const now = Date.now();
    const extraPaused = open.paused && open.paused_at ? Math.max(0, now - open.paused_at) : 0;
    const totalPaused = (open.paused_total_ms || 0) + extraPaused;
    const durationMs = Math.max(0, now - open.started_at - totalPaused);
    db.prepare('UPDATE shifts SET ended_at = ?, duration_ms = ?, notes = ?, paused = 0, paused_at = NULL, paused_total_ms = ? WHERE id = ?')
      .run(now, durationMs, notes, totalPaused, open.id);
    return { ok: true, shift: db.prepare('SELECT * FROM shifts WHERE id = ?').get(open.id) };
  },

  markShiftErlcVerified(shiftId) {
    getDb().prepare('UPDATE shifts SET erlc_verified = 1 WHERE id = ?').run(shiftId);
    return getDb().prepare('SELECT * FROM shifts WHERE id = ?').get(shiftId);
  },

  pauseShift(shiftId) {
    const db = getDb();
    const shift = db.prepare('SELECT * FROM shifts WHERE id = ? AND ended_at IS NULL').get(shiftId);
    if (!shift || shift.paused) return null;
    const now = Date.now();
    db.prepare('UPDATE shifts SET paused = 1, paused_at = ? WHERE id = ?').run(now, shiftId);
    return db.prepare('SELECT * FROM shifts WHERE id = ?').get(shiftId);
  },

  resumeShift(shiftId) {
    const db = getDb();
    const shift = db.prepare('SELECT * FROM shifts WHERE id = ? AND ended_at IS NULL').get(shiftId);
    if (!shift || !shift.paused) return null;
    const now = Date.now();
    const addedPause = shift.paused_at ? Math.max(0, now - shift.paused_at) : 0;
    const totalPaused = (shift.paused_total_ms || 0) + addedPause;
    db.prepare('UPDATE shifts SET paused = 0, paused_at = NULL, paused_total_ms = ?, erlc_verified = 1 WHERE id = ?')
      .run(totalPaused, shiftId);
    return db.prepare('SELECT * FROM shifts WHERE id = ?').get(shiftId);
  },

  listActiveShifts(guildId) {
    return getDb().prepare('SELECT * FROM shifts WHERE guild_id = ? AND ended_at IS NULL ORDER BY started_at ASC').all(guildId);
  },

  getShiftLeaderboard(guildId, sinceMs = 0, limit = 10) {
    return getDb().prepare(`
      SELECT user_id, COUNT(*) AS shift_count, SUM(COALESCE(duration_ms, 0)) AS total_duration_ms
      FROM shifts
      WHERE guild_id = ? AND ended_at IS NOT NULL AND started_at >= ?
      GROUP BY user_id
      ORDER BY total_duration_ms DESC
      LIMIT ?
    `).all(guildId, sinceMs, limit);
  },

  addFeedback({ guildId, authorId, targetStaffId, rating, comments }) {
    const res = getDb().prepare(`
      INSERT INTO staff_feedback (guild_id, author_id, target_staff_id, rating, comments, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(guildId, authorId, targetStaffId, rating, comments, Date.now());
    return getDb().prepare('SELECT * FROM staff_feedback WHERE id = ?').get(res.lastInsertRowid);
  },

  // Leave of Absence (LOA)
  createLoa({ loaCode, guildId, userId, fromDate, untilDate, days, reason }) {
    const res = getDb().prepare(`
      INSERT INTO leave_requests (loa_code, guild_id, user_id, from_date, until_date, days, reason, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)
    `).run(loaCode, guildId, userId, fromDate, untilDate, days, reason, Date.now());
    return getDb().prepare('SELECT * FROM leave_requests WHERE id = ?').get(res.lastInsertRowid);
  },

  getLoaByCode(guildId, loaCode) {
    return getDb().prepare('SELECT * FROM leave_requests WHERE guild_id = ? AND UPPER(loa_code) = UPPER(?)').get(guildId, loaCode) || null;
  },

  getLoaById(id) {
    return getDb().prepare('SELECT * FROM leave_requests WHERE id = ?').get(id) || null;
  },

  updateLoaStatus(id, status, reviewerId) {
    getDb().prepare(`
      UPDATE leave_requests SET status = ?, reviewer_id = ?, reviewed_at = ? WHERE id = ?
    `).run(status, reviewerId, Date.now(), id);
    return this.getLoaById(id);
  },

  listLoas(guildId, userId = null) {
    if (userId) {
      return getDb().prepare('SELECT * FROM leave_requests WHERE guild_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 20').all(guildId, userId);
    }
    return getDb().prepare('SELECT * FROM leave_requests WHERE guild_id = ? ORDER BY created_at DESC LIMIT 25').all(guildId);
  },

  getStaffRecord(guildId, userId) {
    return getDb().prepare('SELECT * FROM staff_records WHERE guild_id = ? AND user_id = ?').get(guildId, userId) || null;
  },

  listAllStaffRecords(guildId) {
    return getDb().prepare('SELECT * FROM staff_records WHERE guild_id = ? ORDER BY points DESC, updated_at DESC').all(guildId);
  },

  listShiftsByUser(guildId, userId, sinceMs = 0, limit = 50) {
    return getDb().prepare(`
      SELECT * FROM shifts WHERE guild_id = ? AND user_id = ? AND started_at >= ?
      ORDER BY started_at DESC LIMIT ?
    `).all(guildId, userId, sinceMs, limit);
  },

  listFeedbackByUser(guildId, targetStaffId, limit = 30) {
    return getDb().prepare(`
      SELECT * FROM staff_feedback WHERE guild_id = ? AND target_staff_id = ? ORDER BY created_at DESC LIMIT ?
    `).all(guildId, targetStaffId, limit);
  },

  listTrainingByUser(guildId, userId) {
    const db = getDb();
    const hosted = db.prepare('SELECT * FROM training_sessions WHERE guild_id = ? AND host_id = ? ORDER BY created_at DESC LIMIT 20').all(guildId, userId);
    const attended = db.prepare(`
      SELECT e.*, t.title, t.department_code, t.host_id
      FROM training_evaluations e
      JOIN training_sessions t ON t.id = e.training_id
      WHERE t.guild_id = ? AND e.trainee_id = ?
      ORDER BY e.created_at DESC LIMIT 20
    `).all(guildId, userId);
    return { hosted, attended };
  },

  addStaffNote({ guildId, targetUserId, authorId, note }) {
    const db = getDb();
    const res = db.prepare(`
      INSERT INTO staff_notes (guild_id, target_user_id, author_id, note, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(guildId, targetUserId, authorId, note, Date.now());
    return db.prepare('SELECT * FROM staff_notes WHERE id = ?').get(res.lastInsertRowid);
  },

  listStaffNotes(guildId, targetUserId, limit = 25) {
    return getDb().prepare(`
      SELECT * FROM staff_notes WHERE guild_id = ? AND target_user_id = ? ORDER BY created_at DESC LIMIT ?
    `).all(guildId, targetUserId, limit);
  },

  deleteStaffNote(guildId, noteId) {
    const res = getDb().prepare('DELETE FROM staff_notes WHERE guild_id = ? AND id = ?').run(guildId, noteId);
    return res.changes > 0;
  },

  createRecognition({ recognitionCode, guildId, targetUserId, issuerId, category = 'commendation', message, pointsAwarded = 10 }) {
    const db = getDb();
    const now = Date.now();
    const tx = db.transaction(() => {
      const res = db.prepare(`
        INSERT INTO staff_recognitions (recognition_code, guild_id, target_user_id, issuer_id, category, message, points_awarded, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(recognitionCode, guildId, targetUserId, issuerId, category, message, pointsAwarded, now);
      if (pointsAwarded > 0) {
        db.prepare(`
          INSERT INTO staff_records (guild_id, user_id, rank_name, status, points, joined_staff_at, updated_at)
          VALUES (?, ?, 'Staff', 'active', ?, ?, ?)
          ON CONFLICT(guild_id, user_id) DO UPDATE SET points = points + excluded.points, updated_at = excluded.updated_at
        `).run(guildId, targetUserId, pointsAwarded, now, now);
      }
      return res.lastInsertRowid;
    });
    const id = tx();
    return db.prepare('SELECT * FROM staff_recognitions WHERE id = ?').get(id);
  },

  listRecognitions(guildId, targetUserId, limit = 20) {
    return getDb().prepare(`
      SELECT * FROM staff_recognitions WHERE guild_id = ? AND target_user_id = ? ORDER BY created_at DESC LIMIT ?
    `).all(guildId, targetUserId, limit);
  },

  recordAttendance({ guildId, userId, status, source = 'manual', notes = null, recordedBy = null }) {
    const db = getDb();
    const res = db.prepare(`
      INSERT INTO staff_attendance_logs (guild_id, user_id, status, source, notes, recorded_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(guildId, userId, status, source, notes, recordedBy, Date.now());
    return db.prepare('SELECT * FROM staff_attendance_logs WHERE id = ?').get(res.lastInsertRowid);
  },

  listAttendance(guildId, userId, limit = 25) {
    return getDb().prepare(`
      SELECT * FROM staff_attendance_logs WHERE guild_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT ?
    `).all(guildId, userId, limit);
  },
};
