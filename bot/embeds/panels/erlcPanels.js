import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { createWvrpContainer, buildV2Payload } from '../builders/v2Builder.js';
import { getBrandingConfig, emojiPrefix } from '../../config/branding.js';
import { discordTimestamp } from '../../utils/formatters.js';
import { paginateItems } from '../../utils/pagination.js';

export function buildErlcServerInfoPayload({ server, cached, retrievedAt }) {
  const branding = getBrandingConfig();
  const freshness = cached
    ? `Cached (${discordTimestamp(retrievedAt, 'R')})`
    : `Live (${discordTimestamp(retrievedAt, 'R')})`;

  const lines = [
    `**Server Name:** ${server.name}`,
    `**Players:** \`${server.currentPlayers} / ${server.maxPlayers}\``,
    `**Queue:** ${server.queueCount !== null ? `\`${server.queueCount}\` waiting` : '*Unavailable*'}`,
    `**Join Key:** ${server.joinKey ? `\`${server.joinKey}\`` : '*Hidden / Unavailable*'}`,
    `**Verification Req:** ${server.accVerifiedReq || 'Standard'}`,
    `**Team Balance:** ${server.teamBalance === true ? 'Enabled' : server.teamBalance === false ? 'Disabled' : 'Unknown'}`,
    `**Data Source:** ${freshness}`,
  ];

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('erlc:refresh_info').setLabel('Refresh Live').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('erlc:view_players:1').setLabel('View Players').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('erlc:view_staff').setLabel('In-Game Staff').setStyle(ButtonStyle.Secondary)
  );

  const container = createWvrpContainer({
    title: `${emojiPrefix('erlc', '🚓')}${branding.brandName} — ER:LC Live Server Status`,
    body: lines.join('\n'),
    color: branding.colors.primary,
    showTopBanner: true,
    showLogo: true,
    actionRows: [row],
  });

  return buildV2Payload({ containers: [container] });
}

export function buildErlcPlayersPayload({ players, page = 1, filterTeam = null, cached = false }) {
  const branding = getBrandingConfig();
  const filtered = filterTeam
    ? players.filter((p) => p.team.toLowerCase().includes(filterTeam.toLowerCase()))
    : players;
  const paged = paginateItems(filtered, page, 12);

  const body = paged.items.length > 0
    ? paged.items.map((p) => (
        `• **${p.username}**${p.robloxId ? ` (\`${p.robloxId}\`)` : ''} — **${p.team}**` +
        (p.callsign ? ` • Callsign: \`${p.callsign}\`` : '') +
        (p.permission !== 'Normal' ? ` • *${p.permission}*` : '')
      )).join('\n')
    : 'No players matched the current filter.';

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`erlc:players_page:${paged.currentPage - 1}:${filterTeam || 'all'}`)
      .setLabel('Previous')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(!paged.hasPrev),
    new ButtonBuilder()
      .setCustomId(`erlc:players_page:${paged.currentPage + 1}:${filterTeam || 'all'}`)
      .setLabel('Next')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(!paged.hasNext)
  );

  const container = createWvrpContainer({
    title: `${emojiPrefix('erlc', '🚓')}ER:LC Players (${paged.totalItems})`,
    subtitle: `Page ${paged.currentPage} of ${paged.totalPages} • ${cached ? 'Cached' : 'Live API v2'}`,
    body,
    color: branding.colors.primary,
    actionRows: [row],
  });

  return buildV2Payload({ containers: [container] });
}

export function buildErlcHealthPayload(summary) {
  const branding = getBrandingConfig();
  const headerLines = [
    `**Integration Enabled:** ${summary.enabled ? 'Yes' : 'No'}`,
    `**API Key Configured:** ${summary.configured ? 'Yes' : 'No'}`,
    `**Poll Interval:** \`${summary.pollIntervalMs}ms\` | **Timeout:** \`${summary.timeoutMs}ms\``,
  ];

  const endpointLines = summary.endpoints.length > 0
    ? summary.endpoints.map((e) => (
        `• \`${e.endpoint}\` — ${e.last_ok ? '✅ OK' : `❌ ERR (${e.last_status})`} • ${e.last_latency_ms || 0}ms` +
        (e.last_error && !e.last_ok ? `\n  ↳ *${e.last_error}*` : '')
      )).join('\n')
    : '*No ER:LC API requests recorded yet.*';

  const container = createWvrpContainer({
    title: `${emojiPrefix('erlc', '📡')}ER:LC API v2 Health Monitor`,
    sections: [
      { text: headerLines.join('\n') },
      { dividerBefore: true, text: `### Endpoint Telemetry\n${endpointLines}` },
    ],
    color: branding.colors.secondary,
  });

  return buildV2Payload({ containers: [container], ephemeral: true });
}
