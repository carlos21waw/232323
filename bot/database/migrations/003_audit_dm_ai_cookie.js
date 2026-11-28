export const migration003 = {
  id: '003_audit_dm_ai_cookie',
  up(db) {
    db.exec(`
      ALTER TABLE ticket_transcripts ADD COLUMN transcript_url TEXT;
      ALTER TABLE ticket_transcripts ADD COLUMN provider TEXT NOT NULL DEFAULT 'local';

      CREATE TABLE IF NOT EXISTS dm_notifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        dedupe_key TEXT UNIQUE NOT NULL,
        guild_id TEXT,
        recipient_id TEXT NOT NULL,
        actor_id TEXT,
        event_type TEXT NOT NULL,
        reference_code TEXT,
        status TEXT NOT NULL,
        error_text TEXT,
        attempts INTEGER NOT NULL DEFAULT 1,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_dm_notifications_guild ON dm_notifications(guild_id, status, created_at);
      CREATE INDEX IF NOT EXISTS idx_dm_notifications_recipient ON dm_notifications(recipient_id, created_at);

      CREATE TABLE IF NOT EXISTS ai_knowledge_base (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        guild_id TEXT NOT NULL,
        topic_key TEXT NOT NULL,
        title TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'general',
        content TEXT NOT NULL,
        updated_by TEXT,
        updated_at INTEGER NOT NULL,
        UNIQUE (guild_id, topic_key)
      );

      CREATE INDEX IF NOT EXISTS idx_ai_kb_guild ON ai_knowledge_base(guild_id, category);

      ALTER TABLE ai_config ADD COLUMN personality TEXT NOT NULL DEFAULT 'professional';
      ALTER TABLE ai_config ADD COLUMN escalation_rules_json TEXT NOT NULL DEFAULT '[]';
      ALTER TABLE ai_config ADD COLUMN staff_min_level INTEGER NOT NULL DEFAULT 2;
      ALTER TABLE ai_config ADD COLUMN allow_staff_assistant INTEGER NOT NULL DEFAULT 1;
    `);
  },
};
