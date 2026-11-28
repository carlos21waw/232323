import { MessageFlags } from 'discord.js';
import { getConfig } from '../config/index.js';
import { checkAccess } from '../middleware/permissions.js';
import { checkCooldown } from '../middleware/cooldowns.js';
import { statusPayload } from '../embeds/builders/v2Builder.js';
import { handleCommandError } from './errorHandler.js';
import { securityService } from '../services/security/securityService.js';
import { systemHealthService } from '../services/monitoring/systemHealthService.js';

function tokenizeArgs(raw) {
  const tokens = [];
  const regex = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let match;
  while ((match = regex.exec(raw)) !== null) {
    tokens.push(match[1] ?? match[2] ?? match[3]);
  }
  return tokens;
}

export async function handlePrefixMessage(client, message) {
  if (!message.guild || message.author.bot) return false;
  const prefix = getConfig().discord.prefix;
  if (!message.content.startsWith(prefix)) return false;

  const body = message.content.slice(prefix.length).trim();
  if (!body) return false;

  const args = tokenizeArgs(body);
  const rawName = (args.shift() || '').toLowerCase();
  const cmdName = client.aliases.get(rawName) || rawName;
  const command = client.commands.get(cmdName);
  if (!command || command.prefix === false) return false;

  const rl = await securityService.checkRateLimitAndRecord({
    client,
    guildId: message.guild.id,
    userId: message.author.id,
    scope: 'prefix_command',
    maxHits: 8,
    windowMs: 10000,
  });
  if (rl.limited) {
    await message.reply(statusPayload({
      type: 'warning',
      title: 'Rate Limit Active',
      message: 'You are sending commands too quickly. Please wait a few seconds.',
    })).catch(() => null);
    return true;
  }

  const access = checkAccess(message.member, message.guild.id, message.author.id, command.minLevel ?? 0);
  if (!access.allowed) {
    await securityService.recordIncident({
      client,
      guildId: message.guild.id,
      category: 'unauthorized_command',
      severity: 'low',
      userId: message.author.id,
      summary: `Blocked unauthorized prefix attempt on ${prefix}${command.name} (required level ${command.minLevel ?? 0}).`,
      details: { command: command.name, reason: access.reason },
    }).catch(() => null);
    await message.reply(statusPayload({ type: 'error', title: 'Access Denied', message: access.reason })).catch(() => null);
    return true;
  }

  const cd = checkCooldown(client.cooldowns, command.name, message.author.id, command.cooldown ?? 3);
  if (cd.onCooldown) {
    await message.reply(statusPayload({
      type: 'warning',
      title: 'Cooldown Active',
      message: `Please wait **${cd.remainingSec}s** before using \`${prefix}${command.name}\` again.`,
    })).catch(() => null);
    return true;
  }

  const ctx = {
    isSlash: false,
    isPrefix: true,
    client,
    guild: message.guild,
    channel: message.channel,
    member: message.member,
    user: message.author,
    message,
    args,
    subcommand: args[0]?.toLowerCase() || null,
    reply: (payload) => {
      const clean = { ...payload };
      if (clean.flags) {
        clean.flags = clean.flags & ~MessageFlags.Ephemeral;
      }
      return message.reply(clean);
    },
    defer: async () => {},
    getString: (idxOrName) => (typeof idxOrName === 'number' ? args[idxOrName] ?? null : null),
    getInteger: (idx) => {
      const v = Number.parseInt(args[idx], 10);
      return Number.isFinite(v) ? v : null;
    },
    getBoolean: (idx) => {
      const raw = String(args[idx] ?? '').toLowerCase();
      if (['true', 'yes', 'on', '1', 'enable'].includes(raw)) return true;
      if (['false', 'no', 'off', '0', 'disable'].includes(raw)) return false;
      return null;
    },
    getChannel: (idx = 0) => {
      const mention = message.mentions.channels.first();
      if (mention && idx <= 1) return mention;
      const raw = args[idx];
      if (!raw) return null;
      const m = raw.match(/^(?:<#)?(\d{15,22})>?$/);
      return m ? message.guild.channels.cache.get(m[1]) || null : null;
    },
    getUser: async (idx = 0) => {
      const mention = message.mentions.users.first();
      if (mention && idx <= 1) return mention;
      const raw = args[idx];
      if (!raw) return null;
      const idMatch = raw.match(/^(?:<@!?)?(\d{15,22})>?$/);
      if (!idMatch) return null;
      return client.users.fetch(idMatch[1]).catch(() => null);
    },
    getRestText: (startIdx = 0) => args.slice(startIdx).join(' ').trim() || null,
  };

  const startedAt = Date.now();
  try {
    await command.execute(ctx);
    await systemHealthService.recordCommandExecution({
      client,
      guildId: message.guild.id,
      commandName: command.name,
      source: 'prefix',
      userId: message.author.id,
      success: true,
      latencyMs: Date.now() - startedAt,
    });
  } catch (err) {
    await systemHealthService.recordCommandExecution({
      client,
      guildId: message.guild.id,
      commandName: command.name,
      source: 'prefix',
      userId: message.author.id,
      success: false,
      latencyMs: Date.now() - startedAt,
      errorMessage: err?.message || 'Execution failed',
    });
    await handleCommandError(message, err, `Prefix:${command.name}`);
  }
  return true;
}
