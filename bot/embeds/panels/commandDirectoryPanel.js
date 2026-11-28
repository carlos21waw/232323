import { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder } from 'discord.js';
import { createWvrpContainer, buildV2Payload } from '../builders/v2Builder.js';
import { getBrandingConfig, emojiPrefix } from '../../config/branding.js';
import { CATEGORY_LABELS, PERMISSION_LABELS } from '../../../shared/constants/index.js';
import { paginateItems } from '../../utils/pagination.js';

export function buildCommandDirectoryPayload({ client, prefix = '-', selectedCategory = 'all', page = 1 }) {
  const branding = getBrandingConfig();
  const allCommands = [...client.commands.values()];

  const categoriesPresent = new Set(allCommands.map((c) => c.category));
  const filtered = selectedCategory === 'all'
    ? allCommands
    : allCommands.filter((c) => c.category === selectedCategory);

  filtered.sort((a, b) => a.name.localeCompare(b.name));
  const paged = paginateItems(filtered, page, 8);

  const listText = paged.items.map((cmd) => {
    const slashPart = cmd.slash ? `\`/${cmd.name}\`` : '*No Slash*';
    const prefixPart = cmd.prefix !== false ? `\`${prefix}${cmd.name}\`` : '*Slash Only*';
    const aliases = cmd.aliases?.length ? ` (aliases: ${cmd.aliases.map((a) => `\`${prefix}${a}\``).join(', ')})` : '';
    const permLabel = PERMISSION_LABELS[cmd.minLevel ?? 0] || 'Member';
    const usage = cmd.usage ? `\n  ↳ Usage: \`${cmd.usage}\`` : '';
    return `• **${cmd.name}** — ${cmd.description}\n  ↳ Syntax: ${slashPart} | ${prefixPart}${aliases} • Perm: **${permLabel}**${usage}`;
  }).join('\n') || 'No commands registered in this category.';

  const catOptions = [
    { label: `All Categories (${allCommands.length})`, value: 'all', default: selectedCategory === 'all' },
    ...[...categoriesPresent].sort().map((cat) => ({
      label: `${CATEGORY_LABELS[cat] || cat} (${allCommands.filter((c) => c.category === cat).length})`,
      value: cat,
      default: selectedCategory === cat,
    })),
  ].slice(0, 25);

  const selectRow = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId('cmd_dir:category')
      .setPlaceholder('Filter by command category...')
      .addOptions(catOptions)
  );

  const navRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`cmd_dir:page:${selectedCategory}:${paged.currentPage - 1}`)
      .setLabel('Previous')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(!paged.hasPrev),
    new ButtonBuilder()
      .setCustomId(`cmd_dir:page:${selectedCategory}:${paged.currentPage + 1}`)
      .setLabel('Next')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(!paged.hasNext)
  );

  const catTitle = selectedCategory === 'all' ? 'All Categories' : (CATEGORY_LABELS[selectedCategory] || selectedCategory);
  const container = createWvrpContainer({
    title: `${emojiPrefix('logo', '📘')}${branding.brandName} — Command Directory`,
    subtitle: `${catTitle} • ${paged.totalItems} commands shown (${allCommands.length} total registered) • Page ${paged.currentPage}/${paged.totalPages}`,
    body: listText,
    color: branding.colors.primary,
    showTopBanner: true,
    showLogo: true,
    actionRows: [selectRow, navRow],
  });

  return buildV2Payload({ containers: [container] });
}
