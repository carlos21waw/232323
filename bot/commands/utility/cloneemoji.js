import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';

export default {
  name: 'cloneemoji',
  description: 'Clone a custom Discord emoji into the WVRP server.',
  category: COMMAND_CATEGORIES.UTILITY,
  usage: '/cloneemoji <emoji> [name]',
  minLevel: PERMISSION_LEVELS.MANAGEMENT,
  cooldown: 5,
  slash: new SlashCommandBuilder()
    .setName('cloneemoji')
    .setDescription('Clone a custom Discord emoji into this server.')
    .addStringOption((o) => o.setName('emoji').setDescription('Custom emoji (<:name:id> or <a:name:id>)').setRequired(true))
    .addStringOption((o) => o.setName('name').setDescription('Optional new emoji name').setRequired(false)),
  async execute(ctx) {
    const rawEmoji = ctx.isSlash ? ctx.getString('emoji') : ctx.args[0];
    const customName = ctx.isSlash ? ctx.getString('name') : ctx.args[1];
    const match = String(rawEmoji || '').match(/^<(a?):([a-zA-Z0-9_]{2,32}):(\d{15,22})>$/);
    if (!match) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Custom Emoji', message: 'Provide a valid Discord custom emoji (`<:name:id>` or `<a:name:id>`).', ephemeral: true }));
    }

    const animated = match[1] === 'a';
    const name = (customName || match[2]).replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 32);
    const url = `https://cdn.discordapp.com/emojis/${match[3]}.${animated ? 'gif' : 'png'}`;

    try {
      const created = await ctx.guild.emojis.create({ attachment: url, name });
      return ctx.reply(statusPayload({
        type: 'success',
        title: 'Emoji Cloned',
        message: `Added ${created.toString()} as \`:${created.name}:\` (\`${created.id}\`).`,
      }));
    } catch (err) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Emoji Clone Failed', message: err.message, ephemeral: true }));
    }
  },
};
