import dotenv from 'dotenv';
import { REST, Routes } from 'discord.js';
import { createWvrpClient } from './client.js';
import { loadCommands } from './handlers/commandHandler.js';
import { getConfig } from './config/index.js';
import { logger } from './utils/logger.js';

dotenv.config({ quiet: true });

export async function deploySlashCommands({ dryRun = false } = {}) {
  const cfg = getConfig();
  const client = createWvrpClient();
  const report = await loadCommands(client);

  if (report.failed.length > 0 || report.duplicates.length > 0) {
    logger.error('Deploy', 'Aborting slash command deployment due to validation/duplicate errors.', {
      failed: report.failed,
      duplicates: report.duplicates,
    });
    return { ok: false, report, deployedCount: 0 };
  }

  const slashPayloads = [];
  const seenSlashNames = new Set();

  for (const cmd of client.commands.values()) {
    if (!cmd.slash) continue;
    const json = typeof cmd.slash.toJSON === 'function' ? cmd.slash.toJSON() : cmd.slash;
    if (!json.name || !json.description) {
      return { ok: false, error: `Invalid slash schema in ${cmd._filePath}`, report, deployedCount: 0 };
    }
    if (seenSlashNames.has(json.name)) {
      return { ok: false, error: `Duplicate slash command name "${json.name}"`, report, deployedCount: 0 };
    }
    seenSlashNames.add(json.name);
    slashPayloads.push(json);
  }

  if (dryRun) {
    logger.info('Deploy', `Dry run validated ${slashPayloads.length} slash commands and ${report.loaded.length} total commands.`);
    return { ok: true, dryRun: true, report, validatedCount: slashPayloads.length, deployedCount: 0 };
  }

  if (!cfg.discord.token || !cfg.discord.clientId) {
    const err = 'DISCORD_TOKEN and DISCORD_CLIENT_ID must be set in .env before registering commands with Discord.';
    logger.error('Deploy', err);
    return { ok: false, error: err, report, deployedCount: 0 };
  }

  const rest = new REST({ version: '10' }).setToken(cfg.discord.token);
  const route = cfg.discord.guildId
    ? Routes.applicationGuildCommands(cfg.discord.clientId, cfg.discord.guildId)
    : Routes.applicationCommands(cfg.discord.clientId);

  const response = await rest.put(route, { body: slashPayloads });
  const deployedCount = Array.isArray(response) ? response.length : slashPayloads.length;

  logger.info('Deploy', `Successfully deployed ${deployedCount} slash commands (${cfg.discord.guildId ? `Guild ${cfg.discord.guildId}` : 'Global'}).`);
  return { ok: true, report, deployedCount };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dryRun = process.argv.includes('--dry-run');
  deploySlashCommands({ dryRun })
    .then((res) => {
      if (!res.ok) {
        console.error('Deployment failed:', res.error || res.report?.failed);
        process.exit(1);
      }
      console.log(`Deployment summary: totalLoaded=${res.report.loaded.length}, slashDeployed=${res.deployedCount}, dryRun=${Boolean(res.dryRun)}`);
      process.exit(0);
    })
    .catch((err) => {
      console.error('Deployment error:', err);
      process.exit(1);
    });
}
