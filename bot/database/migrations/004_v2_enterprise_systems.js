export const migration004 = {
  id: '004_v2_enterprise_systems',
  up(db) {
    db.exec(`
      -- 1. MONITORING, HEALTH & TELEMETRY
      CREATE TABLE IF NOT EXISTS system_health_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        component TEXT NOT NULL,
        status TEXT NOT NULL,
        message TEXT NOT NULL,
        details_json TEXT,
        recovered INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS job_heartbeats (
        job_name TEXT PRIMARY KEY,
        interval_ms INTEGER NOT NULL,
        last_started_at INTEGER,
        last_finished_at INTEGER,
        last_status TEXT NOT NULL DEFAULT 'unknown',
        last_error TEXT,
        consecutive_failures INTEGER NOT NULL DEFAULT 0,
        missed_count INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS command_telemetry (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        guild_id TEXT,
        command_name TEXT NOT NULL,
        source TEXT NOT NULL DEFAULT 'slash',
        user_id TEXT,
        success INTEGER NOT NULL DEFAULT 1,
        latency_ms INTEGER NOT NULL DEFAULT 0,
        error_message TEXT,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS rate_limit_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        guild_id TEXT,
        user_id TEXT NOT NULL,
        scope TEXT NOT NULL,
        hits INTEGER NOT NULL DEFAULT 1,
        blocked INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      );

      -- 2. SECURITY & ANTI-ABUSE
      CREATE TABLE IF NOT EXISTS security_incidents (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        incident_code TEXT UNIQUE NOT NULL,
        guild_id TEXT,
        category TEXT NOT NULL,
        severity TEXT NOT NULL DEFAULT 'medium',
        user_id TEXT,
        actor_id TEXT,
        target_id TEXT,
        summary TEXT NOT NULL,
        details_json TEXT,
        status TEXT NOT NULL DEFAULT 'open',
        reviewed_by TEXT,
        reviewed_at INTEGER,
        created_at INTEGER NOT NULL
      );

      -- 3. TICKET MANAGEMENT V2
      ALTER TABLE tickets ADD COLUMN assigned_management_id TEXT;
      ALTER TABLE tickets ADD COLUMN pending_info INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE tickets ADD COLUMN pending_at INTEGER;
      ALTER TABLE tickets ADD COLUMN reopened_at INTEGER;
      ALTER TABLE tickets ADD COLUMN reopened_by TEXT;

      CREATE TABLE IF NOT EXISTS ticket_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ticket_id INTEGER NOT NULL,
        event_type TEXT NOT NULL,
        actor_id TEXT,
        target_id TEXT,
        summary TEXT,
        details_json TEXT,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE
      );

      -- 4. STAFF MANAGEMENT V2
      CREATE TABLE IF NOT EXISTS staff_notes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        guild_id TEXT NOT NULL,
        target_user_id TEXT NOT NULL,
        author_id TEXT NOT NULL,
        note TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS staff_recognitions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        recognition_code TEXT UNIQUE NOT NULL,
        guild_id TEXT NOT NULL,
        target_user_id TEXT NOT NULL,
        issuer_id TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'commendation',
        message TEXT NOT NULL,
        points_awarded INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS staff_attendance_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        guild_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        status TEXT NOT NULL,
        source TEXT NOT NULL DEFAULT 'manual',
        notes TEXT,
        recorded_by TEXT,
        created_at INTEGER NOT NULL
      );

      -- 5. RECRUITMENT & APPLICATIONS V2
      ALTER TABLE application_config ADD COLUMN allowed_types_json TEXT NOT NULL DEFAULT '["staff","media","cet"]';
      ALTER TABLE application_config ADD COLUMN open_at INTEGER;
      ALTER TABLE application_config ADD COLUMN close_at INTEGER;
      ALTER TABLE application_config ADD COLUMN cooldown_hours INTEGER NOT NULL DEFAULT 24;
      ALTER TABLE application_config ADD COLUMN min_account_age_days INTEGER NOT NULL DEFAULT 7;
      ALTER TABLE application_config ADD COLUMN discussion_channel_id TEXT;

      ALTER TABLE applications ADD COLUMN app_type TEXT NOT NULL DEFAULT 'staff';
      ALTER TABLE applications ADD COLUMN assigned_reviewer_id TEXT;
      ALTER TABLE applications ADD COLUMN interview_at INTEGER;
      ALTER TABLE applications ADD COLUMN interview_notes TEXT;
      ALTER TABLE applications ADD COLUMN pending_clarification INTEGER NOT NULL DEFAULT 0;

      CREATE TABLE IF NOT EXISTS application_interviews (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        application_id INTEGER NOT NULL,
        scheduler_id TEXT NOT NULL,
        scheduled_at INTEGER NOT NULL,
        location TEXT,
        notes TEXT,
        status TEXT NOT NULL DEFAULT 'scheduled',
        created_at INTEGER NOT NULL,
        FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS application_notes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        application_id INTEGER NOT NULL,
        author_id TEXT NOT NULL,
        note TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE
      );

      -- 6. AI KNOWLEDGE BASE V2 (RANK-AWARE ACLs)
      ALTER TABLE ai_knowledge_base ADD COLUMN access_level INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE ai_knowledge_base ADD COLUMN department_code TEXT;

      -- 7. COMMUNITY ENGAGEMENT V2
      CREATE TABLE IF NOT EXISTS community_config (
        guild_id TEXT PRIMARY KEY,
        welcome_enabled INTEGER NOT NULL DEFAULT 1,
        goodbye_enabled INTEGER NOT NULL DEFAULT 1,
        boost_enabled INTEGER NOT NULL DEFAULT 1,
        tag_enabled INTEGER NOT NULL DEFAULT 1,
        milestones_enabled INTEGER NOT NULL DEFAULT 1,
        announcements_channel_id TEXT,
        suggestions_channel_id TEXT,
        polls_channel_id TEXT,
        goodbye_channel_id TEXT,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS polls (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        poll_code TEXT UNIQUE NOT NULL,
        guild_id TEXT NOT NULL,
        channel_id TEXT NOT NULL,
        message_id TEXT,
        creator_id TEXT NOT NULL,
        question TEXT NOT NULL,
        options_json TEXT NOT NULL,
        ends_at INTEGER,
        closed INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS poll_votes (
        poll_id INTEGER NOT NULL,
        user_id TEXT NOT NULL,
        option_index INTEGER NOT NULL,
        voted_at INTEGER NOT NULL,
        PRIMARY KEY (poll_id, user_id),
        FOREIGN KEY (poll_id) REFERENCES polls(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS suggestions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        suggestion_code TEXT UNIQUE NOT NULL,
        guild_id TEXT NOT NULL,
        channel_id TEXT NOT NULL,
        message_id TEXT,
        author_id TEXT NOT NULL,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'open',
        staff_reason TEXT,
        reviewed_by TEXT,
        reviewed_at INTEGER,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS suggestion_votes (
        suggestion_id INTEGER NOT NULL,
        user_id TEXT NOT NULL,
        vote INTEGER NOT NULL,
        voted_at INTEGER NOT NULL,
        PRIMARY KEY (suggestion_id, user_id),
        FOREIGN KEY (suggestion_id) REFERENCES suggestions(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS scheduled_announcements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        guild_id TEXT NOT NULL,
        channel_id TEXT NOT NULL,
        author_id TEXT NOT NULL,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        ping_role_id TEXT,
        scheduled_for INTEGER NOT NULL,
        sent INTEGER NOT NULL DEFAULT 0,
        sent_at INTEGER,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS community_reminders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        guild_id TEXT NOT NULL,
        channel_id TEXT NOT NULL,
        author_id TEXT NOT NULL,
        message TEXT NOT NULL,
        interval_minutes INTEGER NOT NULL,
        next_run_at INTEGER NOT NULL,
        active INTEGER NOT NULL DEFAULT 1,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS community_milestones_sent (
        guild_id TEXT NOT NULL,
        milestone_type TEXT NOT NULL,
        milestone_value INTEGER NOT NULL,
        sent_at INTEGER NOT NULL,
        PRIMARY KEY (guild_id, milestone_type, milestone_value)
      );

      -- 8. ER:LC SESSION MANAGEMENT V2
      ALTER TABLE sessions ADD COLUMN server_name TEXT;
      ALTER TABLE sessions ADD COLUMN join_key TEXT;
      ALTER TABLE sessions ADD COLUMN peak_players INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE sessions ADD COLUMN peak_queue INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE sessions ADD COLUMN duration_ms INTEGER NOT NULL DEFAULT 0;

      CREATE TABLE IF NOT EXISTS session_attendance (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id INTEGER NOT NULL,
        guild_id TEXT NOT NULL,
        discord_id TEXT,
        roblox_username TEXT NOT NULL,
        role_label TEXT,
        joined_at INTEGER NOT NULL,
        left_at INTEGER,
        duration_seconds INTEGER NOT NULL DEFAULT 0,
        FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
      );

      -- INDEXES
      CREATE INDEX IF NOT EXISTS idx_health_events_comp ON system_health_events(component, created_at);
      CREATE INDEX IF NOT EXISTS idx_cmd_telemetry_name ON command_telemetry(command_name, success, created_at);
      CREATE INDEX IF NOT EXISTS idx_rate_limit_user ON rate_limit_events(guild_id, user_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_security_inc_guild ON security_incidents(guild_id, status, created_at);
      CREATE INDEX IF NOT EXISTS idx_ticket_events_tid ON ticket_events(ticket_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_staff_notes_target ON staff_notes(guild_id, target_user_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_staff_recog_target ON staff_recognitions(guild_id, target_user_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_staff_att_user ON staff_attendance_logs(guild_id, user_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_polls_guild ON polls(guild_id, closed, ends_at);
      CREATE INDEX IF NOT EXISTS idx_suggestions_guild ON suggestions(guild_id, status, created_at);
      CREATE INDEX IF NOT EXISTS idx_sched_ann_due ON scheduled_announcements(sent, scheduled_for);
      CREATE INDEX IF NOT EXISTS idx_session_att_sid ON session_attendance(session_id, discord_id);
    `);
  },
};
