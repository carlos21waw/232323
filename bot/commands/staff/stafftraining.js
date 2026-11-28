import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { staffRepo } from '../../database/repositories/staffRepo.js';
import { buildStaffTrainingOverviewPayload } from '../../embeds/panels/staffPanels.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';

export default {
  name: 'stafftraining',
  aliases: ['straining'],
  description: 'View hosted trainings and trainee evaluation outcomes for a staff member.',
  category: COMMAND_CATEGORIES.STAFF,
  usage: '/stafftraining [user]',
  minLevel: PERMISSION_LEVELS.STAFF,
  cooldown: 5,
  slash: new SlashCommandBuilder()
    .setName('stafftraining')
    .setDescription('View hosted trainings and evaluation outcomes for a staff member.')
    .addUserOption((o) => o.setName('user').setDescription('Target staff member (defaults to yourself)').setRequired(false)),
  async execute(ctx) {
    if (!ctx.guild) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Guild Only', message: 'This command must be run inside a server.', ephemeral: true }));
    }
    const target = (await ctx.getUser(0, 'user')) || ctx.user;
    const training = staffRepo.listTrainingByUser(ctx.guild.id, target.id);
    return ctx.reply(buildStaffTrainingOverviewPayload(target.id, training));
  },
};
