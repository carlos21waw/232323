export const migration002 = {
  id: '002_screenshot_systems',
  up(db) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS verification_codes (
        discord_id TEXT PRIMARY KEY,
        roblox_id TEXT NOT NULL,
        roblox_username TEXT NOT NULL,
        code TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS leave_requests (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        loa_code TEXT UNIQUE NOT NULL,
        guild_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        from_date TEXT NOT NULL,
        until_date TEXT NOT NULL,
        days INTEGER NOT NULL,
        reason TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        reviewer_id TEXT,
        reviewed_at INTEGER,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS session_status_panels (
        guild_id TEXT PRIMARY KEY,
        channel_id TEXT NOT NULL,
        message_id TEXT NOT NULL,
        started_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      ALTER TABLE shifts ADD COLUMN paused INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE shifts ADD COLUMN paused_at INTEGER;
      ALTER TABLE shifts ADD COLUMN paused_total_ms INTEGER NOT NULL DEFAULT 0;
    `);
  },
};
