import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { erlcServerService } from '../../services/erlc/serverService.js';
import { erlcPlayerService } from '../../services/erlc/playerService.js';
import { erlcLogService } from '../../services/erlc/logService.js';
import { erlcCommandService } from '../../services/erlc/commandService.js';
import { erlcHealthService } from '../../services/erlc/healthService.js';
import { erlcRepo } from '../../database/repositories/erlcRepo.js';
import { robloxService } from '../../services/roblox/robloxService.js';
import { buildErlcServerInfoPayload, buildErlcPlayersPayload, buildErlcHealthPayload } from '../../embeds/panels/erlcPanels.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { hasPermissionLevel } from '../../utils/permissions.js';

export default {
  name: 'erlc',
  description: 'Official ER:LC API v2 integration (info, players, staff, logs, run, announce, health, link).',
  category: COMMAND_CATEGORIES.ERLC,
  usage: '/erlc <info|server|status|players|player|staff|logs|run|announce|health|link>',
  minLevel: PERMISSION_LEVELS.TRIAL_STAFF,
  cooldown: 3,
  slash: new SlashCommandBuilder()
    .setName('erlc')
    .setDescription('Interact with the West Virginia Roleplay ER:LC server via API v2.')
    .addSubcommand((s) => s.setName('info').setDescription('View live ER:LC server information.'))
    .addSubcommand((s) => s.setName('server').setDescription('Alias for live ER:LC server information.'))
    .addSubcommand((s) => s.setName('status').setDescription('View live ER:LC server status.'))
    .addSubcommand((s) => s.setName('players').setDescription('View online ER:LC players.').addStringOption((o) => o.setName('team').setDescription('Optional team filter').setRequired(false)))
    .addSubcommand((s) => s.setName('player').setDescription('Search for a specific online ER:LC player.').addStringOption((o) => o.setName('username').setDescription('Roblox username').setRequired(true)))
    .addSubcommand((s) => s.setName('staff').setDescription('View online in-game ER:LC staff members.'))
    .addSubcommand((s) => s.setName('logs').setDescription('Fetch latest ER:LC server logs.').addStringOption((o) => o.setName('type').setDescription('Log category').setRequired(false).addChoices(
      { name: 'Kills', value: 'kills' },
      { name: 'Joins/Leaves', value: 'joins' },
      { name: 'Commands', value: 'commands' },
      { name: 'Vehicles', value: 'vehicles' },
      { name: 'Emergency Calls', value: 'calls' },
    )))
    .addSubcommand((s) => s.setName('run').setDescription('Execute an official ER:LC server command (High Rank+).').addStringOption((o) => o.setName('command').setDescription('Command to execute (e.g. :m Hello)').setRequired(true)))
    .addSubcommand((s) => s.setName('announce').setDescription('Send an announcement to the ER:LC server.').addStringOption((o) => o.setName('message').setDescription('Announcement message').setRequired(true)))
    .addSubcommand((s) => s.setName('health').setDescription('View ER:LC API v2 health & telemetry.'))
    .addSubcommand((s) => s.setName('link').setDescription('Link a Discord staff member to their verified Roblox account for shift tracking.').addUserOption((o) => o.setName('user').setDescription('Discord member').setRequired(true)).addStringOption((o) => o.setName('roblox_username').setDescription('Roblox username').setRequired(true))),
  async execute(ctx) {
    const sub = ctx.subcommand || 'info';

    if (sub === 'info' || sub === 'server' || sub === 'status') {
      await ctx.defer();
      const res = await erlcServerService.getServerInfo();
      if (!res.ok) {
        return ctx.reply(statusPayload({ type: 'error', title: 'ER:LC API Unavailable', message: res.error }));
      }
      return ctx.reply(buildErlcServerInfoPayload(res));
    }

    if (sub === 'players') {
      await ctx.defer();
      const teamFilter = ctx.isSlash ? ctx.getString('team') : ctx.args[1];
      const res = await erlcPlayerService.getPlayers();
      if (!res.ok) {
        return ctx.reply(statusPayload({ type: 'error', title: 'ER:LC Players Unavailable', message: res.error }));
      }
      return ctx.reply(buildErlcPlayersPayload({ players: res.players, page: 1, filterTeam: teamFilter, cached: res.cached }));
    }

    if (sub === 'player') {
      await ctx.defer();
      const query = (ctx.isSlash ? ctx.getString('username') : ctx.args[1])?.toLowerCase();
      if (!query) return ctx.reply(statusPayload({ type: 'error', title: 'Missing Username', message: 'Provide a Roblox username to search.' }));
      const res = await erlcPlayerService.getPlayers();
      if (!res.ok) return ctx.reply(statusPayload({ type: 'error', title: 'ER:LC Unavailable', message: res.error }));
      const matches = res.players.filter((p) => p.username.toLowerCase().includes(query));
      const msg = matches.length
        ? matches.map((p) => `• **${p.username}** (\`${p.robloxId || 'N/A'}\`) — Team: **${p.team}** • Perm: *${p.permission}*${p.callsign ? ` • Callsign: \`${p.callsign}\`` : ''}`).join('\n')
        : `No online ER:LC player matched \`${query}\`.`;
      return ctx.reply(statusPayload({ type: 'info', title: 'ER:LC Player Search', message: msg }));
    }

    if (sub === 'staff') {
      await ctx.defer();
      const res = await erlcPlayerService.getOnlineStaff();
      if (!res.ok) return ctx.reply(statusPayload({ type: 'error', title: 'ER:LC Staff Unavailable', message: res.error }));
      const msg = res.staff.length
        ? res.staff.map((p) => `• **${p.username}** — **${p.permission}** (${p.team})${p.callsign ? ` • \`${p.callsign}\`` : ''}`).join('\n')
        : 'No in-game ER:LC staff members are currently online.';
      return ctx.reply(statusPayload({ type: 'info', title: `Online ER:LC Staff (${res.staff.length})`, message: msg }));
    }

    if (sub === 'logs') {
      await ctx.defer();
      const type = (ctx.isSlash ? ctx.getString('type') : ctx.args[1]) || 'kills';
      const logs = await erlcLogService.fetchAndStoreAll();
      const bucket = logs[type];
      if (!bucket) {
        return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Log Type', message: 'Choose: kills, joins, commands, vehicles, or calls.' }));
      }
      if (!bucket.ok) {
        return ctx.reply(statusPayload({ type: 'error', title: `ER:LC ${type} Unavailable`, message: bucket.error }));
      }
      const lines = bucket.items.slice(0, 12).map((item) => `• ${JSON.stringify(item).slice(0, 160)}`).join('\n') || 'No entries returned by API.';
      return ctx.reply(statusPayload({ type: 'info', title: `ER:LC ${type.toUpperCase()} Logs (${bucket.items.length})`, message: lines }));
    }

    if (sub === 'run') {
      if (!hasPermissionLevel(ctx.member, PERMISSION_LEVELS.HIGH_RANK)) {
        return ctx.reply(statusPayload({ type: 'error', title: 'High Rank Required', message: 'Only High Rank+ staff may execute `/erlc run` commands.', ephemeral: true }));
      }
      await ctx.defer();
      const command = ctx.isSlash ? ctx.getString('command') : ctx.getRestText(1);
      const res = await erlcCommandService.executeCommand({ guildId: ctx.guild.id, executorId: ctx.user.id, command });
      return ctx.reply(statusPayload({
        type: res.ok ? 'success' : 'error',
        title: res.ok ? 'ER:LC Command Executed' : 'ER:LC Command Failed',
        message: res.ok ? `Executed \`${res.command}\` on the ER:LC server.` : res.error,
      }));
    }

    if (sub === 'announce') {
      if (!hasPermissionLevel(ctx.member, PERMISSION_LEVELS.STAFF)) {
        return ctx.reply(statusPayload({ type: 'error', title: 'Staff Required', message: 'Only Staff+ may send ER:LC announcements.', ephemeral: true }));
      }
      await ctx.defer();
      const message = ctx.isSlash ? ctx.getString('message') : ctx.getRestText(1);
      const res = await erlcCommandService.announce({ guildId: ctx.guild.id, executorId: ctx.user.id, message });
      return ctx.reply(statusPayload({
        type: res.ok ? 'success' : 'error',
        title: res.ok ? 'Announcement Sent' : 'Announcement Failed',
        message: res.ok ? `Broadcasted announcement: \`${res.command}\`` : res.error,
      }));
    }

    if (sub === 'health') {
      const summary = erlcHealthService.getSummary();
      return ctx.reply(buildErlcHealthPayload(summary));
    }

    if (sub === 'link') {
      if (!hasPermissionLevel(ctx.member, PERMISSION_LEVELS.HIGH_RANK)) {
        return ctx.reply(statusPayload({ type: 'error', title: 'High Rank Required', message: 'High Rank+ required to link ER:LC staff mappings.', ephemeral: true }));
      }
      await ctx.defer(true);
      const targetUser = await ctx.getUser(1, 'user');
      const rbxName = ctx.isSlash ? ctx.getString('roblox_username') : ctx.args[2];
      if (!targetUser || !rbxName) {
        return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Arguments', message: 'Specify Discord user and Roblox username.' }));
      }
      const rbx = await robloxService.getUserByUsername(rbxName);
      if (!rbx.ok) return ctx.reply(statusPayload({ type: 'error', title: 'Roblox Lookup Failed', message: rbx.error }));
      erlcRepo.upsertAccountMapping(targetUser.id, rbx.user.id, rbx.user.username, ctx.user.id);
      return ctx.reply(statusPayload({
        type: 'success',
        title: 'Account Mapped',
        message: `Linked <@${targetUser.id}> to Roblox **${rbx.user.username}** (\`${rbx.user.id}\`).`,
      }));
    }

    return ctx.reply(statusPayload({ type: 'error', title: 'Unknown Subcommand', message: 'Use `/erlc <info|players|staff|logs|run|announce|health|link>`.', ephemeral: true }));
  },
};
