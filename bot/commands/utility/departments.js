import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { buildDepartmentsPanelPayload } from '../../embeds/panels/communityPanels.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';

export default {
  name: 'departments',
  description: 'Post the interactive West Virginia Roleplay Departments Hub.',
  category: COMMAND_CATEGORIES.UTILITY,
  aliases: ['deptpanel', 'depts'],
  usage: '-departments',
  minLevel: PERMISSION_LEVELS.STAFF,
  cooldown: 5,
  slash: new SlashCommandBuilder()
    .setName('departments')
    .setDescription('Post the interactive West Virginia Roleplay Departments Hub.'),
  async execute(ctx) {
    await ctx.channel.send(buildDepartmentsPanelPayload());
    if (ctx.isSlash) {
      await ctx.reply(statusPayload({
        type: 'success',
        title: 'Departments Hub Posted',
        message: 'Posted the WVRP Departments Hub in this channel.',
        ephemeral: true,
      }));
    }
  },
};
