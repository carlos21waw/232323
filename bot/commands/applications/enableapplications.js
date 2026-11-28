import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { applicationRepo } from '../../database/repositories/applicationRepo.js';
import { auditService } from '../../services/logging/auditService.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';

export default {
  name: 'enableapplications',
  description: 'Open WVRP staff applications.',
  category: COMMAND_CATEGORIES.APPLICATIONS,
  usage: '-enableapplications',
  minLevel: PERMISSION_LEVELS.MANAGEMENT,
  cooldown: 3,
  slash: new SlashCommandBuilder()
    .setName('enableapplications')
    .setDescription('Open WVRP staff applications.'),
  async execute(ctx) {
    applicationRepo.setEnabled(ctx.guild.id, true);
    await auditService.log(ctx.client, { guildId: ctx.guild.id, actorId: ctx.user.id, action: 'applications_enabled' });
    return ctx.reply(statusPayload({ type: 'success', title: 'Applications Enabled', message: 'Staff applications are now **OPEN**.' }));
  },
};
