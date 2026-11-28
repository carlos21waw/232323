import { SlashCommandBuilder, MessageFlags } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';

export default {
  name: 'jsonv2',
  description: 'Send a custom Discord Components V2 JSON payload in the current channel.',
  category: COMMAND_CATEGORIES.UTILITY,
  usage: '/jsonv2 <json>',
  minLevel: PERMISSION_LEVELS.MANAGEMENT,
  cooldown: 5,
  slash: new SlashCommandBuilder()
    .setName('jsonv2')
    .setDescription('Send a validated Discord Components V2 JSON payload.')
    .addStringOption((o) => o.setName('json').setDescription('Components V2 JSON array or object').setRequired(true)),
  async execute(ctx) {
    const raw = ctx.isSlash ? ctx.getString('json') : ctx.getRestText(0);
    if (!raw) return ctx.reply(statusPayload({ type: 'error', title: 'Missing JSON', message: 'Provide a valid Components V2 JSON payload.', ephemeral: true }));

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Invalid JSON', message: `Parse error: ${err.message}`, ephemeral: true }));
    }

    const components = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.components) ? parsed.components : [parsed]);
    try {
      await ctx.channel.send({ components, flags: MessageFlags.IsComponentsV2 });
      return ctx.reply(statusPayload({ type: 'success', title: 'Components V2 Sent', message: 'Posted custom Components V2 payload.', ephemeral: true }));
    } catch (err) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Discord API Rejected Payload', message: err.message, ephemeral: true }));
    }
  },
};
