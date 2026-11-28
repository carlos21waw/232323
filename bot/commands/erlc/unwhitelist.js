import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { erlcRepo } from '../../database/repositories/erlcRepo.js';
import { auditService } from '../../services/logging/auditService.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';

export default {
  name: 'unwhitelist',
  description: 'Remove an entry from the ER:LC livery whitelist.',
  category: COMMAND_CATEGORIES.ERLC,
  usage: '-unwhitelist <identifier>',
  minLevel: PERMISSION_LEVELS.STAFF,
  cooldown: 3,
  slash: new SlashCommandBuilder()
    .setName('unwhitelist')
    .setDescription('Remove an entry from the WVRP ER:LC livery whitelist.')
    .addStringOption((o) => o.setName('identifier').setDescription('Identifier to remove').setRequired(true)),
  async execute(ctx) {
    const identifier = ctx.isSlash ? ctx.getString('identifier') : ctx.args[0];
    if (!identifier) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Missing Identifier', message: 'Provide the identifier to remove.', ephemeral: true }));
    }
    const removed = erlcRepo.removeWhitelist(ctx.guild.id, 'livery', identifier);
    if (!removed) {
      return ctx.reply(statusPayload({ type: 'warning', title: 'Not Found', message: `\`${identifier}\` was not found on the livery whitelist.` }));
    }
    await auditService.log(ctx.client, {
      guildId: ctx.guild.id,
      actorId: ctx.user.id,
      action: 'livery_whitelist_remove',
      details: { identifier },
    });
    return ctx.reply(statusPayload({
      type: 'success',
      title: 'Livery Whitelist Removed',
      message: `Removed \`${identifier}\` from the livery whitelist.`,
    }));
  },
};
