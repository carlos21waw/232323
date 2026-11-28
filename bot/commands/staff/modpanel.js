import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { buildModPanelPayload } from '../../embeds/panels/staffPanels.js';

export default {
  name: 'mod-panel',
  description: 'Open the interactive WVRP Staff Moderator Control Panel.',
  category: COMMAND_CATEGORIES.STAFF,
  aliases: ['modpanel'],
  usage: '/mod-panel',
  minLevel: PERMISSION_LEVELS.TRIAL_STAFF,
  cooldown: 5,
  slash: new SlashCommandBuilder()
    .setName('mod-panel')
    .setDescription('Open the interactive WVRP Staff Moderator Control Panel.'),
  async execute(ctx) {
    return ctx.reply(buildModPanelPayload(ctx.user.id));
  },
};
