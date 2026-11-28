import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { sessionService } from '../../services/sessions/sessionService.js';
import { erlcServerService } from '../../services/erlc/serverService.js';
import {
  buildSessionAnnouncementPayload,
  buildSessionHistoryPayload,
  buildSessionStatsPayload,
  buildSessionAttendancePayload,
} from '../../embeds/panels/sessionPanels.js';
import { getChannelsConfig } from '../../config/channels.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';

export default {
  name: 'session',
  description: 'Broadcast ER:LC session updates and view session history, stats, and staff attendance.',
  category: COMMAND_CATEGORIES.SESSIONS,
  usage: '/session <vote|startup|shutdown|low|full|history|stats|attendance>',
  minLevel: PERMISSION_LEVELS.STAFF,
  cooldown: 5,
  slash: new SlashCommandBuilder()
    .setName('session')
    .setDescription('Manage West Virginia Roleplay ER:LC sessions.')
    .addSubcommand((s) => s.setName('vote').setDescription('Start a session vote poll.').addIntegerOption((o) => o.setName('votes').setDescription('Votes required (default 5)').setRequired(false)).addStringOption((o) => o.setName('notes').setDescription('Optional host notes').setRequired(false)))
    .addSubcommand((s) => s.setName('startup').setDescription('Announce session startup.').addStringOption((o) => o.setName('joinkey').setDescription('ER:LC join key/code').setRequired(false)).addStringOption((o) => o.setName('notes').setDescription('Optional notes').setRequired(false)))
    .addSubcommand((s) => s.setName('shutdown').setDescription('Announce session shutdown and close active session tracking.').addStringOption((o) => o.setName('notes').setDescription('Optional notes').setRequired(false)))
    .addSubcommand((s) => s.setName('low').setDescription('Announce low player count / boost call.').addStringOption((o) => o.setName('notes').setDescription('Optional notes').setRequired(false)))
    .addSubcommand((s) => s.setName('full').setDescription('Announce that the ER:LC server is full.').addStringOption((o) => o.setName('notes').setDescription('Optional notes').setRequired(false)))
    .addSubcommand((s) => s.setName('history').setDescription('View recent ER:LC session logs and peak player counts.'))
    .addSubcommand((s) => s.setName('stats').setDescription('View ER:LC session analytics and top session hosts.').addIntegerOption((o) => o.setName('days').setDescription('Window in days (7-180)').setMinValue(7).setMaxValue(180).setRequired(false)))
    .addSubcommand((s) => s.setName('attendance').setDescription('View staff attendance recorded during an active or recent session.').addIntegerOption((o) => o.setName('session_id').setDescription('Optional session numeric ID (defaults to latest active)').setRequired(false))),
  async execute(ctx) {
    const sub = ctx.subcommand;

    if (sub === 'history') {
      const rows = sessionService.listHistory(ctx.guild.id, 15);
      return ctx.reply(buildSessionHistoryPayload(rows));
    }

    if (sub === 'stats') {
      const daysRaw = ctx.isSlash ? ctx.getInteger('days') : Number.parseInt(ctx.args[1], 10);
      const days = Number.isFinite(daysRaw) && daysRaw >= 7 && daysRaw <= 180 ? daysRaw : 30;
      const stats = sessionService.getStats(ctx.guild.id, days);
      return ctx.reply(buildSessionStatsPayload(stats));
    }

    if (sub === 'attendance') {
      const idArg = ctx.isSlash ? ctx.getInteger('session_id') : Number.parseInt(ctx.args[1], 10);
      const session = Number.isFinite(idArg)
        ? sessionService.getSession(idArg)
        : (sessionService.getActiveSession(ctx.guild.id) || sessionService.listHistory(ctx.guild.id, 1)[0]);
      if (!session) {
        return ctx.reply(statusPayload({ type: 'info', title: 'No Sessions', message: 'No active or recorded sessions found.', ephemeral: true }));
      }
      const rows = sessionService.listAttendance(session.id);
      return ctx.reply(buildSessionAttendancePayload(session, rows));
    }

    const valid = new Set(['vote', 'startup', 'shutdown', 'low', 'full']);
    if (!valid.has(sub)) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Subcommand', message: 'Use `/session <vote|startup|shutdown|low|full|history|stats|attendance>`.', ephemeral: true }));
    }
    const votesRequired = (ctx.isSlash ? ctx.getInteger('votes') : null) || 5;
    const joinInfoArg = ctx.isSlash ? ctx.getString('joinkey') : null;
    const notes = ctx.isSlash ? ctx.getString('notes') : ctx.getRestText(1);

    const srvRes = await erlcServerService.getServerInfo().catch(() => ({ ok: false }));
    const srv = srvRes.ok ? srvRes.server : null;

    const session = sessionService.createSession({
      guildId: ctx.guild.id,
      hostId: ctx.user.id,
      status: sub,
      notes,
      votesRequired,
      serverName: srv?.name || null,
      joinKey: joinInfoArg || srv?.joinKey || null,
      peakPlayers: srv?.currentPlayers || 0,
      peakQueue: srv?.queueCount || 0,
    });

    const targetChannelId = getChannelsConfig().sessionAnnouncements || ctx.channel.id;
    const targetChannel = await ctx.client.channels.fetch(targetChannelId).catch(() => ctx.channel);
    const payload = buildSessionAnnouncementPayload({
      session,
      status: sub,
      hostId: ctx.user.id,
      voteCount: 0,
      joinInfo: joinInfoArg || srv?.joinKey || null,
      notes,
      serverName: srv?.name || null,
      serverOwner: srv?.ownerId ? String(srv.ownerId) : null,
      fullSince: Date.now(),
    });
    const sent = await targetChannel.send(payload);
    return ctx.reply(statusPayload({
      type: 'success',
      title: 'Session Announcement Sent',
      message: `Posted **${sub.toUpperCase()}** session update in <#${sent.channelId}> (Session #${session.id}).`,
      ephemeral: true,
    }));
  },
};
