import { AttachmentBuilder, SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { commandRegistryService } from '../../services/registry/commandRegistryService.js';
import { createWvrpContainer, buildV2Payload } from '../../embeds/builders/v2Builder.js';
import { getBrandingConfig, emojiPrefix } from '../../config/branding.js';

export default {
  name: 'commandaudit',
  aliases: ['cmdaudit'],
  description: 'Audit all dynamically loaded WVRP commands, permissions, schemas, and 24h error rates.',
  category: COMMAND_CATEGORIES.ADMIN,
  usage: '/commandaudit [export]',
  minLevel: PERMISSION_LEVELS.MANAGEMENT,
  cooldown: 10,
  slash: new SlashCommandBuilder()
    .setName('commandaudit')
    .setDescription('Audit registered commands, slash schemas, duplicates, and 24h failures (Management+).')
    .addBooleanOption((o) => o.setName('export').setDescription('Attach downloadable Markdown audit report').setRequired(false)),
  async execute(ctx) {
    const audit = commandRegistryService.auditRegistry(ctx.client);
    const branding = getBrandingConfig();

    const failing = audit.commands
      .filter((c) => c.failures24h > 0)
      .sort((a, b) => b.failures24h - a.failures24h)
      .slice(0, 6)
      .map((c) => `• \`/${c.name}\` — \`${c.failures24h}\` failure(s) out of \`${c.executions24h}\` runs`)
      .join('\n') || '*No command execution failures in the last 24h.*';

    const warnLines = [
      ...audit.duplicateNames.map((d) => `• Duplicate command name: \`${d}\``),
      ...audit.duplicateAliases.map((d) => `• Duplicate alias: \`${d}\``),
      ...audit.schemaWarnings.map((w) => `• ${w}`),
    ].slice(0, 10).join('\n') || '*All loaded command schemas and aliases passed validation.*';

    const files = [];
    const wantExport = ctx.getBoolean('export') === true;
    if (wantExport) {
      const md = commandRegistryService.formatAuditMarkdown(audit);
      files.push(new AttachmentBuilder(Buffer.from(md, 'utf8'), { name: 'wvrp-command-audit.md' }));
    }

    const container = createWvrpContainer({
      title: `${emojiPrefix('shield', '🔍')}${branding.brandName} — Command Registry Audit`,
      subtitle: `Registry Integrity: ${audit.ok ? 'PASS' : 'WARNINGS DETECTED'}`,
      sections: [
        {
          text: [
            `• **Total Loaded Commands:** \`${audit.totalCommands}\``,
            `• **Slash Commands Registered:** \`${audit.slashCount}\``,
            `• **Prefix-Enabled Commands:** \`${audit.prefixCount}\``,
            `• **24h Telemetry:** \`${audit.telemetrySummary.totalExecutions24h}\` runs / \`${audit.telemetrySummary.totalFailures24h}\` failures`,
          ].join('\n'),
        },
        { dividerBefore: true, text: `### Schema & Duplicate Validation\n${warnLines}` },
        { dividerBefore: true, text: `### 24h Command Failures\n${failing}` },
      ],
      color: audit.ok ? branding.colors.success : branding.colors.warning,
      showLogo: true,
    });

    return ctx.reply(buildV2Payload({ containers: [container], files, ephemeral: true }));
  },
};
