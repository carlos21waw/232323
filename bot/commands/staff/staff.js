import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { staffRepo } from '../../database/repositories/staffRepo.js';
import { getChannelsConfig } from '../../config/channels.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { buildStaffFeedbackPayload } from '../../embeds/panels/staffPanels.js';

export default {
  name: 'staff',
  description: 'Submit community feedback for a WVRP staff member.',
  category: COMMAND_CATEGORIES.STAFF,
  usage: '/staff feedback <staff_member> <rating_1_to_5> <comments>',
  minLevel: PERMISSION_LEVELS.MEMBER,
  cooldown: 15,
  slash: new SlashCommandBuilder()
    .setName('staff')
    .setDescription('WVRP staff feedback commands.')
    .addSubcommand((s) =>
      s.setName('feedback')
        .setDescription('Submit feedback on a WVRP staff member.')
        .addUserOption((o) => o.setName('staff_member').setDescription('Staff member').setRequired(true))
        .addIntegerOption((o) => o.setName('rating').setDescription('Rating 1 to 5').setRequired(true).setMinValue(1).setMaxValue(5))
        .addStringOption((o) => o.setName('comments').setDescription('Your feedback').setRequired(true))
    ),
  async execute(ctx) {
    const target = await ctx.getUser(1, 'staff_member');
    const rating = ctx.isSlash ? ctx.getInteger('rating') : Number.parseInt(ctx.args[2], 10);
    const comments = ctx.isSlash ? ctx.getString('comments') : ctx.getRestText(3);

    if (!target || !Number.isFinite(rating) || rating < 1 || rating > 5 || !comments) {
      return ctx.reply(statusPayload({
        type: 'error',
        title: 'Invalid Feedback',
        message: 'Provide a valid staff member, rating (1–5), and comments.',
        ephemeral: true,
      }));
    }

    staffRepo.addFeedback({
      guildId: ctx.guild.id,
      authorId: ctx.user.id,
      targetStaffId: target.id,
      rating,
      comments,
    });

    const feedbackPayload = buildStaffFeedbackPayload({
      targetStaffId: target.id,
      authorId: ctx.user.id,
      rating,
      comments,
    });

    const fbChannelId = getChannelsConfig().feedback || getChannelsConfig().staffLogs;
    if (fbChannelId) {
      const ch = await ctx.client.channels.fetch(fbChannelId).catch(() => null);
      if (ch?.isTextBased()) {
        await ch.send(feedbackPayload).catch(() => null);
      }
    }

    return ctx.reply(statusPayload({
      type: 'success',
      title: 'Feedback Submitted',
      message: `Thank you! Your ${rating}/5 feedback for <@${target.id}> has been recorded.`,
      ephemeral: true,
    }));
  },
};
