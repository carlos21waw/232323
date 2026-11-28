import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { createWvrpContainer, buildV2Payload } from '../../embeds/builders/v2Builder.js';
import { getBrandingConfig, emojiPrefix } from '../../config/branding.js';

export default {
  name: 'mc',
  description: 'Display live West Virginia Roleplay Discord member count and server statistics.',
  category: COMMAND_CATEGORIES.UTILITY,
  aliases: ['membercount'],
  usage: '-mc',
  minLevel: PERMISSION_LEVELS.MEMBER,
  cooldown: 5,
  slash: new SlashCommandBuilder()
    .setName('mc')
    .setDescription('Display live West Virginia Roleplay member count.'),
  async execute(ctx) {
    const guild = ctx.guild;
    const total = guild.memberCount;
    const boosts = guild.premiumSubscriptionCount || 0;
    const tier = guild.premiumTier || 0;
    const branding = getBrandingConfig();

    const container = createWvrpContainer({
      title: `${emojiPrefix('logo', '📊')}${branding.brandName} — Member Statistics`,
      body: [
        `**Total Members:** \`${total.toLocaleString('en-US')}\``,
        `**Server Boosts:** \`${boosts}\` (Tier \`${tier}\`)`,
      ].join('\n'),
      color: branding.colors.primary,
      showLogo: true,
    });
    return ctx.reply(buildV2Payload({ containers: [container] }));
  },
};
