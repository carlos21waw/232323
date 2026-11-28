import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { engagementRepo } from '../../database/repositories/engagementRepo.js';
import { buildCommunityStatsPayload } from '../../embeds/panels/communityPanels.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';

export default {
  name: 'communitystats',
  aliases: ['cstats'],
  description: 'View live WVRP community engagement stats (polls, suggestions, giveaways, milestones).',
  category: COMMAND_CATEGORIES.ACCOUNT,
  usage: '/communitystats',
  minLevel: PERMISSION_LEVELS.MEMBER,
  cooldown: 10,
  slash: new SlashCommandBuilder()
    .setName('communitystats')
    .setDescription('View WVRP community engagement statistics and milestones.'),
  async execute(ctx) {
    if (!ctx.guild) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Guild Only', message: 'This command must be run inside a server.', ephemeral: true }));
    }
    const stats = engagementRepo.getCommunityStats(ctx.guild.id);
    return ctx.reply(buildCommunityStatsPayload(stats, ctx.guild.name));
  },
};
