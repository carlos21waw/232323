import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { staffService } from '../../services/moderation/staffService.js';
import { buildPromotionCardPayload } from '../../embeds/panels/staffPanels.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { getChannelsConfig } from '../../config/channels.js';
import { dmService } from '../../services/notifications/dmService.js';

export default {
  name: 'promote',
  description: 'Record a staff promotion or demotion with optional old rank and reason.',
  category: COMMAND_CATEGORIES.STAFF,
  usage: '/promote <user> <new_rank> <reason>',
  minLevel: PERMISSION_LEVELS.MANAGEMENT,
  cooldown: 3,
  slash: new SlashCommandBuilder()
    .setName('promote')
    .setDescription('Record a WVRP staff promotion or demotion.')
    .addUserOption((o) => o.setName('user').setDescription('Staff member').setRequired(true))
    .addStringOption((o) => o.setName('new_rank').setDescription('New rank title').setRequired(true))
    .addStringOption((o) => o.setName('reason').setDescription('Reason for rank change').setRequired(true))
    .addStringOption((o) => o.setName('old_rank').setDescription('Previous rank title').setRequired(false))
    .addStringOption((o) => o.setName('type').setDescription('Promotion or Demotion').setRequired(false).addChoices(
      { name: 'Promotion', value: 'promotion' },
      { name: 'Demotion', value: 'demotion' },
    )),
  async execute(ctx) {
    const target = await ctx.getUser(0, 'user');
    const newRank = ctx.isSlash ? ctx.getString('new_rank') : ctx.args[1];
    const reason = ctx.isSlash ? ctx.getString('reason') : ctx.getRestText(2);
    const oldRank = ctx.isSlash ? ctx.getString('old_rank') : null;
    const actionType = (ctx.isSlash ? ctx.getString('type') : null) || 'promotion';

    if (!target || !newRank || !reason) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Arguments', message: 'Usage: `/promote <user> <new_rank> <reason>`', ephemeral: true }));
    }

    const res = await staffService.issuePromotion({
      client: ctx.client,
      guild: ctx.guild,
      targetUser: target,
      issuerUser: ctx.user,
      actionType,
      newRank,
      oldRank,
      reason,
    });

    const cardPayload = buildPromotionCardPayload(res.promotion);
    const dmRes = await dmService.sendTrackedDm({
      client: ctx.client,
      guildId: ctx.guild.id,
      userId: target.id,
      actorId: ctx.user.id,
      eventType: actionType === 'demotion' ? 'staff_demotion' : 'staff_promotion',
      referenceCode: res.promotion.promo_code,
      dedupeKey: `promotion_issued:${res.promotion.promo_code}`,
      payload: cardPayload,
      failLogChannelId: getChannelsConfig().promotionLogs,
    });

    await ctx.reply(cardPayload);
    if (!dmRes.delivered && ctx.isSlash && ctx.interaction) {
      await ctx.interaction.followUp(statusPayload({
        type: 'warning',
        title: 'DM Delivery Notice',
        message: `Rank record \`${res.promotion.promo_code}\` saved, but DM delivery to <@${target.id}> failed (${dmRes.error}).`,
        ephemeral: true,
      })).catch(() => null);
    }
  },
};

