import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { systemHealthService } from '../../services/monitoring/systemHealthService.js';
import { backupService } from '../../services/database/backupService.js';
import { createWvrpContainer, buildV2Payload, statusPayload } from '../../embeds/builders/v2Builder.js';
import { getBrandingConfig, emojiPrefix } from '../../config/branding.js';
import { formatDuration, discordTimestamp, truncate } from '../../utils/formatters.js';

export default {
  name: 'systemhealth',
  description: 'Inspect WVRP runtime health, integrations, database integrity, jobs, and safe self-healing.',
  category: COMMAND_CATEGORIES.ADMIN,
  usage: '/systemhealth [heal|backup]',
  minLevel: PERMISSION_LEVELS.MANAGEMENT,
  cooldown: 5,
  slash: new SlashCommandBuilder()
    .setName('systemhealth')
    .setDescription('View live WVRP bot system health & diagnostics (Management+).')
    .addSubcommand((s) => s.setName('status').setDescription('Show comprehensive system health report.'))
    .addSubcommand((s) => s.setName('heal').setDescription('Run safe non-destructive self-healing checks (never replays sensitive actions).'))
    .addSubcommand((s) => s.setName('backup').setDescription('Create and verify a SQLite backup right now.')),
  async execute(ctx) {
    const sub = ctx.subcommand || 'status';

    if (sub === 'heal') {
      await ctx.defer({ ephemeral: true });
      const res = await systemHealthService.runSafeSelfHealing(ctx.client);
      return ctx.reply(statusPayload({
        type: 'success',
        title: 'Safe Self-Healing Complete',
        message: [
          `Detected Missed Jobs: \`${res.missedJobsDetected}\``,
          res.actions.length > 0 ? res.actions.map((a) => `• ${a}`).join('\n') : '• No recovery actions required.',
          '-# Note: Punishments, applications, DMs, and payments are never auto-replayed.',
        ].join('\n'),
        ephemeral: true,
      }));
    }

    if (sub === 'backup') {
      await ctx.defer({ ephemeral: true });
      const res = await backupService.createBackup();
      return ctx.reply(statusPayload({
        type: 'success',
        title: 'SQLite Backup Created',
        message: `**File:** \`${res.fileName}\`\n**Size:** \`${res.sizeBytes.toLocaleString()} bytes\`\n**Pruned Expired Backups:** \`${res.prunedCount}\`\n**Integrity:** Verified \`ok\``,
        ephemeral: true,
      }));
    }

    const report = systemHealthService.getFullHealthReport(ctx.client);
    const branding = getBrandingConfig();

    const intLines = report.integrations.map((i) => {
      const lat = i.latencyMs !== null ? ` (${i.latencyMs}ms)` : '';
      const sync = i.lastSyncAt ? ` • Last sync ${discordTimestamp(i.lastSyncAt, 'R')}` : '';
      const note = i.reason ? ` — *${i.reason}*` : i.error ? ` — \`${truncate(i.error, 60)}\`` : '';
      return `• **${i.name}:** \`${i.status}\`${lat}${sync}${note}`;
    }).join('\n');

    const jobLines = report.jobs.heartbeats.length > 0
      ? report.jobs.heartbeats.map((j) => `• \`${j.job_name}\`: **${j.last_status.toUpperCase()}** (fails: ${j.consecutive_failures})${j.last_finished_at ? ` • ${discordTimestamp(j.last_finished_at, 'R')}` : ''}`).join('\n')
      : '*No scheduled job heartbeats recorded yet.*';

    const missedLine = report.jobs.missedJobs.length > 0
      ? `\n**Missed Jobs Detected:** ${report.jobs.missedJobs.map((m) => `\`${m.jobName}\` (${formatDuration(m.overdueMs)} overdue)`).join(', ')}`
      : '';

    const topFailLine = report.commands.topFailed.length > 0
      ? `\n**Top Failed (24h):** ${report.commands.topFailed.map((f) => `\`${f.command_name}\` (${f.failures})`).join(', ')}`
      : '';

    const excLines = report.recentExceptions.length > 0
      ? report.recentExceptions.map((e) => `• [${e.component}] ${truncate(e.message, 90)} (${discordTimestamp(e.created_at, 'R')})`).join('\n')
      : '*No recent exceptions logged.*';

    const color = report.overallStatus === 'HEALTHY'
      ? branding.colors.success
      : report.overallStatus === 'CRITICAL'
        ? branding.colors.danger
        : branding.colors.warning;

    const container = createWvrpContainer({
      title: `${emojiPrefix('shield', '🩺')}${branding.brandName} — System Health Report`,
      subtitle: `Overall Status: ${report.overallStatus}`,
      sections: [
        {
          text: [
            `### Core Runtime & Gateway`,
            `• **Gateway:** \`${report.gateway.status}\` • Ping: \`${report.gateway.pingMs !== null ? `${report.gateway.pingMs}ms` : 'UNKNOWN'}\` • Reconnects: \`${report.gateway.reconnectCount}\``,
            `• **Gateway Uptime:** \`${report.gateway.uptimeMs !== null ? formatDuration(report.gateway.uptimeMs) : 'UNKNOWN'}\``,
            `• **SQLite Database:** \`${report.database.status}\` (${report.database.latencyMs}ms • Integrity: \`${report.database.integrity}\`)`,
            `• **Discord Rate Limits:** \`${report.discordRateLimits.totalHits}\` hits`,
          ].join('\n'),
        },
        {
          dividerBefore: true,
          text: `### External Integrations\n${intLines}`,
        },
        {
          dividerBefore: true,
          text: [
            `### Commands, DMs & Background Jobs`,
            `• **Commands (24h):** \`${report.commands.total24h}\` total • \`${report.commands.succeeded24h}\` ok • \`${report.commands.failed24h}\` failed${report.commands.avgLatencyMs !== null ? ` • Avg \`${report.commands.avgLatencyMs}ms\`` : ''}${topFailLine}`,
            `• **Failed DMs (24h):** \`${report.dms.failed24h}\``,
            jobLines + missedLine,
          ].join('\n'),
        },
        {
          dividerBefore: true,
          text: `### Recent Health Events / Exceptions\n${excLines}`,
        },
      ],
      color,
    });

    return ctx.reply(buildV2Payload({ containers: [container], ephemeral: true }));
  },
};
