import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { applicationRepo } from '../../database/repositories/applicationRepo.js';
import { auditService } from '../../services/logging/auditService.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';

export default {
  name: 'disableapplications',
  description: 'Close WVRP staff applications.',
  category: COMMAND_CATEGORIES.APPLICATIONS,
  usage: '-disableapplications',
  minLevel: PERMISSION_LEVELS.MANAGEMENT,
  cooldown: 3,
  slash: new SlashCommandBuilder()
    .setName('disableapplications')
    .setDescription('Close WVRP staff applications.'),
  async execute(ctx) {
    applicationRepo.setEnabled(ctx.guild.id, false);
    await auditService.log(ctx.client, { guildId: ctx.guild.id, actorId: ctx.user.id, action: 'applications_disabled' });
    return ctx.reply(statusPayload({ type: 'warning', title: 'Applications Disabled', message: 'Staff applications are now **CLOSED**.' }));
  },
};
