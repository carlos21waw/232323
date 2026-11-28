import crypto from 'node:crypto';
import { SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { staffRepo } from '../../database/repositories/staffRepo.js';
import { buildLoaAcceptedPayload, buildLoaDeniedPayload } from '../../embeds/panels/staffPanels.js';
import { createWvrpContainer, buildV2Payload, statusPayload } from '../../embeds/builders/v2Builder.js';
import { getChannelsConfig } from '../../config/channels.js';
import { getRolesConfig } from '../../config/roles.js';
import { getBrandingConfig } from '../../config/branding.js';
import { dmService } from '../../services/notifications/dmService.js';

export default {
  name: 'loa',
  description: 'Request, approve, deny, or view Staff Leave of Absence (LOA) records.',
  category: COMMAND_CATEGORIES.STAFF,
  usage: '/loa <request|approve|deny|list>',
  minLevel: PERMISSION_LEVELS.TRIAL_STAFF,
  cooldown: 5,
  slash: new SlashCommandBuilder()
    .setName('loa')
    .setDescription('Manage West Virginia Roleplay Staff Leave of Absence (LOA) requests.')
    .addSubcommand((s) =>
      s.setName('request')
        .setDescription('Submit a new Leave of Absence request.')
        .addStringOption((o) => o.setName('from_date').setDescription('Start date (e.g. November 22, 2026)').setRequired(true))
        .addStringOption((o) => o.setName('until_date').setDescription('Return date (e.g. November 25, 2026)').setRequired(true))
        .addIntegerOption((o) => o.setName('days').setDescription('Total days of leave').setRequired(true).setMinValue(1).setMaxValue(90))
        .addStringOption((o) => o.setName('reason').setDescription('Reason for leave').setRequired(true))
    )
    .addSubcommand((s) =>
      s.setName('approve')
        .setDescription('Approve a pending Leave of Absence request (High Rank+).')
        .addStringOption((o) => o.setName('code').setDescription('LOA code (e.g. LOA-1A2B3C)').setRequired(true))
    )
    .addSubcommand((s) =>
      s.setName('deny')
        .setDescription('Deny a pending Leave of Absence request (High Rank+).')
        .addStringOption((o) => o.setName('code').setDescription('LOA code').setRequired(true))
    )
    .addSubcommand((s) =>
      s.setName('list')
        .setDescription('View your LOA requests (or recent server LOAs).')
    ),
  async execute(ctx) {
    const sub = ctx.subcommand || 'list';

    if (sub === 'request') {
      const fromDate = ctx.isSlash ? ctx.getString('from_date') : ctx.args[1];
      const untilDate = ctx.isSlash ? ctx.getString('until_date') : ctx.args[2];
      const days = ctx.isSlash ? ctx.getInteger('days') : Number.parseInt(ctx.args[3] || '1', 10);
      const reason = ctx.isSlash ? ctx.getString('reason') : ctx.getRestText(4);

      if (!fromDate || !untilDate || !Number.isFinite(days) || days < 1 || !reason) {
        return ctx.reply(statusPayload({
          type: 'error',
          title: 'Invalid Arguments',
          message: 'Usage: `/loa request <from_date> <until_date> <days> <reason>`',
          ephemeral: true,
        }));
      }

      const loaCode = `LOA-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const loa = staffRepo.createLoa({
        loaCode,
        guildId: ctx.guild.id,
        userId: ctx.user.id,
        fromDate,
        untilDate,
        days,
        reason,
      });

      const logChId = getChannelsConfig().loaLogs || getChannelsConfig().staffLogs;
      if (logChId) {
        const ch = await ctx.client.channels.fetch(logChId).catch(() => null);
        if (ch?.isTextBased()) {
          const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId(`loa:approve:${loa.id}`).setLabel('Accept LOA').setStyle(ButtonStyle.Success),
            new ButtonBuilder().setCustomId(`loa:deny:${loa.id}`).setLabel('Deny LOA').setStyle(ButtonStyle.Danger)
          );
          const container = createWvrpContainer({
            title: `Leave of Absence Request — ${loa.loa_code}`,
            subtitle: `Applicant: <@${ctx.user.id}>`,
            body: [
              `📅 **From:** \`${loa.from_date}\``,
              `📅 **Until:** \`${loa.until_date}\` · ${loa.days} day${loa.days === 1 ? '' : 's'}`,
              `📁 **Reason:** ${loa.reason}`,
            ].join('\n'),
            color: getBrandingConfig().colors.warning,
            actionRows: [row],
          });
          await ch.send(buildV2Payload({ containers: [container] })).catch(() => null);
        }
      }

      return ctx.reply(statusPayload({
        type: 'success',
        title: 'LOA Request Submitted',
        message: `Your Leave of Absence request (\`${loa.loa_code}\`) has been sent to High Rank staff for review.`,
        ephemeral: true,
      }));
    }

    if (sub === 'approve' || sub === 'deny') {
      const { checkAccess } = await import('../../middleware/permissions.js');
      const access = checkAccess(ctx.member, ctx.guild.id, ctx.user.id, PERMISSION_LEVELS.HIGH_RANK);
      if (!access.allowed) {
        return ctx.reply(statusPayload({ type: 'error', title: 'High Rank Required', message: access.reason, ephemeral: true }));
      }

      const code = ctx.isSlash ? ctx.getString('code') : ctx.args[1];
      const existing = code ? staffRepo.getLoaByCode(ctx.guild.id, code) : null;
      if (!existing) {
        return ctx.reply(statusPayload({ type: 'error', title: 'LOA Not Found', message: `No LOA request found for \`${code || ''}\`.`, ephemeral: true }));
      }
      if (existing.status !== 'pending') {
        return ctx.reply(statusPayload({ type: 'warning', title: 'Already Reviewed', message: `LOA \`${existing.loa_code}\` was already marked **${existing.status}**.`, ephemeral: true }));
      }

      const nextStatus = sub === 'approve' ? 'accepted' : 'denied';
      const updated = staffRepo.updateLoaStatus(existing.id, nextStatus, ctx.user.id);
      const loaLogChannel = getChannelsConfig().loaLogs || getChannelsConfig().staffLogs;

      if (nextStatus === 'accepted') {
        const loaRoleId = getRolesConfig().loa;
        if (loaRoleId && ctx.guild.roles.cache.has(loaRoleId)) {
          const member = await ctx.guild.members.fetch(updated.user_id).catch(() => null);
          if (member) await member.roles.add(loaRoleId, `LOA ${updated.loa_code} accepted`).catch(() => null);
        }
        const dmPayload = buildLoaAcceptedPayload(updated);
        await dmService.sendTrackedDm({
          client: ctx.client,
          guildId: ctx.guild.id,
          userId: updated.user_id,
          actorId: ctx.user.id,
          eventType: 'loa_accepted',
          referenceCode: updated.loa_code,
          dedupeKey: `loa_accepted:${updated.loa_code}`,
          payload: dmPayload,
          failLogChannelId: loaLogChannel,
        });
        return ctx.reply(dmPayload);
      }

      const deniedPayload = buildLoaDeniedPayload(updated, ctx.user.id);
      await dmService.sendTrackedDm({
        client: ctx.client,
        guildId: ctx.guild.id,
        userId: updated.user_id,
        actorId: ctx.user.id,
        eventType: 'loa_denied',
        referenceCode: updated.loa_code,
        dedupeKey: `loa_denied:${updated.loa_code}`,
        payload: deniedPayload,
        failLogChannelId: loaLogChannel,
      });
      return ctx.reply(deniedPayload);
    }

    const rows = staffRepo.listLoas(ctx.guild.id, ctx.user.id);
    const lines = rows.length > 0
      ? rows.map((r) => `• \`${r.loa_code}\` — **${r.status.toUpperCase()}** (${r.from_date} → ${r.until_date}, ${r.days}d)`).join('\n')
      : 'No Leave of Absence records found.';
    return ctx.reply(statusPayload({ type: 'info', title: 'Your Leave of Absence History', message: lines, ephemeral: true }));
  },
};
