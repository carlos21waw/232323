import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { staffRepo } from '../../database/repositories/staffRepo.js';
import { buildPromotionCardPayload, buildPromotionRevokedDmPayload } from '../../embeds/panels/staffPanels.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { auditService } from '../../services/logging/auditService.js';
import { dmService } from '../../services/notifications/dmService.js';
import { getChannelsConfig } from '../../config/channels.js';
import { hasPermissionLevel } from '../../utils/permissions.js';

export default {
  name: 'promotion',
  description: 'View or revoke staff promotion records.',
  category: COMMAND_CATEGORIES.STAFF,
  usage: '/promotion <view|revoke>',
  minLevel: PERMISSION_LEVELS.STAFF,
  cooldown: 3,
  slash: new SlashCommandBuilder()
    .setName('promotion')
    .setDescription('View or revoke WVRP staff promotions.')
    .addSubcommand((s) => s.setName('view').setDescription('View promotion history for a user or record code.').addUserOption((o) => o.setName('user').setDescription('Staff member').setRequired(false)).addStringOption((o) => o.setName('promo_code').setDescription('Promotion code (e.g. PRO-A1B2C3)').setRequired(false)))
    .addSubcommand((s) => s.setName('revoke').setDescription('Revoke a promotion record (Management+).').addStringOption((o) => o.setName('promo_code').setDescription('Promotion code').setRequired(true)).addStringOption((o) => o.setName('reason').setDescription('Revocation reason').setRequired(true))),
  async execute(ctx) {
    const sub = ctx.subcommand || 'view';
    if (sub === 'view') {
      const code = ctx.isSlash ? ctx.getString('promo_code') : (ctx.args[1]?.startsWith('PRO-') ? ctx.args[1] : null);
      if (code) {
        const promo = staffRepo.getPromotionByCode(ctx.guild.id, code.toUpperCase());
        if (!promo) return ctx.reply(statusPayload({ type: 'error', title: 'Not Found', message: `Promotion \`${code}\` not found.`, ephemeral: true }));
        return ctx.reply(buildPromotionCardPayload(promo));
      }
      const target = (await ctx.getUser(1, 'user')) || ctx.user;
      const list = staffRepo.listPromotionsByUser(ctx.guild.id, target.id);
      const body = list.length
        ? list.slice(0, 10).map((p) => `• \`${p.promo_code}\` **${p.action_type.toUpperCase()}** → **${p.new_rank}**${p.revoked ? ' *(REVOKED)*' : ''} — ${p.reason}`).join('\n')
        : `No promotion records for <@${target.id}>.`;
      return ctx.reply(statusPayload({ type: 'info', title: `Promotion History — ${target.tag}`, message: body }));
    }

    if (sub === 'revoke') {
      if (!hasPermissionLevel(ctx.member, PERMISSION_LEVELS.MANAGEMENT)) {
        return ctx.reply(statusPayload({ type: 'error', title: 'Management Required', message: 'Only Management+ can revoke promotions.', ephemeral: true }));
      }
      const code = (ctx.isSlash ? ctx.getString('promo_code') : ctx.args[1])?.toUpperCase();
      const reason = ctx.isSlash ? ctx.getString('reason') : ctx.getRestText(2);
      if (!code || !reason) return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Arguments', message: 'Provide `promo_code` and `reason`.', ephemeral: true }));
      const res = staffRepo.revokePromotion(ctx.guild.id, code, ctx.user.id, reason);
      if (!res.ok) return ctx.reply(statusPayload({ type: 'error', title: 'Revoke Failed', message: res.error, ephemeral: true }));
      const channelsCfg = getChannelsConfig();
      await auditService.log(ctx.client, {
        guildId: ctx.guild.id,
        actorId: ctx.user.id,
        action: 'promotion_revoked',
        targetId: res.promotion.target_user_id,
        details: { promoCode: code, reason },
        channelOverrideId: channelsCfg.promotionLogs,
      });

      const dmRes = await dmService.sendTrackedDm({
        client: ctx.client,
        guildId: ctx.guild.id,
        userId: res.promotion.target_user_id,
        actorId: ctx.user.id,
        eventType: 'promotion_revoked',
        referenceCode: code,
        dedupeKey: `promotion_revoked:${code}`,
        payload: buildPromotionRevokedDmPayload(res.promotion, reason, ctx.user.id),
        failLogChannelId: channelsCfg.promotionLogs,
      });

      await ctx.reply(buildPromotionCardPayload(res.promotion));
      if (!dmRes.delivered && ctx.isSlash && ctx.interaction) {
        await ctx.interaction.followUp(statusPayload({
          type: 'warning',
          title: 'DM Delivery Notice',
          message: `Promotion \`${code}\` revoked, but DM delivery to <@${res.promotion.target_user_id}> failed (${dmRes.error}).`,
          ephemeral: true,
        })).catch(() => null);
      }
      return;
    }

    return ctx.reply(statusPayload({ type: 'error', title: 'Unknown Subcommand', message: 'Use `/promotion <view|revoke>`.', ephemeral: true }));
  },
};
