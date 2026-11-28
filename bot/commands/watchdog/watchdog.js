import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { watchdogService } from '../../services/watchdog/watchdogService.js';
import { watchdogRepo } from '../../database/repositories/watchdogRepo.js';
import { communityRepo } from '../../database/repositories/communityRepo.js';
import { buildWatchdogAlertPayload } from '../../embeds/panels/watchdogPanels.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { getChannelsConfig } from '../../config/channels.js';
import { hasPermissionLevel } from '../../utils/permissions.js';

export default {
  name: 'watchdog',
  description: 'Groq AI Watchdog monitoring for ER:LC activity (status, scan, history, config).',
  category: COMMAND_CATEGORIES.WATCHDOG,
  usage: '/watchdog <status|scan|history|config>',
  minLevel: PERMISSION_LEVELS.STAFF,
  cooldown: 5,
  slash: new SlashCommandBuilder()
    .setName('watchdog')
    .setDescription('Manage and inspect the WVRP Groq Watchdog AI monitor.')
    .addSubcommand((s) => s.setName('status').setDescription('Check Watchdog AI status.'))
    .addSubcommand((s) => s.setName('scan').setDescription('Run an immediate Watchdog analysis on verified ER:LC logs.'))
    .addSubcommand((s) => s.setName('history').setDescription('View recent Watchdog incidents.'))
    .addSubcommand((s) => s.setName('config').setDescription('Toggle Watchdog monitoring (Management+).').addBooleanOption((o) => o.setName('enabled').setDescription('Enable or disable Watchdog').setRequired(true))),
  async execute(ctx) {
    const sub = ctx.subcommand || 'status';

    if (sub === 'status') {
      const cfg = communityRepo.getAiConfig(ctx.guild.id);
      return ctx.reply(statusPayload({
        type: 'info',
        title: 'WVRP Watchdog AI Status',
        message: [
          `**Watchdog Enabled:** ${cfg.watchdog_enabled ? 'Yes' : 'No'}`,
          `**Auto-Punishments:** ${cfg.watchdog_auto_actions ? 'Enabled' : 'Disabled (Human Review Required)'}`,
          `**Alert Channel:** ${getChannelsConfig().watchdogAlerts ? `<#${getChannelsConfig().watchdogAlerts}>` : '*Not configured*'}`,
        ].join('\n'),
      }));
    }

    if (sub === 'scan') {
      await ctx.defer();
      const res = await watchdogService.runAnalysis({ guildId: ctx.guild.id });
      if (!res.ok) {
        return ctx.reply(statusPayload({ type: 'error', title: 'Watchdog Unavailable', message: res.error }));
      }
      if (res.created.length === 0) {
        return ctx.reply(statusPayload({ type: 'success', title: 'Watchdog Scan Clean', message: res.message }));
      }

      const alertChId = getChannelsConfig().watchdogAlerts;
      if (alertChId) {
        const ch = await ctx.client.channels.fetch(alertChId).catch(() => null);
        if (ch?.isTextBased()) {
          for (const inc of res.created) {
            const msg = await ch.send(buildWatchdogAlertPayload(inc)).catch(() => null);
            if (msg) watchdogRepo.attachMessage(inc.id, ch.id, msg.id);
          }
        }
      }
      return ctx.reply(buildWatchdogAlertPayload(res.created[0]));
    }

    if (sub === 'history') {
      const list = watchdogRepo.listRecent(ctx.guild.id, 10);
      const body = list.length
        ? list.map((i) => `• \`${i.incident_code}\` **${i.player_username}** — ${i.category} (\`${i.status.toUpperCase()}\`)`).join('\n')
        : 'No Watchdog incidents recorded yet.';
      return ctx.reply(statusPayload({ type: 'info', title: 'Watchdog Incident History', message: body }));
    }

    if (sub === 'config') {
      if (!hasPermissionLevel(ctx.member, PERMISSION_LEVELS.MANAGEMENT)) {
        return ctx.reply(statusPayload({ type: 'error', title: 'Management Required', message: 'Only Management+ can alter Watchdog configuration.', ephemeral: true }));
      }
      const enabled = ctx.isSlash ? ctx.interaction.options.getBoolean('enabled') : (ctx.args[1] === 'true' || ctx.args[1] === 'on');
      communityRepo.updateAiConfig(ctx.guild.id, { watchdog_enabled: enabled });
      return ctx.reply(statusPayload({
        type: 'success',
        title: 'Watchdog Configuration Updated',
        message: `Watchdog monitoring is now **${enabled ? 'ENABLED' : 'DISABLED'}**.`,
      }));
    }

    return ctx.reply(statusPayload({ type: 'error', title: 'Unknown Subcommand', message: 'Use `/watchdog <status|scan|history|config>`.', ephemeral: true }));
  },
};
