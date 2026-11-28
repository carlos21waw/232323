export const migration001 = {
  id: '001_initial_schema',
  up(db) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS migrations (
        id TEXT PRIMARY KEY,
        applied_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS users (
        discord_id TEXT PRIMARY KEY,
        username TEXT,
        global_name TEXT,
        avatar_url TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS roblox_accounts (
        discord_id TEXT PRIMARY KEY,
        roblox_id TEXT NOT NULL,
        roblox_username TEXT NOT NULL,
        display_name TEXT,
        verified_via TEXT DEFAULT 'manual',
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS guild_settings (
        guild_id TEXT NOT NULL,
        key TEXT NOT NULL,
        value TEXT,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (guild_id, key)
      );

      -- TICKETS
      CREATE TABLE IF NOT EXISTS tickets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ticket_code TEXT UNIQUE NOT NULL,
        guild_id TEXT NOT NULL,
        channel_id TEXT UNIQUE NOT NULL,
        opener_id TEXT NOT NULL,
        category TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'open',
        priority TEXT NOT NULL DEFAULT 'normal',
        claimed_by TEXT,
        escalated INTEGER NOT NULL DEFAULT 0,
        ai_paused INTEGER NOT NULL DEFAULT 0,
        subject TEXT,
        linked_application_id INTEGER,
        last_activity_at INTEGER NOT NULL,
        idle_warned_at INTEGER,
        closed_by TEXT,
        close_reason TEXT,
        created_at INTEGER NOT NULL,
        closed_at INTEGER
      );

      CREATE TABLE IF NOT EXISTS ticket_participants (
        ticket_id INTEGER NOT NULL,
        user_id TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'participant',
        added_by TEXT,
        added_at INTEGER NOT NULL,
        PRIMARY KEY (ticket_id, user_id),
        FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS ticket_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ticket_id INTEGER NOT NULL,
        message_id TEXT UNIQUE NOT NULL,
        author_id TEXT NOT NULL,
        author_tag TEXT NOT NULL,
        author_avatar TEXT,
        is_bot INTEGER NOT NULL DEFAULT 0,
        content TEXT,
        attachments_json TEXT,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS ticket_transcripts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ticket_id INTEGER UNIQUE NOT NULL,
        ticket_code TEXT NOT NULL,
        opener_id TEXT NOT NULL,
        file_path TEXT NOT NULL,
        message_count INTEGER NOT NULL DEFAULT 0,
        participants_json TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS ticket_blacklists (
        guild_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        reason TEXT,
        added_by TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (guild_id, user_id)
      );

      -- APPLICATIONS
      CREATE TABLE IF NOT EXISTS application_config (
        guild_id TEXT PRIMARY KEY,
        enabled INTEGER NOT NULL DEFAULT 1,
        review_channel_id TEXT,
        accepted_role_id TEXT,
        portal_url TEXT,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS application_questions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        guild_id TEXT NOT NULL,
        sort_order INTEGER NOT NULL,
        question_key TEXT NOT NULL,
        prompt TEXT NOT NULL,
        required INTEGER NOT NULL DEFAULT 1,
        max_length INTEGER NOT NULL DEFAULT 1000
      );

      CREATE TABLE IF NOT EXISTS applications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        application_code TEXT UNIQUE NOT NULL,
        guild_id TEXT NOT NULL,
        applicant_discord_id TEXT NOT NULL,
        applicant_discord_tag TEXT,
        applicant_roblox_id TEXT,
        applicant_roblox_username TEXT,
        source TEXT NOT NULL DEFAULT 'discord',
        status TEXT NOT NULL DEFAULT 'pending',
        review_channel_id TEXT,
        review_message_id TEXT,
        sapling_score REAL,
        sapling_status TEXT,
        sapling_raw_json TEXT,
        dm_status TEXT,
        dm_error TEXT,
        submitted_at INTEGER NOT NULL,
        decided_at INTEGER,
        decided_by TEXT,
        decision_reason TEXT
      );

      CREATE TABLE IF NOT EXISTS application_answers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        application_id INTEGER NOT NULL,
        question_key TEXT NOT NULL,
        question_prompt TEXT NOT NULL,
        answer_text TEXT NOT NULL,
        FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS application_activity (
        application_id INTEGER PRIMARY KEY,
        tracking_supported INTEGER NOT NULL DEFAULT 0,
        started_at INTEGER,
        submitted_at INTEGER,
        duration_ms INTEGER,
        page_exits INTEGER NOT NULL DEFAULT 0,
        page_returns INTEGER NOT NULL DEFAULT 0,
        typed_chars INTEGER NOT NULL DEFAULT 0,
        pasted_chars INTEGER NOT NULL DEFAULT 0,
        paste_events INTEGER NOT NULL DEFAULT 0,
        notes TEXT,
        FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS application_decisions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        application_id INTEGER NOT NULL,
        applicant_discord_id TEXT NOT NULL,
        applicant_roblox_id TEXT,
        reviewer_discord_id TEXT NOT NULL,
        decision TEXT NOT NULL,
        reason TEXT,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS application_reviewer_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        application_id INTEGER NOT NULL,
        reviewer_discord_id TEXT NOT NULL,
        action TEXT NOT NULL,
        details TEXT,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (application_id) REFERENCES applications(id) ON DELETE CASCADE
      );

      -- STAFF, MODERATION, SHIFTS, DEPARTMENTS, TRAINING
      CREATE TABLE IF NOT EXISTS staff_records (
        guild_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        rank_name TEXT DEFAULT 'Staff',
        department_id INTEGER,
        status TEXT NOT NULL DEFAULT 'active',
        points INTEGER NOT NULL DEFAULT 0,
        joined_staff_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (guild_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS infractions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        case_code TEXT UNIQUE NOT NULL,
        guild_id TEXT NOT NULL,
        target_user_id TEXT NOT NULL,
        issuer_user_id TEXT NOT NULL,
        type TEXT NOT NULL,
        reason TEXT NOT NULL,
        roles_removed_json TEXT,
        revoked INTEGER NOT NULL DEFAULT 0,
        revoked_by TEXT,
        revoke_reason TEXT,
        revoked_at INTEGER,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS promotions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        promo_code TEXT UNIQUE NOT NULL,
        guild_id TEXT NOT NULL,
        target_user_id TEXT NOT NULL,
        issuer_user_id TEXT NOT NULL,
        action_type TEXT NOT NULL DEFAULT 'promotion',
        old_rank TEXT,
        new_rank TEXT NOT NULL,
        reason TEXT NOT NULL,
        revoked INTEGER NOT NULL DEFAULT 0,
        revoked_by TEXT,
        revoke_reason TEXT,
        revoked_at INTEGER,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS blacklists (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        guild_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        blacklist_type TEXT NOT NULL,
        reason TEXT,
        issuer_id TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 1,
        created_at INTEGER NOT NULL,
        removed_by TEXT,
        removed_at INTEGER
      );

      CREATE TABLE IF NOT EXISTS shifts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        guild_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        department TEXT DEFAULT 'General Staff',
        started_at INTEGER NOT NULL,
        ended_at INTEGER,
        duration_ms INTEGER DEFAULT 0,
        erlc_verified INTEGER NOT NULL DEFAULT 0,
        notes TEXT
      );

      CREATE TABLE IF NOT EXISTS staff_feedback (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        guild_id TEXT NOT NULL,
        author_id TEXT NOT NULL,
        target_staff_id TEXT NOT NULL,
        rating INTEGER NOT NULL,
        comments TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS departments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        guild_id TEXT NOT NULL,
        code TEXT NOT NULL,
        name TEXT NOT NULL,
        lead_role_id TEXT,
        member_role_id TEXT,
        description TEXT,
        created_at INTEGER NOT NULL,
        UNIQUE (guild_id, code)
      );

      CREATE TABLE IF NOT EXISTS training_sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        guild_id TEXT NOT NULL,
        department_code TEXT NOT NULL,
        host_id TEXT NOT NULL,
        title TEXT NOT NULL,
        scheduled_at INTEGER,
        status TEXT NOT NULL DEFAULT 'scheduled',
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS training_evaluations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        training_id INTEGER NOT NULL,
        trainee_id TEXT NOT NULL,
        evaluator_id TEXT NOT NULL,
        passed INTEGER NOT NULL DEFAULT 0,
        score INTEGER,
        notes TEXT,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (training_id) REFERENCES training_sessions(id) ON DELETE CASCADE
      );

      -- SESSIONS
      CREATE TABLE IF NOT EXISTS sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        guild_id TEXT NOT NULL,
        host_id TEXT NOT NULL,
        status TEXT NOT NULL,
        channel_id TEXT,
        message_id TEXT,
        notes TEXT,
        votes_required INTEGER NOT NULL DEFAULT 5,
        created_at INTEGER NOT NULL,
        ended_at INTEGER
      );

      CREATE TABLE IF NOT EXISTS session_votes (
        session_id INTEGER NOT NULL,
        user_id TEXT NOT NULL,
        voted_at INTEGER NOT NULL,
        PRIMARY KEY (session_id, user_id),
        FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
      );

      -- GIVEAWAYS
      CREATE TABLE IF NOT EXISTS giveaways (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        giveaway_code TEXT UNIQUE NOT NULL,
        guild_id TEXT NOT NULL,
        channel_id TEXT NOT NULL,
        message_id TEXT,
        host_id TEXT NOT NULL,
        prize TEXT NOT NULL,
        winner_count INTEGER NOT NULL DEFAULT 1,
        ends_at INTEGER NOT NULL,
        ended INTEGER NOT NULL DEFAULT 0,
        winners_json TEXT,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS giveaway_entries (
        giveaway_id INTEGER NOT NULL,
        user_id TEXT NOT NULL,
        entered_at INTEGER NOT NULL,
        PRIMARY KEY (giveaway_id, user_id),
        FOREIGN KEY (giveaway_id) REFERENCES giveaways(id) ON DELETE CASCADE
      );

      -- ECONOMY
      CREATE TABLE IF NOT EXISTS economy_accounts (
        guild_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        cash INTEGER NOT NULL DEFAULT 0,
        bank INTEGER NOT NULL DEFAULT 0,
        last_daily_at INTEGER DEFAULT 0,
        last_work_at INTEGER DEFAULT 0,
        last_rob_at INTEGER DEFAULT 0,
        last_hack_at INTEGER DEFAULT 0,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (guild_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS economy_transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        guild_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        type TEXT NOT NULL,
        amount INTEGER NOT NULL,
        balance_after INTEGER NOT NULL,
        description TEXT,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS shop_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        guild_id TEXT NOT NULL,
        item_key TEXT NOT NULL,
        name TEXT NOT NULL,
        description TEXT NOT NULL,
        price INTEGER NOT NULL,
        sell_price INTEGER NOT NULL,
        role_id TEXT,
        stock INTEGER DEFAULT -1,
        UNIQUE (guild_id, item_key)
      );

      CREATE TABLE IF NOT EXISTS user_inventory (
        guild_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        item_key TEXT NOT NULL,
        quantity INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (guild_id, user_id, item_key)
      );

      -- ER:LC INTEGRATION
      CREATE TABLE IF NOT EXISTS erlc_config (
        guild_id TEXT PRIMARY KEY,
        enabled INTEGER NOT NULL DEFAULT 1,
        poll_interval_ms INTEGER NOT NULL DEFAULT 15000,
        comms_message TEXT DEFAULT 'All active personnel must remain in an authorized communications channel.',
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS erlc_api_status (
        endpoint TEXT PRIMARY KEY,
        last_status INTEGER,
        last_ok INTEGER NOT NULL DEFAULT 0,
        last_error TEXT,
        last_latency_ms INTEGER,
        rate_limit_remaining INTEGER,
        rate_limit_reset INTEGER,
        last_success_at INTEGER,
        last_failure_at INTEGER,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS erlc_player_snapshots (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        roblox_id TEXT,
        player_name TEXT NOT NULL,
        team TEXT,
        permission TEXT,
        callsign TEXT,
        captured_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS erlc_account_mappings (
        discord_id TEXT PRIMARY KEY,
        roblox_id TEXT NOT NULL,
        roblox_username TEXT NOT NULL,
        verified_by TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS erlc_server_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        fingerprint TEXT UNIQUE NOT NULL,
        event_type TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        occurred_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS erlc_kill_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        fingerprint TEXT UNIQUE NOT NULL,
        killer TEXT,
        victim TEXT,
        timestamp_raw INTEGER NOT NULL,
        raw_json TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS erlc_join_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        fingerprint TEXT UNIQUE NOT NULL,
        player TEXT NOT NULL,
        join_type TEXT NOT NULL,
        timestamp_raw INTEGER NOT NULL,
        raw_json TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS erlc_vehicle_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        fingerprint TEXT UNIQUE NOT NULL,
        owner TEXT,
        vehicle_name TEXT,
        texture TEXT,
        raw_json TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS erlc_emergency_calls (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        fingerprint TEXT UNIQUE NOT NULL,
        caller TEXT,
        position TEXT,
        call_text TEXT,
        raw_json TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS erlc_mod_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        fingerprint TEXT UNIQUE NOT NULL,
        moderator TEXT,
        action TEXT,
        reason TEXT,
        timestamp_raw INTEGER NOT NULL,
        raw_json TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS erlc_command_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        guild_id TEXT,
        executor_id TEXT NOT NULL,
        command_text TEXT NOT NULL,
        success INTEGER NOT NULL DEFAULT 0,
        status_code INTEGER,
        response_text TEXT,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS erlc_whitelists (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        guild_id TEXT NOT NULL,
        whitelist_type TEXT NOT NULL,
        identifier TEXT NOT NULL,
        notes TEXT,
        added_by TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        UNIQUE (guild_id, whitelist_type, identifier)
      );

      -- WATCHDOG & AI
      CREATE TABLE IF NOT EXISTS watchdog_incidents (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        incident_code TEXT UNIQUE NOT NULL,
        guild_id TEXT NOT NULL,
        player_username TEXT NOT NULL,
        player_id TEXT,
        category TEXT NOT NULL,
        severity TEXT NOT NULL DEFAULT 'medium',
        confidence REAL,
        summary TEXT NOT NULL,
        evidence_json TEXT NOT NULL,
        ai_analysis TEXT,
        status TEXT NOT NULL DEFAULT 'open',
        channel_id TEXT,
        message_id TEXT,
        event_timestamp INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS watchdog_reviews (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        incident_id INTEGER NOT NULL,
        reviewer_id TEXT NOT NULL,
        action TEXT NOT NULL,
        notes TEXT,
        created_at INTEGER NOT NULL,
        FOREIGN KEY (incident_id) REFERENCES watchdog_incidents(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS ai_config (
        guild_id TEXT PRIMARY KEY,
        enabled INTEGER NOT NULL DEFAULT 1,
        watchdog_enabled INTEGER NOT NULL DEFAULT 1,
        watchdog_auto_actions INTEGER NOT NULL DEFAULT 0,
        cooldown_ms INTEGER NOT NULL DEFAULT 5000,
        allowed_channels_json TEXT NOT NULL DEFAULT '[]',
        escalation_role_id TEXT,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ai_activity_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        guild_id TEXT,
        channel_id TEXT,
        user_id TEXT,
        feature TEXT NOT NULL,
        prompt_summary TEXT,
        response_summary TEXT,
        escalated INTEGER NOT NULL DEFAULT 0,
        success INTEGER NOT NULL DEFAULT 1,
        error_text TEXT,
        latency_ms INTEGER,
        created_at INTEGER NOT NULL
      );

      -- ACCOUNT, AFK, PLAYTIME, AUDIT, OAUTH
      CREATE TABLE IF NOT EXISTS afk_statuses (
        guild_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        reason TEXT NOT NULL,
        since_at INTEGER NOT NULL,
        PRIMARY KEY (guild_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS playtime_records (
        guild_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        total_seconds INTEGER NOT NULL DEFAULT 0,
        voice_seconds INTEGER NOT NULL DEFAULT 0,
        shift_seconds INTEGER NOT NULL DEFAULT 0,
        erlc_seconds INTEGER NOT NULL DEFAULT 0,
        last_seen_at INTEGER,
        PRIMARY KEY (guild_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        guild_id TEXT,
        actor_id TEXT NOT NULL,
        action TEXT NOT NULL,
        target_id TEXT,
        details_json TEXT,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS oauth_sessions (
        session_token TEXT PRIMARY KEY,
        discord_id TEXT NOT NULL,
        username TEXT NOT NULL,
        global_name TEXT,
        avatar TEXT,
        access_token TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      );

      -- INDEXES
      CREATE INDEX IF NOT EXISTS idx_tickets_guild_status ON tickets(guild_id, status);
      CREATE INDEX IF NOT EXISTS idx_tickets_opener ON tickets(opener_id);
      CREATE INDEX IF NOT EXISTS idx_ticket_messages_ticket ON ticket_messages(ticket_id);
      CREATE INDEX IF NOT EXISTS idx_apps_guild_status ON applications(guild_id, status);
      CREATE INDEX IF NOT EXISTS idx_apps_applicant ON applications(applicant_discord_id);
      CREATE INDEX IF NOT EXISTS idx_infractions_target ON infractions(guild_id, target_user_id);
      CREATE INDEX IF NOT EXISTS idx_promotions_target ON promotions(guild_id, target_user_id);
      CREATE INDEX IF NOT EXISTS idx_blacklists_lookup ON blacklists(guild_id, user_id, blacklist_type, active);
      CREATE INDEX IF NOT EXISTS idx_shifts_user ON shifts(guild_id, user_id, ended_at);
      CREATE INDEX IF NOT EXISTS idx_econ_tx_user ON economy_transactions(guild_id, user_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_watchdog_status ON watchdog_incidents(guild_id, status);
      CREATE INDEX IF NOT EXISTS idx_audit_guild ON audit_logs(guild_id, created_at);
    `);
  },
};
