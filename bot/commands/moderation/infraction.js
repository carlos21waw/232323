import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { staffRepo } from '../../database/repositories/staffRepo.js';
import { buildInfractionCardPayload, buildInfractionRevokedDmPayload } from '../../embeds/panels/staffPanels.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { auditService } from '../../services/logging/auditService.js';
import { dmService } from '../../services/notifications/dmService.js';
import { getChannelsConfig } from '../../config/channels.js';
import { hasPermissionLevel } from '../../utils/permissions.js';

export default {
  name: 'infraction',
  description: 'View or revoke staff infraction records.',
  category: COMMAND_CATEGORIES.MODERATION,
  usage: '/infraction <view|revoke>',
  minLevel: PERMISSION_LEVELS.STAFF,
  cooldown: 3,
  slash: new SlashCommandBuilder()
    .setName('infraction')
    .setDescription('View or revoke WVRP staff infractions.')
    .addSubcommand((s) => s.setName('view').setDescription('View infractions for a staff member or case code.').addUserOption((o) => o.setName('user').setDescription('Staff member').setRequired(false)).addStringOption((o) => o.setName('case_code').setDescription('Case code (e.g. INF-A1B2C3)').setRequired(false)))
    .addSubcommand((s) => s.setName('revoke').setDescription('Revoke an infraction (High Rank+).').addStringOption((o) => o.setName('case_code').setDescription('Case code').setRequired(true)).addStringOption((o) => o.setName('reason').setDescription('Revocation reason').setRequired(true))),
  async execute(ctx) {
    const sub = ctx.subcommand || 'view';

    if (sub === 'view') {
      const code = ctx.isSlash ? ctx.getString('case_code') : (ctx.args[1]?.startsWith('INF-') ? ctx.args[1] : null);
      if (code) {
        const inf = staffRepo.getInfractionByCode(ctx.guild.id, code.toUpperCase());
        if (!inf) return ctx.reply(statusPayload({ type: 'error', title: 'Not Found', message: `Infraction \`${code}\` not found.`, ephemeral: true }));
        const rolesRemoved = JSON.parse(inf.roles_removed_json || '[]');
        return ctx.reply(buildInfractionCardPayload(inf, rolesRemoved));
      }
      const target = (await ctx.getUser(1, 'user')) || ctx.user;
      const list = staffRepo.listInfractionsByUser(ctx.guild.id, target.id);
      const body = list.length
        ? list.slice(0, 10).map((i) => `• \`${i.case_code}\` **${i.type.toUpperCase()}**${i.revoked ? ' *(REVOKED)*' : ''} — ${i.reason} (by <@${i.issuer_user_id}>)`).join('\n')
        : `No infractions recorded for <@${target.id}>.`;
      return ctx.reply(statusPayload({ type: 'info', title: `Infraction History — ${target.tag}`, message: body }));
    }

    if (sub === 'revoke') {
      if (!hasPermissionLevel(ctx.member, PERMISSION_LEVELS.HIGH_RANK)) {
        return ctx.reply(statusPayload({ type: 'error', title: 'High Rank Required', message: 'Only High Rank+ can revoke infractions.', ephemeral: true }));
      }
      const code = (ctx.isSlash ? ctx.getString('case_code') : ctx.args[1])?.toUpperCase();
      const reason = ctx.isSlash ? ctx.getString('reason') : ctx.getRestText(2);
      if (!code || !reason) {
        return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Arguments', message: 'Provide `case_code` and `reason`.', ephemeral: true }));
      }
      const res = staffRepo.revokeInfraction(ctx.guild.id, code, ctx.user.id, reason);
      if (!res.ok) return ctx.reply(statusPayload({ type: 'error', title: 'Revoke Failed', message: res.error, ephemeral: true }));

      const channelsCfg = getChannelsConfig();
      await auditService.log(ctx.client, {
        guildId: ctx.guild.id,
        actorId: ctx.user.id,
        action: 'infraction_revoked',
        targetId: res.infraction.target_user_id,
        details: { caseCode: code, reason },
        channelOverrideId: channelsCfg.infractionLogs,
      });

      const dmRes = await dmService.sendTrackedDm({
        client: ctx.client,
        guildId: ctx.guild.id,
        userId: res.infraction.target_user_id,
        actorId: ctx.user.id,
        eventType: 'infraction_revoked',
        referenceCode: code,
        dedupeKey: `infraction_revoked:${code}`,
        payload: buildInfractionRevokedDmPayload(res.infraction, reason, ctx.user.id),
        failLogChannelId: channelsCfg.infractionLogs,
      });

      await ctx.reply(buildInfractionCardPayload(res.infraction));
      if (!dmRes.delivered && ctx.isSlash && ctx.interaction) {
        await ctx.interaction.followUp(statusPayload({
          type: 'warning',
          title: 'DM Delivery Notice',
          message: `Infraction \`${code}\` was revoked, but DM delivery to <@${res.infraction.target_user_id}> failed (${dmRes.error}).`,
          ephemeral: true,
        })).catch(() => null);
      }
      return;
    }

    return ctx.reply(statusPayload({ type: 'error', title: 'Unknown Subcommand', message: 'Use `/infraction <view|revoke>`.', ephemeral: true }));
  },
};
