import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { engagementRepo } from '../../database/repositories/engagementRepo.js';
import { engagementService } from '../../services/community/engagementService.js';
import { getChannelsConfig } from '../../config/channels.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { hasPermissionLevel } from '../../utils/permissions.js';

export default {
  name: 'suggest',
  aliases: ['suggestion'],
  description: 'Submit a community suggestion or review an existing suggestion (High Rank+).',
  category: COMMAND_CATEGORIES.UTILITY,
  usage: '/suggest <submit|review>',
  minLevel: PERMISSION_LEVELS.MEMBER,
  cooldown: 15,
  slash: new SlashCommandBuilder()
    .setName('suggest')
    .setDescription('Submit or review WVRP community suggestions.')
    .addSubcommand((s) =>
      s.setName('submit')
        .setDescription('Submit an idea or improvement suggestion for WVRP.')
        .addStringOption((o) => o.setName('title').setDescription('Short suggestion title').setRequired(true))
        .addStringOption((o) => o.setName('description').setDescription('Detailed suggestion').setRequired(true))
    )
    .addSubcommand((s) =>
      s.setName('review')
        .setDescription('Update suggestion status and notify the author (High Rank+).')
        .addStringOption((o) => o.setName('code').setDescription('Suggestion code (e.g. SUG-A1B2C3)').setRequired(true))
        .addStringOption((o) =>
          o.setName('status')
            .setDescription('New status')
            .setRequired(true)
            .addChoices(
              { name: 'Under Review', value: 'under_review' },
              { name: 'Approved', value: 'approved' },
              { name: 'Implemented', value: 'implemented' },
              { name: 'Denied', value: 'denied' },
            )
        )
        .addStringOption((o) => o.setName('reason').setDescription('Optional staff response').setRequired(false))
    ),
  async execute(ctx) {
    if (!ctx.guild) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Guild Only', message: 'This command must be run inside a server.', ephemeral: true }));
    }
    const sub = ctx.subcommand || (ctx.args[0]?.toLowerCase() === 'review' ? 'review' : 'submit');

    if (sub === 'review') {
      if (!hasPermissionLevel(ctx.member, PERMISSION_LEVELS.HIGH_RANK)) {
        return ctx.reply(statusPayload({ type: 'error', title: 'High Rank Required', message: 'Only High Rank+ can review suggestions.', ephemeral: true }));
      }
      const code = (ctx.isSlash ? ctx.getString('code') : ctx.args[1])?.toUpperCase();
      const status = (ctx.isSlash ? ctx.getString('status') : ctx.args[2])?.toLowerCase();
      const reason = ctx.isSlash ? ctx.getString('reason') : ctx.getRestText(3);
      if (!code || !['under_review', 'approved', 'implemented', 'denied'].includes(status)) {
        return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Arguments', message: 'Provide `code` and valid status.', ephemeral: true }));
      }
      await ctx.defer({ ephemeral: true });
      const res = await engagementService.reviewSuggestion({
        client: ctx.client,
        guildId: ctx.guild.id,
        code,
        reviewerUser: ctx.user,
        status,
        reason,
      });
      if (!res.ok) return ctx.reply(statusPayload({ type: 'error', title: 'Review Failed', message: res.error, ephemeral: true }));
      return ctx.reply(statusPayload({
        type: 'success',
        title: 'Suggestion Updated',
        message: `Suggestion \`${code}\` marked **${status.toUpperCase()}**.`,
        ephemeral: true,
      }));
    }

    const title = ctx.isSlash ? ctx.getString('title') : ctx.args[1];
    const description = ctx.isSlash ? ctx.getString('description') : ctx.getRestText(2);
    if (!title || !description) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Arguments', message: 'Usage: `/suggest submit <title> <description>`', ephemeral: true }));
    }
    const cfg = engagementRepo.getConfig(ctx.guild.id);
    const targetChId = cfg.suggestions_channel_id || getChannelsConfig().suggestions || ctx.channel.id;
    await ctx.defer({ ephemeral: true });
    const res = await engagementService.submitSuggestion({
      client: ctx.client,
      guildId: ctx.guild.id,
      channelId: targetChId,
      authorId: ctx.user.id,
      title,
      content: description,
    });
    return ctx.reply(statusPayload({
      type: 'success',
      title: 'Suggestion Submitted',
      message: `Your suggestion \`${res.suggestion.suggestion_code}\` has been posted in <#${targetChId}> for community voting.`,
      ephemeral: true,
    }));
  },
};
