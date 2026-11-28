import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { engagementRepo } from '../../database/repositories/engagementRepo.js';
import { engagementService } from '../../services/community/engagementService.js';
import { buildPollPayload } from '../../embeds/panels/communityPanels.js';
import { getChannelsConfig } from '../../config/channels.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { parseDurationMs } from '../../utils/formatters.js';

export default {
  name: 'poll',
  description: 'Create or close a persistent interactive WVRP community poll.',
  category: COMMAND_CATEGORIES.UTILITY,
  usage: '/poll <create|close>',
  minLevel: PERMISSION_LEVELS.STAFF,
  cooldown: 5,
  slash: new SlashCommandBuilder()
    .setName('poll')
    .setDescription('Create or close WVRP community polls.')
    .addSubcommand((s) =>
      s.setName('create')
        .setDescription('Launch an interactive community poll.')
        .addStringOption((o) => o.setName('question').setDescription('Poll question').setRequired(true))
        .addStringOption((o) => o.setName('options').setDescription('Pipe or comma separated options (2-5 options, e.g. Yes | No)').setRequired(true))
        .addStringOption((o) => o.setName('duration').setDescription('Optional duration (e.g. 2h, 1d)').setRequired(false))
        .addChannelOption((o) => o.setName('channel').setDescription('Optional target channel').setRequired(false))
    )
    .addSubcommand((s) =>
      s.setName('close')
        .setDescription('Close an active poll and lock results.')
        .addStringOption((o) => o.setName('poll_code').setDescription('Poll code (e.g. POL-A1B2C3)').setRequired(true))
    ),
  async execute(ctx) {
    if (!ctx.guild) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Guild Only', message: 'This command must be run inside a server.', ephemeral: true }));
    }
    const sub = ctx.subcommand || (ctx.args[0]?.toLowerCase() === 'close' ? 'close' : 'create');

    if (sub === 'close') {
      const code = (ctx.isSlash ? ctx.getString('poll_code') : ctx.args[1])?.toUpperCase();
      if (!code) return ctx.reply(statusPayload({ type: 'error', title: 'Missing Code', message: 'Provide a `poll_code`.', ephemeral: true }));
      const poll = engagementRepo.getPollByCode(ctx.guild.id, code);
      if (!poll) return ctx.reply(statusPayload({ type: 'error', title: 'Not Found', message: `Poll \`${code}\` not found.`, ephemeral: true }));
      const closed = engagementRepo.closePoll(poll.id);
      const results = engagementRepo.getPollResults(poll.id);
      if (closed.channel_id && closed.message_id) {
        const ch = await ctx.client.channels.fetch(closed.channel_id).catch(() => null);
        const msg = ch?.isTextBased() ? await ch.messages.fetch(closed.message_id).catch(() => null) : null;
        if (msg) await msg.edit(buildPollPayload(closed, results)).catch(() => null);
      }
      return ctx.reply(buildPollPayload(closed, results));
    }

    const question = ctx.isSlash ? ctx.getString('question') : ctx.args[1];
    const optionsRaw = ctx.isSlash ? ctx.getString('options') : ctx.getRestText(2);
    const durRaw = ctx.isSlash ? ctx.getString('duration') : null;
    const channelOpt = ctx.isSlash ? ctx.getChannel('channel') : null;

    if (!question || !optionsRaw) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Arguments', message: 'Provide a question and 2-5 options separated by `|` or `,`.', ephemeral: true }));
    }
    const separator = optionsRaw.includes('|') ? '|' : ',';
    const options = optionsRaw.split(separator).map((s) => s.trim()).filter(Boolean).slice(0, 5);
    const durationMs = durRaw ? parseDurationMs(durRaw) : null;
    const cfg = engagementRepo.getConfig(ctx.guild.id);
    const targetChannelId = channelOpt?.id || cfg.polls_channel_id || getChannelsConfig().polls || ctx.channel.id;

    await ctx.defer({ ephemeral: true });
    const res = await engagementService.createAndPostPoll({
      client: ctx.client,
      guildId: ctx.guild.id,
      channelId: targetChannelId,
      creatorId: ctx.user.id,
      question,
      options,
      durationMs,
    });
    if (!res.ok) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Poll Failed', message: res.error, ephemeral: true }));
    }
    return ctx.reply(statusPayload({
      type: 'success',
      title: 'Poll Published',
      message: `Poll \`${res.poll.poll_code}\` posted in <#${targetChannelId}>.`,
      ephemeral: true,
    }));
  },
};
