import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { bloxlinkService } from '../../services/bloxlink/bloxlinkService.js';
import { robloxService } from '../../services/roblox/robloxService.js';
import { createWvrpContainer, buildV2Payload, statusPayload } from '../../embeds/builders/v2Builder.js';
import { getBrandingConfig } from '../../config/branding.js';

export default {
  name: 'getinfo',
  description: 'Look up Roblox profile information and WVRP group rank via Discord user or Roblox username.',
  category: COMMAND_CATEGORIES.ACCOUNT,
  usage: '/getinfo [user|roblox_username]',
  minLevel: PERMISSION_LEVELS.MEMBER,
  cooldown: 5,
  slash: new SlashCommandBuilder()
    .setName('getinfo')
    .setDescription('Look up linked Roblox profile and group rank information.')
    .addUserOption((o) => o.setName('user').setDescription('Discord member to look up').setRequired(false))
    .addStringOption((o) => o.setName('roblox_username').setDescription('Or search directly by Roblox username').setRequired(false)),
  async execute(ctx) {
    await ctx.defer();
    const rbxName = ctx.isSlash ? ctx.getString('roblox_username') : (!ctx.args[0]?.startsWith('<@') && ctx.args[0] && !/^\d{15,22}$/.test(ctx.args[0]) ? ctx.args[0] : null);
    let res;
    let headerUser = null;

    if (rbxName) {
      res = await robloxService.getUserByUsername(rbxName);
    } else {
      headerUser = (await ctx.getUser(0, 'user')) || ctx.user;
      res = await bloxlinkService.resolveDiscordToRoblox(ctx.guild.id, headerUser.id);
    }

    if (!res.ok) {
      return ctx.reply(statusPayload({ type: 'warning', title: 'Roblox Account Not Found', message: res.error }));
    }

    const u = res.user;
    const lines = [
      headerUser ? `**Discord User:** <@${headerUser.id}>` : null,
      `**Roblox Username:** ${u.username}`,
      `**Display Name:** ${u.displayName || u.username}`,
      `**Roblox ID:** \`${u.id}\``,
      `**Account Created:** ${u.created ? u.created.slice(0, 10) : 'Unknown'}`,
      `**Group Rank:** ${u.groupRank ? `${u.groupRank.roleName} (Rank ${u.groupRank.rank})` : '*Not in configured WVRP group / Group ID not set*'}`,
      u.isBanned ? '**Warning:** Roblox account is currently banned.' : null,
    ].filter(Boolean);

    const container = createWvrpContainer({
      title: `Roblox Profile — ${u.username}`,
      body: lines.join('\n'),
      thumbnailUrl: u.avatarUrl,
      color: getBrandingConfig().colors.primary,
    });
    return ctx.reply(buildV2Payload({ containers: [container] }));
  },
};
