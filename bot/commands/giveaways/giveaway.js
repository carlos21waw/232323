import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { giveawayService } from '../../services/giveaways/giveawayService.js';
import { communityRepo } from '../../database/repositories/communityRepo.js';
import { buildGiveawayPayload } from '../../embeds/panels/communityPanels.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { parseDurationMs } from '../../utils/formatters.js';

export default {
  name: 'giveaway',
  description: 'Start, end, or reroll community giveaways.',
  category: COMMAND_CATEGORIES.GIVEAWAYS,
  usage: '/giveaway <start|end|reroll>',
  minLevel: PERMISSION_LEVELS.STAFF,
  cooldown: 5,
  slash: new SlashCommandBuilder()
    .setName('giveaway')
    .setDescription('Manage West Virginia Roleplay giveaways.')
    .addSubcommand((s) =>
      s.setName('start')
        .setDescription('Start a new giveaway.')
        .addStringOption((o) => o.setName('duration').setDescription('Duration (e.g. 10m, 2h, 1d)').setRequired(true))
        .addIntegerOption((o) => o.setName('winners').setDescription('Number of winners').setRequired(true).setMinValue(1).setMaxValue(20))
        .addStringOption((o) => o.setName('prize').setDescription('Giveaway prize').setRequired(true))
    )
    .addSubcommand((s) =>
      s.setName('end')
        .setDescription('End an active giveaway immediately.')
        .addStringOption((o) => o.setName('code').setDescription('Giveaway code (e.g. GW-A1B2C3)').setRequired(true))
    )
    .addSubcommand((s) =>
      s.setName('reroll')
        .setDescription('Reroll winners for a giveaway.')
        .addStringOption((o) => o.setName('code').setDescription('Giveaway code (e.g. GW-A1B2C3)').setRequired(true))
    ),
  async execute(ctx) {
    const sub = ctx.subcommand;

    if (sub === 'start') {
      const durStr = ctx.isSlash ? ctx.getString('duration') : ctx.args[1];
      const winners = ctx.isSlash ? ctx.getInteger('winners') : Number.parseInt(ctx.args[2], 10);
      const prize = ctx.isSlash ? ctx.getString('prize') : ctx.getRestText(3);
      const durationMs = parseDurationMs(durStr);

      if (!durationMs || !Number.isFinite(winners) || winners < 1 || !prize) {
        return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Giveaway Arguments', message: 'Usage: `/giveaway start <duration> <winners> <prize>`', ephemeral: true }));
      }

      const gw = giveawayService.create({
        guildId: ctx.guild.id,
        channelId: ctx.channel.id,
        hostId: ctx.user.id,
        prize,
        winnerCount: winners,
        durationMs,
      });

      const sent = await ctx.channel.send(buildGiveawayPayload(gw, 0));
      communityRepo.attachGiveawayMessage(gw.id, sent.id);
      if (ctx.isSlash) {
        return ctx.reply(statusPayload({ type: 'success', title: 'Giveaway Started', message: `Giveaway \`${gw.giveaway_code}\` created for **${prize}**.`, ephemeral: true }));
      }
      return;
    }

    if (sub === 'end' || sub === 'reroll') {
      const code = (ctx.isSlash ? ctx.getString('code') : ctx.args[1])?.toUpperCase();
      if (!code) return ctx.reply(statusPayload({ type: 'error', title: 'Missing Code', message: 'Provide the giveaway code (`GW-...`).', ephemeral: true }));
      const gw = communityRepo.getGiveawayByCode(code);
      if (!gw) return ctx.reply(statusPayload({ type: 'error', title: 'Not Found', message: `Giveaway \`${code}\` not found.`, ephemeral: true }));

      const res = sub === 'end' ? giveawayService.endGiveaway(gw) : giveawayService.rerollGiveaway(gw);
      const updated = communityRepo.getGiveawayById(gw.id);

      if (gw.channel_id && gw.message_id) {
        const ch = await ctx.client.channels.fetch(gw.channel_id).catch(() => null);
        const msg = ch ? await ch.messages.fetch(gw.message_id).catch(() => null) : null;
        if (msg) await msg.edit(buildGiveawayPayload(updated, res.entryCount)).catch(() => null);
      }

      const mentions = res.winners.length ? res.winners.map((id) => `<@${id}>`).join(', ') : 'No valid entries';
      return ctx.reply(statusPayload({
        type: 'success',
        title: sub === 'end' ? 'Giveaway Ended' : 'Giveaway Rerolled',
        message: `**Prize:** ${gw.prize}\n**Winners:** ${mentions}`,
      }));
    }

    return ctx.reply(statusPayload({ type: 'error', title: 'Unknown Subcommand', message: 'Use `/giveaway <start|end|reroll>`.', ephemeral: true }));
  },
};
