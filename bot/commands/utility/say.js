import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { createWvrpContainer, buildV2Payload, statusPayload } from '../../embeds/builders/v2Builder.js';
import { getBrandingConfig } from '../../config/branding.js';

export default {
  name: 'say',
  description: 'Broadcast an official WVRP Components V2 message in the current channel.',
  category: COMMAND_CATEGORIES.UTILITY,
  usage: '/say <message> [title]',
  minLevel: PERMISSION_LEVELS.HIGH_RANK,
  cooldown: 3,
  slash: new SlashCommandBuilder()
    .setName('say')
    .setDescription('Post an official WVRP Components V2 announcement.')
    .addStringOption((o) => o.setName('message').setDescription('Message body').setRequired(true))
    .addStringOption((o) => o.setName('title').setDescription('Optional title').setRequired(false)),
  async execute(ctx) {
    const body = ctx.isSlash ? ctx.getString('message') : ctx.getRestText(0);
    const title = ctx.isSlash ? ctx.getString('title') : null;
    if (!body) return ctx.reply(statusPayload({ type: 'error', title: 'Missing Message', message: 'Provide a message to send.', ephemeral: true }));

    const branding = getBrandingConfig();
    const container = createWvrpContainer({
      title: title || `${branding.brandName} Announcement`,
      body,
      color: branding.colors.primary,
      showLogo: true,
    });
    await ctx.channel.send(buildV2Payload({ containers: [container] }));
    if (ctx.isSlash) {
      return ctx.reply(statusPayload({ type: 'success', title: 'Sent', message: 'Announcement posted.', ephemeral: true }));
    }
  },
};
