import { initializeDatabase, closeDatabase } from '../bot/database/index.js';
import { createWvrpClient } from '../bot/client.js';
import { loadCommands } from '../bot/handlers/commandHandler.js';
import { loadEvents } from '../bot/handlers/eventHandler.js';
import { getConfig } from '../bot/config/index.js';

async function runDiagnostics() {
  const cfg = getConfig();
  const dbInfo = initializeDatabase();
  const client = createWvrpClient();
  const cmdReport = await loadCommands(client);
  const evtReport = await loadEvents(client);

  const missingEnv = [];
  if (!cfg.discord.token) missingEnv.push('DISCORD_TOKEN');
  if (!cfg.discord.clientId) missingEnv.push('DISCORD_CLIENT_ID');
  if (!cfg.discord.guildId) missingEnv.push('DISCORD_GUILD_ID');
  if (!cfg.erlc.apiKey) missingEnv.push('ERLC_API_KEY');
  if (!cfg.groq.apiKey) missingEnv.push('GROQ_API_KEY');
  if (!cfg.sapling.apiKey) missingEnv.push('SAPLING_API_KEY');

  const summary = {
    database: { ok: true, migrationsTotal: dbInfo.total, appliedNow: dbInfo.appliedNow },
    commands: { loaded: cmdReport.loaded.length, failed: cmdReport.failed, duplicates: cmdReport.duplicates },
    events: { loaded: evtReport.loaded.length, failed: evtReport.failed },
    envMissingOptionalOrRequired: missingEnv,
  };

  console.log(JSON.stringify(summary, null, 2));
  closeDatabase();

  if (cmdReport.failed.length > 0 || cmdReport.duplicates.length > 0 || evtReport.failed.length > 0) {
    process.exit(1);
  }
}

runDiagnostics().catch((err) => {
  console.error('Diagnostics failed:', err);
  process.exit(1);
});
