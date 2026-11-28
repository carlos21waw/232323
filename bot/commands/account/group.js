import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { robloxService } from '../../services/roblox/robloxService.js';
import { auditService } from '../../services/logging/auditService.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';

export default {
  name: 'group',
  description: 'Manage Roblox group join requests via Roblox Open Cloud API.',
  category: COMMAND_CATEGORIES.ACCOUNT,
  usage: '/group <accept|request-lists>',
  minLevel: PERMISSION_LEVELS.HIGH_RANK,
  cooldown: 5,
  slash: new SlashCommandBuilder()
    .setName('group')
    .setDescription('Manage WVRP Roblox group join requests.')
    .addSubcommand((s) => s.setName('request-lists').setDescription('List pending Roblox group join requests.'))
    .addSubcommand((s) => s.setName('accept').setDescription('Accept a pending Roblox group join request.').addStringOption((o) => o.setName('roblox_user_id').setDescription('Roblox user ID or username').setRequired(true))),
  async execute(ctx) {
    const sub = ctx.subcommand;

    if (sub === 'request-lists') {
      await ctx.defer();
      const res = await robloxService.listGroupJoinRequests();
      if (!res.ok) return ctx.reply(statusPayload({ type: 'error', title: 'Roblox Open Cloud Unavailable', message: res.error }));
      const body = res.requests.length
        ? res.requests.map((r) => `• \`${r.user || r.path}\` — requested ${r.createTime || 'recently'}`).join('\n')
        : 'No pending Roblox group join requests.';
      return ctx.reply(statusPayload({ type: 'info', title: `Pending Group Join Requests (${res.requests.length})`, message: body }));
    }

    if (sub === 'accept') {
      await ctx.defer();
      let targetId = ctx.isSlash ? ctx.getString('roblox_user_id') : ctx.args[1];
      if (!targetId) return ctx.reply(statusPayload({ type: 'error', title: 'Missing Roblox ID', message: 'Provide a Roblox user ID or username.', ephemeral: true }));

      if (!/^\d+$/.test(targetId)) {
        const lookup = await robloxService.getUserByUsername(targetId);
        if (!lookup.ok) return ctx.reply(statusPayload({ type: 'error', title: 'User Not Found', message: lookup.error }));
        targetId = lookup.user.id;
      }

      const res = await robloxService.acceptGroupJoinRequest(targetId);
      if (!res.ok) return ctx.reply(statusPayload({ type: 'error', title: 'Group Accept Failed', message: res.error }));

      await auditService.log(ctx.client, { guildId: ctx.guild.id, actorId: ctx.user.id, action: 'roblox_group_accept', details: { robloxId: targetId } });
      return ctx.reply(statusPayload({ type: 'success', title: 'Group Request Accepted', message: `Accepted Roblox user ID \`${targetId}\` into the WVRP group.` }));
    }

    return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Subcommand', message: 'Use `/group <accept|request-lists>`.', ephemeral: true }));
  },
};
