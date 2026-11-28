import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { applicationRepo } from '../../database/repositories/applicationRepo.js';
import { buildApplicationLauncherPayload } from '../../embeds/panels/applicationPanels.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';

export default {
  name: 'applicationpanel',
  description: 'Post the West Virginia Roleplay Staff Application Panel.',
  category: COMMAND_CATEGORIES.APPLICATIONS,
  aliases: ['apppanel'],
  usage: '-applicationpanel',
  minLevel: PERMISSION_LEVELS.MANAGEMENT,
  cooldown: 5,
  slash: new SlashCommandBuilder()
    .setName('applicationpanel')
    .setDescription('Post the West Virginia Roleplay Staff Application Panel.'),
  async execute(ctx) {
    const cfg = applicationRepo.getConfig(ctx.guild.id);
    let allowedTypes = ['staff', 'media', 'cet'];
    try {
      const parsed = JSON.parse(cfg.allowed_types_json || '["staff","media","cet"]');
      if (Array.isArray(parsed) && parsed.length > 0) allowedTypes = parsed;
    } catch { /* fallback */ }
    await ctx.channel.send(buildApplicationLauncherPayload({
      enabled: Boolean(cfg.enabled),
      allowedTypes,
      config: cfg,
    }));
    if (ctx.isSlash) {
      await ctx.reply(statusPayload({ type: 'success', title: 'Application Panel Posted', message: 'Posted WVRP Staff Application Panel.', ephemeral: true }));
    }
  },
};
