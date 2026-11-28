import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { staffRepo } from '../../database/repositories/staffRepo.js';
import { buildStaffOfTheWeekPayload } from '../../embeds/panels/staffPanels.js';

export default {
  name: 'staffoftheweek',
  description: 'View the WVRP Staff of the Week shift activity leaderboard.',
  category: COMMAND_CATEGORIES.STAFF,
  aliases: ['sotw'],
  usage: '-staffoftheweek',
  minLevel: PERMISSION_LEVELS.STAFF,
  cooldown: 5,
  slash: new SlashCommandBuilder()
    .setName('staffoftheweek')
    .setDescription('View the WVRP Staff of the Week shift activity leaderboard.'),
  async execute(ctx) {
    const sevenDaysAgo = Date.now() - 7 * 86400000;
    const rows = staffRepo.getShiftLeaderboard(ctx.guild.id, sevenDaysAgo, 10);
    return ctx.reply(buildStaffOfTheWeekPayload(rows));
  },
};
