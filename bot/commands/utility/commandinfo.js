import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { commandRegistryService } from '../../services/registry/commandRegistryService.js';
import { createWvrpContainer, buildV2Payload, statusPayload } from '../../embeds/builders/v2Builder.js';
import { getBrandingConfig, emojiPrefix } from '../../config/branding.js';
import { getConfig } from '../../config/index.js';

export default {
  name: 'commandinfo',
  aliases: ['cmdinfo'],
  description: 'Inspect live syntax, subcommands, permissions, cooldown, and 24h usage for any command.',
  category: COMMAND_CATEGORIES.UTILITY,
  usage: '/commandinfo <command>',
  minLevel: PERMISSION_LEVELS.MEMBER,
  cooldown: 3,
  slash: new SlashCommandBuilder()
    .setName('commandinfo')
    .setDescription('Inspect detailed documentation and live telemetry for any WVRP command.')
    .addStringOption((o) => o.setName('command').setDescription('Command name or alias').setRequired(true)),
  async execute(ctx) {
    const query = ctx.isSlash ? ctx.getString('command') : ctx.args[0];
    if (!query) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Command Required', message: 'Usage: `/commandinfo <command>`', ephemeral: true }));
    }

    const info = commandRegistryService.getCommandDetail(ctx.client, query);
    if (!info) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Not Found', message: `No registered command or alias matches \`${query}\`.`, ephemeral: true }));
    }

    const prefix = getConfig().discord.prefix;
    const subText = info.subcommands.length > 0
      ? info.subcommands.map((s) => `• \`/${info.name} ${s.name}\` — ${s.description}`).join('\n')
      : '*Single command (no subcommands).*';

    const optText = info.options.length > 0
      ? info.options.map((o) => `• \`${o.name}\` (${o.required ? 'Required' : 'Optional'}) — ${o.description}`).join('\n')
      : null;

    const sections = [
      {
        text: [
          `**Description:** ${info.description}`,
          `**Category:** ${info.categoryLabel} • **Minimum Clearance:** ${info.permissionLabel}`,
          `**Syntax:** ${info.hasSlash ? `\`/${info.name}\`` : '*No Slash*'} | ${info.supportsPrefix ? `\`${prefix}${info.name}\`` : '*Slash Only*'}`,
          info.aliases.length ? `**Aliases:** ${info.aliases.map((a) => `\`${prefix}${a}\``).join(', ')}` : null,
          `**Usage:** \`${info.usage}\` • **Cooldown:** \`${info.cooldown}s\``,
          `**24h Executions / Failures:** \`${info.executions24h}\` runs / \`${info.failures24h}\` fails`,
        ].filter(Boolean).join('\n'),
      },
      { dividerBefore: true, text: `### Subcommands (${info.subcommands.length})\n${subText}` },
    ];
    if (optText) {
      sections.push({ dividerBefore: true, text: `### Top-Level Options\n${optText}` });
    }

    const branding = getBrandingConfig();
    const container = createWvrpContainer({
      title: `${emojiPrefix('logo', '📖')}Command Inspector — /${info.name}`,
      subtitle: `${branding.brandName} Dynamic Registry`,
      sections,
      color: branding.colors.primary,
      showLogo: true,
    });
    return ctx.reply(buildV2Payload({ containers: [container], ephemeral: true }));
  },
};
