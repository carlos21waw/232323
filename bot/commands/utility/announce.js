import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { engagementRepo } from '../../database/repositories/engagementRepo.js';
import { engagementService } from '../../services/community/engagementService.js';
import { getChannelsConfig } from '../../config/channels.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { parseDurationMs, discordTimestamp } from '../../utils/formatters.js';

export default {
  name: 'announce',
  description: 'Publish or schedule an official WVRP Components V2 announcement (with optional recurring reminders).',
  category: COMMAND_CATEGORIES.UTILITY,
  usage: '/announce <title> <message> [channel] [ping_role] [delay] [repeat_minutes]',
  minLevel: PERMISSION_LEVELS.HIGH_RANK,
  cooldown: 5,
  slash: new SlashCommandBuilder()
    .setName('announce')
    .setDescription('Publish or schedule an official WVRP announcement.')
    .addStringOption((o) => o.setName('title').setDescription('Announcement headline').setRequired(true))
    .addStringOption((o) => o.setName('message').setDescription('Announcement body text').setRequired(true))
    .addChannelOption((o) => o.setName('channel').setDescription('Target channel (defaults to announcements or current)').setRequired(false))
    .addRoleOption((o) => o.setName('ping_role').setDescription('Optional role to ping').setRequired(false))
    .addStringOption((o) => o.setName('delay').setDescription('Optional delay before posting (e.g. 30m, 2h)').setRequired(false))
    .addIntegerOption((o) => o.setName('repeat_minutes').setDescription('Optional recurring reminder interval in minutes (5-10080)').setMinValue(5).setMaxValue(10080).setRequired(false)),
  async execute(ctx) {
    if (!ctx.guild) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Guild Only', message: 'This command must be run inside a server.', ephemeral: true }));
    }
    const title = ctx.isSlash ? ctx.getString('title') : ctx.args[0];
    const message = ctx.isSlash ? ctx.getString('message') : ctx.getRestText(1);
    const channelOpt = ctx.isSlash ? ctx.getChannel('channel') : null;
    const pingRole = ctx.isSlash ? ctx.interaction.options.getRole('ping_role') : null;
    const delayStr = ctx.isSlash ? ctx.getString('delay') : null;
    const repeatMinutes = ctx.isSlash ? ctx.getInteger('repeat_minutes') : null;

    if (!title || !message) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Arguments', message: 'Provide both `title` and `message`.', ephemeral: true }));
    }

    const cfg = engagementRepo.getConfig(ctx.guild.id);
    const targetChId = channelOpt?.id || cfg.announcements_channel_id || getChannelsConfig().announcements || ctx.channel.id;

    if (repeatMinutes) {
      const rem = engagementRepo.createReminder({
        guildId: ctx.guild.id,
        channelId: targetChId,
        authorId: ctx.user.id,
        message: `**${title}**\n${message}`,
        intervalMinutes: repeatMinutes,
      });
      return ctx.reply(statusPayload({
        type: 'success',
        title: 'Recurring Reminder Scheduled',
        message: `Reminder \`#${rem.id}\` will post in <#${targetChId}> every \`${repeatMinutes}m\` (first run ${discordTimestamp(rem.next_run_at, 'R')}).`,
        ephemeral: true,
      }));
    }

    if (delayStr) {
      const ms = parseDurationMs(delayStr);
      if (!ms) {
        return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Delay', message: 'Provide a valid delay duration such as `30m` or `2h`.', ephemeral: true }));
      }
      const scheduledFor = Date.now() + ms;
      const item = engagementRepo.scheduleAnnouncement({
        guildId: ctx.guild.id,
        channelId: targetChId,
        authorId: ctx.user.id,
        title,
        content: message,
        pingRoleId: pingRole?.id || null,
        scheduledFor,
      });
      return ctx.reply(statusPayload({
        type: 'success',
        title: 'Announcement Scheduled',
        message: `Scheduled announcement \`#${item.id}\` for <#${targetChId}> at ${discordTimestamp(scheduledFor, 'F')} (${discordTimestamp(scheduledFor, 'R')}).`,
        ephemeral: true,
      }));
    }

    await ctx.defer({ ephemeral: true });
    const res = await engagementService.publishAnnouncement({
      client: ctx.client,
      guildId: ctx.guild.id,
      channelId: targetChId,
      authorId: ctx.user.id,
      title,
      content: message,
      pingRoleId: pingRole?.id || null,
    });
    if (!res.ok) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Announcement Failed', message: res.error, ephemeral: true }));
    }
    return ctx.reply(statusPayload({
      type: 'success',
      title: 'Announcement Published',
      message: `Published **${title}** in <#${targetChId}>.`,
      ephemeral: true,
    }));
  },
};
