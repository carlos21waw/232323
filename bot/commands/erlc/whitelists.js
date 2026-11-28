import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { erlcRepo } from '../../database/repositories/erlcRepo.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';

export default {
  name: 'whitelists',
  description: 'View all entries on the WVRP ER:LC livery whitelist.',
  category: COMMAND_CATEGORIES.ERLC,
  usage: '/whitelists',
  minLevel: PERMISSION_LEVELS.TRIAL_STAFF,
  cooldown: 3,
  slash: new SlashCommandBuilder()
    .setName('whitelists')
    .setDescription('View all entries on the WVRP ER:LC livery whitelist.'),
  async execute(ctx) {
    const list = erlcRepo.listWhitelists(ctx.guild.id, 'livery');
    const body = list.length
      ? list.slice(0, 25).map((item) => `• \`${item.identifier}\` — added by <@${item.added_by}>${item.notes ? ` (${item.notes})` : ''}`).join('\n')
      : 'No livery whitelist entries recorded.';
    return ctx.reply(statusPayload({ type: 'info', title: `Livery Whitelist (${list.length})`, message: body }));
  },
};
