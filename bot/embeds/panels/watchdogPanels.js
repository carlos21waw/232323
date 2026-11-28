import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { createWvrpContainer, buildV2Payload } from '../builders/v2Builder.js';
import { getBrandingConfig, emojiPrefix } from '../../config/branding.js';
import { discordTimestamp, truncate } from '../../utils/formatters.js';

export function buildWatchdogAlertPayload(incident) {
  const branding = getBrandingConfig();
  const isFinal = incident.status === 'reviewed' || incident.status === 'dismissed';

  const confPct = typeof incident.confidence === 'number'
    ? `${Math.round(incident.confidence * 100)}%`
    : 'N/A';

  const lines = [
    `**Incident ID:** \`${incident.incident_code}\` (#${incident.id})`,
    `**Player:** **${incident.player_username}**${incident.player_id ? ` (\`${incident.player_id}\`)` : ''}`,
    `**Category:** ${incident.category}`,
    `**Severity:** \`${incident.severity.toUpperCase()}\` | **AI Confidence:** \`${confPct}\``,
    `**Event Time:** ${discordTimestamp(incident.event_timestamp, 'F')}`,
    `**Status:** \`${incident.status.toUpperCase()}\``,
    '',
    `**Verified Log Summary:** ${incident.summary}`,
    `**Groq AI Assessment *(indicator only)*:** ${truncate(incident.ai_analysis || 'No AI summary available.', 450)}`,
  ];

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`wd:view_incident:${incident.id}`).setLabel('View Incident').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`wd:view_player:${incident.id}`).setLabel('View Player').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`wd:mark_reviewed:${incident.id}`).setLabel('Mark Reviewed').setStyle(ButtonStyle.Success).setDisabled(isFinal),
    new ButtonBuilder().setCustomId(`wd:dismiss:${incident.id}`).setLabel('Dismiss').setStyle(ButtonStyle.Secondary).setDisabled(isFinal),
    new ButtonBuilder().setCustomId(`wd:escalate:${incident.id}`).setLabel('Escalate to Staff').setStyle(ButtonStyle.Danger).setDisabled(incident.status === 'escalated')
  );

  const colorMap = {
    high: branding.colors.danger,
    medium: branding.colors.warning,
    low: branding.colors.primary,
  };

  const container = createWvrpContainer({
    title: `${emojiPrefix('watchdog', '👁️')}WVRP Watchdog Alert — ${incident.incident_code}`,
    subtitle: 'AI-Assisted ER:LC Monitoring • Human Review Required',
    body: lines.join('\n'),
    color: colorMap[incident.severity] ?? branding.colors.warning,
    showLogo: true,
    actionRows: [row],
  });

  return buildV2Payload({ containers: [container] });
}
