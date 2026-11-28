import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { communityRepo } from '../../database/repositories/communityRepo.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { formatDuration } from '../../utils/formatters.js';

export default {
  name: 'playtime',
  description: 'View tracked voice, shift, and ER:LC playtime and leaderboards.',
  category: COMMAND_CATEGORIES.ACCOUNT,
  usage: '/playtime <me|user|leaderboard>',
  minLevel: PERMISSION_LEVELS.MEMBER,
  cooldown: 3,
  slash: new SlashCommandBuilder()
    .setName('playtime')
    .setDescription('View WVRP tracked playtime.')
    .addSubcommand((s) => s.setName('me').setDescription('View your own tracked playtime.'))
    .addSubcommand((s) => s.setName('user').setDescription('View another member’s tracked playtime.').addUserOption((o) => o.setName('target').setDescription('Member').setRequired(true)))
    .addSubcommand((s) => s.setName('leaderboard').setDescription('View top tracked community playtime.')),
  async execute(ctx) {
    const sub = ctx.subcommand || 'me';

    if (sub === 'leaderboard') {
      const rows = communityRepo.getPlaytimeLeaderboard(ctx.guild.id, 10);
      const body = rows.length
        ? rows.map((r, i) => `**#${i + 1}** <@${r.user_id}> — **${formatDuration(r.total_seconds * 1000)}**`).join('\n')
        : 'No playtime recorded yet.';
      return ctx.reply(statusPayload({ type: 'info', title: 'WVRP Playtime Leaderboard', message: body }));
    }

    const target = sub === 'user' ? ((await ctx.getUser(1, 'target')) || ctx.user) : ctx.user;
    const rec = communityRepo.getPlaytime(ctx.guild.id, target.id);
    const lines = [
      `**Member:** <@${target.id}>`,
      `**Total Tracked Time:** ${formatDuration(rec.total_seconds * 1000)}`,
      `**Voice Channels:** ${formatDuration(rec.voice_seconds * 1000)}`,
      `**Staff Shifts:** ${formatDuration(rec.shift_seconds * 1000)}`,
      `**ER:LC Verified:** ${formatDuration(rec.erlc_seconds * 1000)}`,
    ];
    return ctx.reply(statusPayload({ type: 'info', title: `Playtime — ${target.tag}`, message: lines.join('\n') }));
  },
};
