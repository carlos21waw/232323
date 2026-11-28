import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { securityService } from '../../services/security/securityService.js';
import { createWvrpContainer, buildV2Payload, statusPayload } from '../../embeds/builders/v2Builder.js';
import { getBrandingConfig, emojiPrefix } from '../../config/branding.js';
import { discordTimestamp, truncate } from '../../utils/formatters.js';

export default {
  name: 'security',
  description: 'Inspect WVRP security incidents, rate-limit events, DB integrity, and secret redaction checks.',
  category: COMMAND_CATEGORIES.ADMIN,
  usage: '/security <status|incidents|review|integrity>',
  minLevel: PERMISSION_LEVELS.MANAGEMENT,
  cooldown: 5,
  slash: new SlashCommandBuilder()
    .setName('security')
    .setDescription('WVRP Security & Anti-Abuse Dashboard (Management+).')
    .addSubcommand((s) => s.setName('status').setDescription('Run security posture & SQLite integrity check.'))
    .addSubcommand((s) =>
      s.setName('incidents')
        .setDescription('List recent security & anti-abuse incidents.')
        .addStringOption((o) => o.setName('status').setDescription('Filter status').setRequired(false).addChoices(
          { name: 'Open', value: 'open' },
          { name: 'Reviewed', value: 'reviewed' },
          { name: 'Dismissed', value: 'dismissed' },
        ))
    )
    .addSubcommand((s) =>
      s.setName('review')
        .setDescription('Mark a security incident reviewed or dismissed.')
        .addStringOption((o) => o.setName('code').setDescription('Incident code (e.g. SEC-A1B2C3)').setRequired(true))
        .addStringOption((o) => o.setName('status').setDescription('New status').setRequired(true).addChoices(
          { name: 'Reviewed', value: 'reviewed' },
          { name: 'Dismissed', value: 'dismissed' },
        ))
    ),
  async execute(ctx) {
    const sub = ctx.subcommand || 'status';

    if (sub === 'review') {
      const code = ctx.isSlash ? ctx.getString('code') : ctx.args[1];
      const nextStatus = (ctx.isSlash ? ctx.getString('status') : ctx.args[2]) || 'reviewed';
      if (!code) {
        return ctx.reply(statusPayload({ type: 'error', title: 'Missing Code', message: 'Provide a security incident code (`SEC-XXXXXX`).', ephemeral: true }));
      }
      const updated = securityService.reviewIncident(code, ctx.user.id, nextStatus);
      if (!updated) {
        return ctx.reply(statusPayload({ type: 'error', title: 'Not Found', message: `Incident \`${code}\` not found.`, ephemeral: true }));
      }
      return ctx.reply(statusPayload({
        type: 'success',
        title: `Incident ${updated.incident_code} Updated`,
        message: `Marked **${updated.status.toUpperCase()}** by <@${ctx.user.id}>.`,
        ephemeral: true,
      }));
    }

    if (sub === 'incidents') {
      const status = ctx.isSlash ? ctx.getString('status') : ctx.args[1];
      const rows = securityService.listIncidents(ctx.guild.id, { status: status || null, limit: 12 });
      const lines = rows.length > 0
        ? rows.map((r) => `• \`${r.incident_code}\` [**${r.severity.toUpperCase()}** • ${r.category}] (${r.status}) — ${truncate(r.summary, 95)} ${discordTimestamp(r.created_at, 'R')}`).join('\n')
        : 'No matching security incidents recorded.';
      return ctx.reply(statusPayload({
        type: 'info',
        title: `Security Incidents (${rows.length})`,
        message: lines,
        ephemeral: true,
      }));
    }

    const integrity = securityService.checkDatabaseIntegrity();
    const redaction = securityService.verifySecretRedaction();
    const openIncidents = securityService.listIncidents(ctx.guild.id, { status: 'open', limit: 6 });

    const branding = getBrandingConfig();
    const container = createWvrpContainer({
      title: `${emojiPrefix('shield', '🔒')}${branding.brandName} — Security Posture`,
      subtitle: 'Zero Automated Punishments Policy • Parameterized SQLite • Secret Redaction',
      sections: [
        {
          text: [
            `• **SQLite Integrity (` + '`quick_check`' + `):** \`${integrity.ok ? 'OK' : 'FAILED'}\` (${integrity.result})`,
            `• **Log Secret Redaction:** \`${redaction.ok ? 'VERIFIED' : 'CHECK REQUIRED'}\``,
            `• **Open Security Incidents:** \`${openIncidents.length}\``,
            `• **Automated Ban/Kick Policy:** Disabled (human confirmation required for all punishments)`,
          ].join('\n'),
        },
        {
          dividerBefore: true,
          text: openIncidents.length > 0
            ? `### Recent Open Incidents\n${openIncidents.map((r) => `• \`${r.incident_code}\` (${r.category}): ${truncate(r.summary, 90)}`).join('\n')}`
            : '### Recent Open Incidents\n*No open security incidents.*',
        },
      ],
      color: integrity.ok && redaction.ok ? branding.colors.success : branding.colors.danger,
    });

    return ctx.reply(buildV2Payload({ containers: [container], ephemeral: true }));
  },
};
