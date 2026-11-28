# West Virginia Roleplay (WVRP) — Production Hosting & Disaster Recovery Guide

## 1. Prerequisites
- **Node.js**: v20.11+ or v22 LTS (`node -v`)
- **Process Manager**: PM2 (`npm install -g pm2`)
- **Build Tools**: Native C++ toolchain for `better-sqlite3` (`python3`, `make`, `g++`)
- **Storage**: Persistent local disk or SSD mount for `./data/database/` and `./data/logs/` (never ephemeral `/tmp`)

## 2. Environment Configuration
1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Fill in **required core secrets**:
   - `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`, `DISCORD_GUILD_ID`
   - `APP_URL` and `SESSION_SECRET` (generate 64+ random hex bytes)
3. Configure **integrations** (features report `UNKNOWN` or stay gracefully disabled if unset):
   - `ERLC_API_KEY`, `GROQ_API_KEY`, `SAPLING_API_KEY`, `COOKIE_API_KEY`, `BLOXLINK_API_KEY`
4. Configure **channel & role IDs** (`CHANNEL_MONITORING_ALERTS`, `CHANNEL_SECURITY_LOGS`, `CHANNEL_TICKET_LOGS`, `CHANNEL_APPLICATION_REVIEW`, `CHANNEL_APPLICATION_DISCUSSION`, etc.).

## 3. Database Migration & Verification
```bash
npm install
npm run migrate
npm run diagnostics
```
Expected diagnostics output shows SQLite integrity `ok` and all 4 migrations applied (`001` through `004`).

## 4. Deploy Slash Commands
Deploy to your WVRP guild first for instant propagation:
```bash
npm run deploy
```
Perform a schema validation dry run before touching Discord REST API:
```bash
node deploy-commands.js --dry-run
```

## 5. Continuous Hosting with PM2
Start the unified WVRP Discord bot + OAuth portal server:
```bash
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup
```
Useful PM2 operations:
- View live logs: `pm2 logs wvrp-bot`
- Reload after updates: `npm run migrate && npm run deploy && pm2 restart wvrp-bot`
- Process status: `pm2 status`

## 6. Rotating Logs
Application logs write into `./data/logs/` with automatic **daily + 5 MB size rotation** and **14-day retention pruning**. All tokens and API keys (`DISCORD_TOKEN`, `GROQ_API_KEY`, `Bearer ...`, etc.) are automatically masked before writing.

## 7. SQLite WAL Backups & Disaster Recovery
- Automated WAL-safe backups run inside `scheduledTasks` every `DB_BACKUP_INTERVAL_MINUTES` (default `360` minutes / 6 hours) and retain `DB_BACKUP_RETENTION_DAYS` (default `14` days, preserving at least the 3 newest verified snapshots).
- Create a manual verified backup anytime:
  ```bash
  npm run backup
  ```
- Inspect available backups and restore cleanly:
  ```bash
  node scripts/restore.js ./data/database/backups/<backup-file>.db --force
  ```
  `scripts/restore.js` runs `PRAGMA integrity_check` on the target backup first, takes a pre-restore safety snapshot of the active database, clears stale `-wal`/`-shm` sidecars, and swaps cleanly. Restart `pm2 restart wvrp-bot` immediately after restoring.

## 8. Monitoring & Post-Deploy Checks
1. Run `/systemhealth` (Management+) inside Discord to verify Gateway, SQLite, scheduled job heartbeats, and all 6 integrations.
2. Run `/security status` (Management+) to verify secret redaction and SQLite `PRAGMA quick_check`.
3. Run `/commandaudit` (Management+) to confirm zero duplicate command names/aliases and check 24h command failure telemetry.
