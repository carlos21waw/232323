import { checkAccess } from '../middleware/permissions.js';
import { checkCooldown } from '../middleware/cooldowns.js';
import { statusPayload } from '../embeds/builders/v2Builder.js';
import { handleButton } from './buttonHandler.js';
import { handleModal } from './modalHandler.js';
import { handleSelectMenu } from './selectMenuHandler.js';
import { handleAutocomplete } from './autocompleteHandler.js';
import { handleCommandError } from './errorHandler.js';
import { securityService } from '../services/security/securityService.js';
import { systemHealthService } from '../services/monitoring/systemHealthService.js';

export async function handleInteraction(client, interaction) {
  if (interaction.isAutocomplete()) {
    return handleAutocomplete(client, interaction);
  }
  if (interaction.isButton()) {
    return handleButton(client, interaction);
  }
  if (interaction.isModalSubmit()) {
    return handleModal(client, interaction);
  }
  if (interaction.isAnySelectMenu()) {
    return handleSelectMenu(client, interaction);
  }
  if (!interaction.isChatInputCommand()) return;

  const command = client.commands.get(interaction.commandName);
  if (!command) {
    return interaction.reply(statusPayload({
      type: 'error',
      title: 'Command Not Found',
      message: `No handler registered for \`/${interaction.commandName}\`.`,
      ephemeral: true,
    })).catch(() => null);
  }

  const rl = await securityService.checkRateLimitAndRecord({
    client,
    guildId: interaction.guildId,
    userId: interaction.user.id,
    scope: 'slash_command',
    maxHits: 8,
    windowMs: 10000,
  });
  if (rl.limited) {
    return interaction.reply(statusPayload({
      type: 'warning',
      title: 'Rate Limit Active',
      message: 'You are sending commands too quickly. Please wait a few seconds before trying again.',
      ephemeral: true,
    })).catch(() => null);
  }

  const access = checkAccess(interaction.member, interaction.guildId, interaction.user.id, command.minLevel ?? 0);
  if (!access.allowed) {
    await securityService.recordIncident({
      client,
      guildId: interaction.guildId,
      category: 'unauthorized_command',
      severity: 'low',
      userId: interaction.user.id,
      summary: `Blocked unauthorized attempt on /${command.name} (required level ${command.minLevel ?? 0}).`,
      details: { command: command.name, reason: access.reason },
    }).catch(() => null);
    return interaction.reply(statusPayload({
      type: 'error',
      title: 'Access Denied',
      message: access.reason,
      ephemeral: true,
    })).catch(() => null);
  }

  const cd = checkCooldown(client.cooldowns, command.name, interaction.user.id, command.cooldown ?? 3);
  if (cd.onCooldown) {
    return interaction.reply(statusPayload({
      type: 'warning',
      title: 'Cooldown Active',
      message: `Please wait **${cd.remainingSec}s** before using \`/${command.name}\` again.`,
      ephemeral: true,
    })).catch(() => null);
  }

  let subcommand = null;
  try {
    subcommand = interaction.options.getSubcommand(false);
  } catch {
    subcommand = null;
  }

  const ctx = {
    isSlash: true,
    isPrefix: false,
    client,
    guild: interaction.guild,
    channel: interaction.channel,
    member: interaction.member,
    user: interaction.user,
    interaction,
    args: [],
    subcommand,
    reply: (payload) => {
      if (interaction.deferred || interaction.replied) {
        return interaction.editReply(payload);
      }
      return interaction.reply(payload);
    },
    defer: (opts = false) => {
      const ephemeral = typeof opts === 'object' ? Boolean(opts?.ephemeral) : Boolean(opts);
      if (!interaction.deferred && !interaction.replied) {
        return interaction.deferReply(ephemeral ? { flags: 64 } : {});
      }
      return Promise.resolve();
    },
    getString: (nameOrIdx, slashName = null) => {
      const key = typeof nameOrIdx === 'string' ? nameOrIdx : slashName;
      return key ? interaction.options.getString(key) : null;
    },
    getInteger: (nameOrIdx, slashName = null) => {
      const key = typeof nameOrIdx === 'string' ? nameOrIdx : slashName;
      return key ? interaction.options.getInteger(key) : null;
    },
    getBoolean: (nameOrIdx, slashName = null) => {
      const key = typeof nameOrIdx === 'string' ? nameOrIdx : slashName;
      return key ? interaction.options.getBoolean(key) : null;
    },
    getChannel: (nameOrIdx, slashName = null) => {
      const key = typeof nameOrIdx === 'string' ? nameOrIdx : slashName;
      return key ? interaction.options.getChannel(key) : null;
    },
    getUser: async (nameOrIdx, slashName = null) => {
      const key = typeof nameOrIdx === 'string' ? nameOrIdx : slashName;
      return key ? interaction.options.getUser(key) : null;
    },
    getRestText: (_idx, slashName = null) => (slashName ? interaction.options.getString(slashName) : null),
  };

  const startedAt = Date.now();
  try {
    await command.execute(ctx);
    await systemHealthService.recordCommandExecution({
      client,
      guildId: interaction.guildId,
      commandName: command.name,
      source: 'slash',
      userId: interaction.user.id,
      success: true,
      latencyMs: Date.now() - startedAt,
    });
  } catch (err) {
    await systemHealthService.recordCommandExecution({
      client,
      guildId: interaction.guildId,
      commandName: command.name,
      source: 'slash',
      userId: interaction.user.id,
      success: false,
      latencyMs: Date.now() - startedAt,
      errorMessage: err?.message || 'Execution failed',
    });
    await handleCommandError(interaction, err, `Slash:${command.name}`);
  }
}
