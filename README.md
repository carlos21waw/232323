# West Virginia Roleplay (WVRP) — Discord Components V2 Management Bot

Production Discord.js v14 management bot built exclusively for **West Virginia Roleplay (WVRP)**, an Emergency Response: Liberty County (ER:LC) roleplay community.

## Architecture Overview
- **Bot Core (`bot/`)**: Modular ES Modules, Discord.js v14 **Components V2** (`ContainerBuilder`, `SectionBuilder`, `TextDisplayBuilder`, `SeparatorBuilder`, `MediaGalleryBuilder`, `ThumbnailBuilder`, `MessageFlags.IsComponentsV2`), unified slash (`/`) and prefix (`-`) command handlers.
- **Database (`bot/database/`)**: Persistent SQLite via `better-sqlite3` with WAL mode, migrations, indexes, and parameterized repositories.
- **Integrations (`bot/services/`)**:
  - Official **ER:LC API v2** (`https://api.erlc.gg/v2`) with caching, rate-limit handling, `403` fail-fast, polling checkpoints, and health telemetry.
  - **Groq AI** Community Support Assistant inside tickets (with per-ticket pause/resume & staff escalation) + **Groq Watchdog AI** analyzing verified ER:LC logs.
  - **Sapling AI Detection** for staff application analysis (presented strictly as indicators).
  - **Roblox & Bloxlink** lookups and Open Cloud group join request management.
- **Authenticated OAuth Application Portal (`dashboard/`)**: Express server providing Discord OAuth2 sign-in to genuinely track browser duration, visibility exits/returns, typed vs pasted characters, and serve authenticated HTML ticket transcripts.

## Setup & Deployment

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure environment variables:
   ```bash
   cp .env.example .env
   ```
   Fill in `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`, `DISCORD_GUILD_ID`, role/channel IDs, and API keys (`ERLC_API_KEY`, `GROQ_API_KEY`, `SAPLING_API_KEY`, `BLOXLINK_API_KEY`, `DISCORD_CLIENT_SECRET`).
3. Initialize database & run migrations:
   ```bash
   npm run migrate
   ```
4. Validate & deploy slash commands:
   ```bash
   node deploy-commands.js --dry-run
   node deploy-commands.js
   ```
5. Start the bot (and OAuth portal):
   ```bash
   node index.js
   ```
6. Run diagnostics & tests:
   ```bash
   npm run diagnostics
   npm test
   ```
