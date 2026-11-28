import { getDb } from '../connection.js';
import { APPLICATION_DECISIONS } from '../../../shared/constants/index.js';

const DEFAULT_QUESTIONS = [
  { key: 'why_wvrp', prompt: 'Why do you want to join the West Virginia Roleplay Staff Team?', maxLength: 1000 },
  { key: 'experience', prompt: 'Describe your prior ER:LC or Discord moderation experience.', maxLength: 1000 },
  { key: 'rdm_scenario', prompt: 'How would you handle an RDM scene where both players blame each other?', maxLength: 1000 },
  { key: 'availability', prompt: 'What is your weekly availability and timezone?', maxLength: 400 },
  { key: 'integrity', prompt: 'Do you understand all WVRP regulations and confirm your answers are your own?', maxLength: 400 },
];

export const applicationRepo = {
  getConfig(guildId) {
    const db = getDb();
    let row = db.prepare('SELECT * FROM application_config WHERE guild_id = ?').get(guildId);
    if (!row) {
      db.prepare(`
        INSERT INTO application_config (guild_id, enabled, updated_at) VALUES (?, 1, ?)
      `).run(guildId, Date.now());
      row = db.prepare('SELECT * FROM application_config WHERE guild_id = ?').get(guildId);
    }
    return row;
  },

  setEnabled(guildId, enabled) {
    const db = getDb();
    this.getConfig(guildId);
    db.prepare('UPDATE application_config SET enabled = ?, updated_at = ? WHERE guild_id = ?')
      .run(enabled ? 1 : 0, Date.now(), guildId);
    return this.getConfig(guildId);
  },

  updateConfig(guildId, patch = {}) {
    const db = getDb();
    const cur = this.getConfig(guildId);
    const next = {
      enabled: patch.enabled !== undefined ? (patch.enabled ? 1 : 0) : cur.enabled,
      review_channel_id: patch.review_channel_id !== undefined ? patch.review_channel_id : cur.review_channel_id,
      accepted_role_id: patch.accepted_role_id !== undefined ? patch.accepted_role_id : cur.accepted_role_id,
      allowed_types_json: patch.allowed_types_json !== undefined
        ? (typeof patch.allowed_types_json === 'string' ? patch.allowed_types_json : JSON.stringify(patch.allowed_types_json))
        : (cur.allowed_types_json || '["staff","media","cet"]'),
      open_at: patch.open_at !== undefined ? patch.open_at : cur.open_at,
      close_at: patch.close_at !== undefined ? patch.close_at : cur.close_at,
      cooldown_hours: patch.cooldown_hours !== undefined ? Number(patch.cooldown_hours) : (cur.cooldown_hours ?? 24),
      min_account_age_days: patch.min_account_age_days !== undefined ? Number(patch.min_account_age_days) : (cur.min_account_age_days ?? 7),
      discussion_channel_id: patch.discussion_channel_id !== undefined ? patch.discussion_channel_id : cur.discussion_channel_id,
      updated_at: Date.now(),
    };
    db.prepare(`
      UPDATE application_config
      SET enabled = ?, review_channel_id = ?, accepted_role_id = ?,
          allowed_types_json = ?, open_at = ?, close_at = ?,
          cooldown_hours = ?, min_account_age_days = ?, discussion_channel_id = ?, updated_at = ?
      WHERE guild_id = ?
    `).run(
      next.enabled,
      next.review_channel_id,
      next.accepted_role_id,
      next.allowed_types_json,
      next.open_at,
      next.close_at,
      next.cooldown_hours,
      next.min_account_age_days,
      next.discussion_channel_id,
      next.updated_at,
      guildId
    );
    return this.getConfig(guildId);
  },

  getQuestions(guildId) {
    const db = getDb();
    let rows = db.prepare('SELECT * FROM application_questions WHERE guild_id = ? ORDER BY sort_order ASC, id ASC').all(guildId);
    if (rows.length === 0) {
      const insert = db.prepare(`
        INSERT INTO application_questions (guild_id, sort_order, question_key, prompt, required, max_length)
        VALUES (?, ?, ?, ?, 1, ?)
      `);
      const tx = db.transaction(() => {
        DEFAULT_QUESTIONS.forEach((q, idx) => {
          insert.run(guildId, idx + 1, q.key, q.prompt, q.maxLength);
        });
      });
      tx();
      rows = db.prepare('SELECT * FROM application_questions WHERE guild_id = ? ORDER BY sort_order ASC, id ASC').all(guildId);
    }
    return rows;
  },

  addQuestion({ guildId, key, prompt, maxLength = 1000, required = true }) {
    const db = getDb();
    this.getQuestions(guildId);
    const maxOrder = db.prepare('SELECT MAX(sort_order) AS m FROM application_questions WHERE guild_id = ?').get(guildId)?.m || 0;
    const cleanKey = String(key).toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 40) || `q_${Date.now()}`;
    const res = db.prepare(`
      INSERT INTO application_questions (guild_id, sort_order, question_key, prompt, required, max_length)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(guildId, maxOrder + 1, cleanKey, String(prompt).slice(0, 250), required ? 1 : 0, Math.min(4000, Math.max(50, Number(maxLength) || 1000)));
    return db.prepare('SELECT * FROM application_questions WHERE id = ?').get(res.lastInsertRowid);
  },

  updateQuestion({ guildId, id, prompt = null, maxLength = null, required = null }) {
    const db = getDb();
    const cur = db.prepare('SELECT * FROM application_questions WHERE guild_id = ? AND id = ?').get(guildId, id);
    if (!cur) return null;
    db.prepare(`
      UPDATE application_questions SET prompt = ?, max_length = ?, required = ? WHERE guild_id = ? AND id = ?
    `).run(
      prompt ? String(prompt).slice(0, 250) : cur.prompt,
      maxLength !== null ? Math.min(4000, Math.max(50, Number(maxLength) || 1000)) : cur.max_length,
      required !== null ? (required ? 1 : 0) : cur.required,
      guildId,
      id
    );
    return db.prepare('SELECT * FROM application_questions WHERE id = ?').get(id);
  },

  deleteQuestion(guildId, id) {
    const res = getDb().prepare('DELETE FROM application_questions WHERE guild_id = ? AND id = ?').run(guildId, id);
    return res.changes > 0;
  },

  createSubmission({
    applicationCode,
    guildId,
    applicantDiscordId,
    applicantDiscordTag,
    applicantRobloxId = null,
    applicantRobloxUsername = null,
    source = 'discord',
    appType = 'staff',
    answers = [],
    activity = null,
    sapling = null,
  }) {
    const db = getDb();
    const now = Date.now();
    const tx = db.transaction(() => {
      const res = db.prepare(`
        INSERT INTO applications (
          application_code, guild_id, applicant_discord_id, applicant_discord_tag,
          applicant_roblox_id, applicant_roblox_username, source, app_type, status,
          sapling_score, sapling_status, sapling_raw_json, submitted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)
      `).run(
        applicationCode,
        guildId,
        applicantDiscordId,
        applicantDiscordTag,
        applicantRobloxId,
        applicantRobloxUsername,
        source,
        appType,
        sapling?.score ?? null,
        sapling?.status ?? 'unavailable',
        sapling?.raw ? JSON.stringify(sapling.raw) : null,
        now
      );

      const appId = res.lastInsertRowid;
      const ansStmt = db.prepare(`
        INSERT INTO application_answers (application_id, question_key, question_prompt, answer_text)
        VALUES (?, ?, ?, ?)
      `);
      for (const a of answers) {
        ansStmt.run(appId, a.key, a.prompt, a.answer);
      }

      db.prepare(`
        INSERT INTO application_activity (
          application_id, tracking_supported, started_at, submitted_at, duration_ms,
          page_exits, page_returns, typed_chars, pasted_chars, paste_events, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        appId,
        activity?.trackingSupported ? 1 : 0,
        activity?.startedAt ?? now,
        now,
        activity?.durationMs ?? 0,
        activity?.pageExits ?? 0,
        activity?.pageReturns ?? 0,
        activity?.typedChars ?? 0,
        activity?.pastedChars ?? 0,
        activity?.pasteEvents ?? 0,
        activity?.notes ?? (source.startsWith('discord') ? 'Submitted via Discord Modal (browser activity tracking unavailable in Discord modals).' : 'Tracked via authenticated WVRP OAuth Application Portal.')
      );

      return appId;
    });

    const appId = tx();
    return this.getFullById(appId);
  },

  attachReviewMessage(applicationId, channelId, messageId) {
    getDb().prepare('UPDATE applications SET review_channel_id = ?, review_message_id = ? WHERE id = ?')
      .run(channelId, messageId, applicationId);
  },

  updateDmStatus(applicationId, status, errorText = null) {
    getDb().prepare('UPDATE applications SET dm_status = ?, dm_error = ? WHERE id = ?')
      .run(status, errorText, applicationId);
  },

  getById(id) {
    return getDb().prepare('SELECT * FROM applications WHERE id = ?').get(id) || null;
  },

  getByCode(applicationCode) {
    return getDb().prepare('SELECT * FROM applications WHERE UPPER(application_code) = UPPER(?)').get(applicationCode) || null;
  },

  findActiveSubmission(guildId, discordId, appType = null) {
    const db = getDb();
    if (appType) {
      return db.prepare(`
        SELECT * FROM applications
        WHERE guild_id = ? AND applicant_discord_id = ? AND app_type = ?
          AND status IN ('pending', 'info_requested')
        ORDER BY submitted_at DESC LIMIT 1
      `).get(guildId, discordId, appType) || null;
    }
    return db.prepare(`
      SELECT * FROM applications
      WHERE guild_id = ? AND applicant_discord_id = ?
        AND status IN ('pending', 'info_requested')
      ORDER BY submitted_at DESC LIMIT 1
    `).get(guildId, discordId) || null;
  },

  getLatestDecidedByApplicant(guildId, discordId) {
    return getDb().prepare(`
      SELECT * FROM applications
      WHERE guild_id = ? AND applicant_discord_id = ? AND decided_at IS NOT NULL
      ORDER BY decided_at DESC LIMIT 1
    `).get(guildId, discordId) || null;
  },

  listApplications(guildId, { status = null, appType = null, limit = 20 } = {}) {
    const db = getDb();
    const clauses = ['guild_id = ?'];
    const params = [guildId];
    if (status) {
      clauses.push('status = ?');
      params.push(status);
    }
    if (appType) {
      clauses.push('app_type = ?');
      params.push(appType);
    }
    params.push(Math.max(1, Math.min(50, Number(limit) || 20)));
    return db.prepare(`
      SELECT * FROM applications WHERE ${clauses.join(' AND ')} ORDER BY submitted_at DESC LIMIT ?
    `).all(...params);
  },

  getFullById(id) {
    const db = getDb();
    const app = this.getById(id);
    if (!app) return null;
    const answers = db.prepare('SELECT * FROM application_answers WHERE application_id = ? ORDER BY id ASC').all(id);
    const activity = db.prepare('SELECT * FROM application_activity WHERE application_id = ?').get(id) || null;
    const decisions = db.prepare('SELECT * FROM application_decisions WHERE application_id = ? ORDER BY created_at DESC').all(id);
    const interviews = db.prepare('SELECT * FROM application_interviews WHERE application_id = ? ORDER BY created_at DESC').all(id);
    const notes = db.prepare('SELECT * FROM application_notes WHERE application_id = ? ORDER BY created_at DESC').all(id);
    return { ...app, answers, activity, decisions, interviews, notes };
  },

  getHistoryByApplicant(guildId, discordId) {
    const db = getDb();
    return db.prepare(`
      SELECT a.*, d.reviewer_discord_id, d.decision, d.reason, d.created_at AS decision_created_at
      FROM applications a
      LEFT JOIN application_decisions d ON d.application_id = a.id
      WHERE a.guild_id = ? AND a.applicant_discord_id = ?
      ORDER BY a.submitted_at DESC
    `).all(guildId, discordId);
  },

  assignReviewer(applicationId, reviewerDiscordId, actorDiscordId = null) {
    const db = getDb();
    db.prepare('UPDATE applications SET assigned_reviewer_id = ? WHERE id = ?').run(reviewerDiscordId, applicationId);
    this.logReviewerAction(applicationId, actorDiscordId || reviewerDiscordId, 'assigned_reviewer', `Assigned to ${reviewerDiscordId}`);
    return this.getFullById(applicationId);
  },

  requestClarification(applicationId, reviewerDiscordId, message) {
    const db = getDb();
    db.prepare(`
      UPDATE applications SET status = ?, pending_clarification = 1 WHERE id = ?
    `).run(APPLICATION_DECISIONS.INFO_REQUESTED, applicationId);
    this.logReviewerAction(applicationId, reviewerDiscordId, 'info_requested', message);
    return this.getFullById(applicationId);
  },

  scheduleInterview({ applicationId, schedulerId, scheduledAt, location = 'WVRP Interview Waiting VC', notes = null }) {
    const db = getDb();
    const now = Date.now();
    const res = db.prepare(`
      INSERT INTO application_interviews (application_id, scheduler_id, scheduled_at, location, notes, status, created_at)
      VALUES (?, ?, ?, ?, ?, 'scheduled', ?)
    `).run(applicationId, schedulerId, scheduledAt, location, notes, now);
    db.prepare('UPDATE applications SET interview_at = ?, interview_notes = ? WHERE id = ?').run(scheduledAt, notes, applicationId);
    this.logReviewerAction(applicationId, schedulerId, 'interview_scheduled', `At ${scheduledAt} (${location})`);
    return {
      interview: db.prepare('SELECT * FROM application_interviews WHERE id = ?').get(res.lastInsertRowid),
      application: this.getFullById(applicationId),
    };
  },

  addApplicationNote({ applicationId, authorId, note }) {
    const db = getDb();
    const res = db.prepare(`
      INSERT INTO application_notes (application_id, author_id, note, created_at) VALUES (?, ?, ?, ?)
    `).run(applicationId, authorId, note, Date.now());
    return db.prepare('SELECT * FROM application_notes WHERE id = ?').get(res.lastInsertRowid);
  },

  listApplicationNotes(applicationId) {
    return getDb().prepare('SELECT * FROM application_notes WHERE application_id = ? ORDER BY created_at DESC').all(applicationId);
  },

  getAnalytics(guildId, days = 30) {
    const db = getDb();
    const since = Date.now() - days * 24 * 60 * 60 * 1000;
    const totals = db.prepare(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending,
        SUM(CASE WHEN status = 'info_requested' THEN 1 ELSE 0 END) AS info_requested,
        SUM(CASE WHEN status = 'accepted' THEN 1 ELSE 0 END) AS accepted,
        SUM(CASE WHEN status = 'denied' THEN 1 ELSE 0 END) AS denied,
        AVG(CASE WHEN decided_at IS NOT NULL THEN (decided_at - submitted_at) ELSE NULL END) AS avg_turnaround_ms
      FROM applications
      WHERE guild_id = ? AND submitted_at >= ?
    `).get(guildId, since);

    const byType = db.prepare(`
      SELECT COALESCE(app_type, 'staff') AS app_type, COUNT(*) AS cnt
      FROM applications
      WHERE guild_id = ? AND submitted_at >= ?
      GROUP BY COALESCE(app_type, 'staff')
    `).all(guildId, since);

    const topReviewers = db.prepare(`
      SELECT reviewer_discord_id, COUNT(*) AS cnt
      FROM application_decisions d
      JOIN applications a ON a.id = d.application_id
      WHERE a.guild_id = ? AND d.created_at >= ?
      GROUP BY reviewer_discord_id
      ORDER BY cnt DESC LIMIT 5
    `).all(guildId, since);

    const decidedCount = (totals?.accepted || 0) + (totals?.denied || 0);
    const acceptanceRate = decidedCount > 0 ? Math.round(((totals?.accepted || 0) / decidedCount) * 100) : null;

    return {
      guildId,
      days,
      total: totals?.total || 0,
      pending: totals?.pending || 0,
      infoRequested: totals?.info_requested || 0,
      accepted: totals?.accepted || 0,
      denied: totals?.denied || 0,
      acceptanceRate,
      avgTurnaroundMs: totals?.avg_turnaround_ms ? Math.round(totals.avg_turnaround_ms) : null,
      byType,
      topReviewers,
    };
  },

  recordDecisionTransactional({ applicationId, reviewerDiscordId, decision, reason = null }) {
    const db = getDb();
    const now = Date.now();
    const tx = db.transaction(() => {
      const app = db.prepare('SELECT * FROM applications WHERE id = ?').get(applicationId);
      if (!app) {
        return { ok: false, error: 'Application not found.' };
      }
      if (app.status !== APPLICATION_DECISIONS.PENDING && app.status !== APPLICATION_DECISIONS.INFO_REQUESTED) {
        return {
          ok: false,
          conflict: true,
          error: `Application #${app.application_code} has already been ${app.status} by <@${app.decided_by}>.`,
          existing: app,
        };
      }

      db.prepare(`
        UPDATE applications
        SET status = ?, pending_clarification = 0, decided_at = ?, decided_by = ?, decision_reason = ?
        WHERE id = ?
      `).run(decision, now, reviewerDiscordId, reason, applicationId);

      db.prepare(`
        INSERT INTO application_decisions (application_id, applicant_discord_id, applicant_roblox_id, reviewer_discord_id, decision, reason, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(applicationId, app.applicant_discord_id, app.applicant_roblox_id, reviewerDiscordId, decision, reason, now);

      db.prepare(`
        INSERT INTO application_reviewer_history (application_id, reviewer_discord_id, action, details, created_at)
        VALUES (?, ?, ?, ?, ?)
      `).run(applicationId, reviewerDiscordId, decision, reason, now);

      return { ok: true, application: this.getFullById(applicationId) };
    });

    return tx();
  },

  logReviewerAction(applicationId, reviewerDiscordId, action, details = null) {
    getDb().prepare(`
      INSERT INTO application_reviewer_history (application_id, reviewer_discord_id, action, details, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(applicationId, reviewerDiscordId, action, details, Date.now());
  },
};
