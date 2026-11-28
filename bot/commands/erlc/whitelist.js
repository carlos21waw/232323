import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { erlcRepo } from '../../database/repositories/erlcRepo.js';
import { auditService } from '../../services/logging/auditService.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';

export default {
  name: 'whitelist',
  description: 'Add a Roblox username, ID, or livery identifier to the ER:LC livery whitelist.',
  category: COMMAND_CATEGORIES.ERLC,
  usage: '-whitelist <identifier> [notes]',
  minLevel: PERMISSION_LEVELS.STAFF,
  cooldown: 3,
  slash: new SlashCommandBuilder()
    .setName('whitelist')
    .setDescription('Add an entry to the WVRP ER:LC livery whitelist.')
    .addStringOption((o) => o.setName('identifier').setDescription('Roblox username, ID, or livery code').setRequired(true))
    .addStringOption((o) => o.setName('notes').setDescription('Department or approval notes').setRequired(false)),
  async execute(ctx) {
    const identifier = ctx.isSlash ? ctx.getString('identifier') : ctx.args[0];
    if (!identifier) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Missing Identifier', message: 'Provide a Roblox username, ID, or livery identifier.', ephemeral: true }));
    }
    const notes = (ctx.isSlash ? ctx.getString('notes') : ctx.getRestText(1)) || null;
    erlcRepo.addWhitelist(ctx.guild.id, 'livery', identifier, notes, ctx.user.id);
    await auditService.log(ctx.client, {
      guildId: ctx.guild.id,
      actorId: ctx.user.id,
      action: 'livery_whitelist_add',
      details: { identifier, notes },
    });
    return ctx.reply(statusPayload({
      type: 'success',
      title: 'Livery Whitelisted',
      message: `Added \`${identifier}\` to the WVRP ER:LC livery whitelist.${notes ? `\n**Notes:** ${notes}` : ''}`,
    }));
  },
};
