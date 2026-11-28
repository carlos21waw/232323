import test from 'node:test';
import assert from 'node:assert/strict';
import { createWvrpClient } from '../../bot/client.js';
import { loadCommands } from '../../bot/handlers/commandHandler.js';
import { loadEvents } from '../../bot/handlers/eventHandler.js';
import { deploySlashCommands } from '../../bot/deploy-commands.js';
import { buildCommandDirectoryPayload } from '../../bot/embeds/panels/commandDirectoryPanel.js';
import { MessageFlags } from 'discord.js';

test('Command loader discovers all WVRP commands with zero failures or duplicates', async () => {
  const client = createWvrpClient();
  const report = await loadCommands(client);

  assert.equal(report.failed.length, 0, `Failed commands: ${JSON.stringify(report.failed)}`);
  assert.equal(report.duplicates.length, 0, `Duplicate commands: ${JSON.stringify(report.duplicates)}`);
  assert.ok(report.loaded.length >= 50, `Expected at least 50 commands, got ${report.loaded.length}`);

  const requiredNames = [
    'ticketpanel', 'ticketbl', 'ticketunbl', 'testidle', 'ticket',
    'session', 'sessionpanel',
    'erlc', 'whitelist', 'unwhitelist', 'whitelists', 'comms',
    'watchdog',
    'infract', 'infraction', 'gban', 'gunban', 'botbl', 'botunbl',
    'promote', 'promotion', 'mod-panel', 'staffoftheweek', 'staff', 'shift',
    'applicationpanel', 'enableapplications', 'disableapplications', 'ai',
    'giveaway',
    'afk', 'getinfo', 'playtime', 'group',
    'balance', 'daily', 'work', 'deposit', 'withdraw', 'pay', 'rob', 'hack',
    'coinflip', 'slots', 'blackjack', 'roulette', 'dice', 'higherlower', 'crash',
    'shop', 'buy', 'sell', 'chart', 'portfolio', 'leaderboard', 'eco',
    'mc', 'commands', 'dashboard', 'regulation', 'departments', 'testwelcome', 'testboost', 'testtag',
    'purge', 'say', 'jsonv2', 'cloneemoji',
    'verifypanel', 'loa', 'marketplace',
  ];

  for (const name of requiredNames) {
    assert.ok(client.commands.has(name), `Missing required command: ${name}`);
  }
});

test('Event loader discovers all Discord events without errors', async () => {
  const client = createWvrpClient();
  const report = await loadEvents(client);
  assert.equal(report.failed.length, 0);
  assert.ok(report.loaded.length >= 6);
});

test('Deploy script dry-run validates all slash commands', async () => {
  const res = await deploySlashCommands({ dryRun: true });
  assert.equal(res.ok, true);
  assert.ok(res.validatedCount >= 50);
});

test('Dynamic command directory generates valid Components V2 payload', async () => {
  const client = createWvrpClient();
  await loadCommands(client);
  const payload = buildCommandDirectoryPayload({ client, prefix: '-', selectedCategory: 'all', page: 1 });
  assert.ok((payload.flags & MessageFlags.IsComponentsV2) === MessageFlags.IsComponentsV2);
  assert.ok(Array.isArray(payload.components) && payload.components.length >= 1);
  const json = payload.components[0].toJSON();
  assert.equal(json.type, 17); // ComponentType.Container
});
