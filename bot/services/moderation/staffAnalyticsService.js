import { getDb } from '../../database/connection.js';
import { staffRepo } from '../../database/repositories/staffRepo.js';
import { communityRepo } from '../../database/repositories/communityRepo.js';

export const staffAnalyticsService = {
  getStaffProfile(guildId, userId, { includePrivateNotes = false, daysWindow = 30 } = {}) {
    const db = getDb();
    const sinceMs = daysWindow > 0 ? Date.now() - daysWindow * 24 * 60 * 60 * 1000 : 0;

    const record = staffRepo.getStaffRecord(guildId, userId);
    const roblox = communityRepo.getRobloxAccount(userId);
    const playtime = communityRepo.getPlaytime(guildId, userId);
    const shifts = staffRepo.listShiftsByUser(guildId, userId, sinceMs, 100);
    const allShifts = staffRepo.listShiftsByUser(guildId, userId, 0, 200);
    const infractions = staffRepo.listInfractionsByUser(guildId, userId);
    const promotions = staffRepo.listPromotionsByUser(guildId, userId);
    const loas = staffRepo.listLoas(guildId, userId);
    const feedback = staffRepo.listFeedbackByUser(guildId, userId);
    const recognitions = staffRepo.listRecognitions(guildId, userId);
    const attendance = staffRepo.listAttendance(guildId, userId);
    const training = staffRepo.listTrainingByUser(guildId, userId);

    const completedShifts = shifts.filter((s) => s.ended_at);
    const shiftDurationMs = completedShifts.reduce((acc, s) => acc + (s.duration_ms || 0), 0);
    const erlcVerifiedShifts = completedShifts.filter((s) => s.erlc_verified).length;
    const activeInfractions = infractions.filter((i) => !i.revoked);
    const activeLoa = loas.find((l) => l.status === 'accepted') || null;
    const avgRating = feedback.length > 0
      ? Number((feedback.reduce((a, b) => a + b.rating, 0) / feedback.length).toFixed(2))
      : null;

    const ticketsClaimed = db.prepare(`
      SELECT COUNT(*) AS cnt FROM tickets WHERE guild_id = ? AND claimed_by = ?
    `).get(guildId, userId)?.cnt || 0;

    const ticketsClosed = db.prepare(`
      SELECT COUNT(*) AS cnt FROM tickets WHERE guild_id = ? AND closed_by = ?
    `).get(guildId, userId)?.cnt || 0;

    const lastShiftAt = allShifts[0]?.ended_at || allShifts[0]?.started_at || null;
    const lastActiveAt = Math.max(
      lastShiftAt || 0,
      playtime.last_seen_at || 0,
      record?.updated_at || 0
    ) || null;
    const inactiveDays = lastActiveAt ? Math.floor((Date.now() - lastActiveAt) / (24 * 60 * 60 * 1000)) : null;

    // Holistic Performance Score (0-100, transparent deterministic formula)
    let score = 50;
    const hours = shiftDurationMs / (60 * 60 * 1000);
    score += Math.min(20, Math.round(hours * 2));
    score += Math.min(10, completedShifts.length * 2);
    score += Math.min(8, ticketsClaimed);
    score += Math.min(10, recognitions.length * 4);
    score += Math.min(6, training.hosted.length * 3 + training.attended.filter((t) => t.passed).length * 2);
    if (avgRating !== null) score += Math.round((avgRating - 3) * 4);
    score -= activeInfractions.length * 10;
    if (inactiveDays !== null && inactiveDays > 14 && !activeLoa) score -= 12;
    score = Math.max(0, Math.min(100, score));

    let tier = 'Satisfactory';
    if (score >= 85) tier = 'Exemplary';
    else if (score >= 70) tier = 'Strong';
    else if (score < 40) tier = 'Needs Review';

    const profile = {
      guildId,
      userId,
      record,
      roblox,
      playtime,
      shifts: {
        windowDays: daysWindow,
        completedCount: completedShifts.length,
        totalCount: allShifts.length,
        durationMs: shiftDurationMs,
        erlcVerifiedCount: erlcVerifiedShifts,
        recent: shifts.slice(0, 10),
      },
      tickets: {
        claimed: ticketsClaimed,
        closed: ticketsClosed,
      },
      infractions: {
        total: infractions.length,
        activeCount: activeInfractions.length,
        items: infractions,
      },
      promotions: {
        total: promotions.length,
        items: promotions,
      },
      loas: {
        total: loas.length,
        onApprovedLoa: Boolean(activeLoa),
        items: loas,
      },
      feedback: {
        count: feedback.length,
        avgRating,
        items: feedback,
      },
      recognitions: {
        count: recognitions.length,
        totalPoints: recognitions.reduce((a, b) => a + (b.points_awarded || 0), 0),
        items: recognitions,
      },
      attendance,
      training,
      inactivity: {
        lastActiveAt,
        inactiveDays,
        flaggedInactive: Boolean(inactiveDays !== null && inactiveDays >= 14 && !activeLoa),
      },
      performance: {
        score,
        tier,
      },
    };

    // Private Management-only notes STRICTLY omitted unless authorized & requested
    if (includePrivateNotes) {
      profile.privateNotes = staffRepo.listStaffNotes(guildId, userId);
    }

    return profile;
  },

  getLeaderboard(guildId, period = 'month', limit = 10) {
    const db = getDb();
    const sinceMs = period === 'week'
      ? Date.now() - 7 * 24 * 60 * 60 * 1000
      : period === 'month'
        ? Date.now() - 30 * 24 * 60 * 60 * 1000
        : 0;

    const shiftRows = db.prepare(`
      SELECT user_id, COUNT(*) AS shift_count, SUM(COALESCE(duration_ms, 0)) AS total_duration_ms
      FROM shifts
      WHERE guild_id = ? AND ended_at IS NOT NULL AND started_at >= ?
      GROUP BY user_id
    `).all(guildId, sinceMs);

    const ticketRows = db.prepare(`
      SELECT claimed_by AS user_id, COUNT(*) AS tickets_claimed
      FROM tickets
      WHERE guild_id = ? AND claimed_by IS NOT NULL AND created_at >= ?
      GROUP BY claimed_by
    `).all(guildId, sinceMs);

    const recogRows = db.prepare(`
      SELECT target_user_id AS user_id, SUM(points_awarded) AS recog_points
      FROM staff_recognitions
      WHERE guild_id = ? AND created_at >= ?
      GROUP BY target_user_id
    `).all(guildId, sinceMs);

    const map = new Map();
    const ensure = (uid) => {
      if (!map.has(uid)) {
        map.set(uid, { userId: uid, shiftCount: 0, totalDurationMs: 0, ticketsClaimed: 0, recogPoints: 0, compositeScore: 0 });
      }
      return map.get(uid);
    };

    for (const s of shiftRows) {
      const e = ensure(s.user_id);
      e.shiftCount = s.shift_count;
      e.totalDurationMs = s.total_duration_ms || 0;
    }
    for (const t of ticketRows) {
      ensure(t.user_id).ticketsClaimed = t.tickets_claimed;
    }
    for (const r of recogRows) {
      ensure(r.user_id).recogPoints = r.recog_points || 0;
    }

    const list = [...map.values()].map((entry) => {
      const hours = entry.totalDurationMs / (60 * 60 * 1000);
      entry.compositeScore = Math.round(hours * 10 + entry.ticketsClaimed * 5 + entry.recogPoints);
      return entry;
    });

    list.sort((a, b) => b.compositeScore - a.compositeScore || b.totalDurationMs - a.totalDurationMs);
    return list.slice(0, limit);
  },

  generateGuildStaffReport(guildId, days = 30) {
    const db = getDb();
    const since = Date.now() - days * 24 * 60 * 60 * 1000;
    const records = staffRepo.listAllStaffRecords(guildId);

    const shiftAgg = db.prepare(`
      SELECT COUNT(*) AS total_shifts, SUM(COALESCE(duration_ms, 0)) AS total_ms,
             SUM(CASE WHEN erlc_verified = 1 THEN 1 ELSE 0 END) AS verified_shifts
      FROM shifts WHERE guild_id = ? AND ended_at IS NOT NULL AND started_at >= ?
    `).get(guildId, since);

    const infAgg = db.prepare(`
      SELECT COUNT(*) AS issued, SUM(CASE WHEN revoked = 0 THEN 1 ELSE 0 END) AS active
      FROM infractions WHERE guild_id = ? AND created_at >= ?
    `).get(guildId, since);

    const promoCount = db.prepare('SELECT COUNT(*) AS cnt FROM promotions WHERE guild_id = ? AND created_at >= ?').get(guildId, since)?.cnt || 0;
    const loaPending = db.prepare("SELECT COUNT(*) AS cnt FROM leave_requests WHERE guild_id = ? AND status = 'pending'").get(guildId)?.cnt || 0;
    const recogCount = db.prepare('SELECT COUNT(*) AS cnt FROM staff_recognitions WHERE guild_id = ? AND created_at >= ?').get(guildId, since)?.cnt || 0;
    const topPerformers = this.getLeaderboard(guildId, days <= 7 ? 'week' : 'month', 5);

    return {
      guildId,
      days,
      rosterCount: records.length,
      totalShifts: shiftAgg?.total_shifts || 0,
      verifiedShifts: shiftAgg?.verified_shifts || 0,
      totalShiftDurationMs: shiftAgg?.total_ms || 0,
      infractionsIssued: infAgg?.issued || 0,
      infractionsActive: infAgg?.active || 0,
      promotionsCount: promoCount,
      pendingLoas: loaPending,
      recognitionsCount: recogCount,
      topPerformers,
    };
  },
};
