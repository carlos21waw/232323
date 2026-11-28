import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
} from 'discord.js';
import { buildV2Payload, buildBannerGallery, createWvrpContainer } from '../builders/v2Builder.js';
import { getBrandingConfig, emojiPrefix } from '../../config/branding.js';
import { getConfig } from '../../config/index.js';
import { discordTimestamp, formatDuration } from '../../utils/formatters.js';

export function getErlcQuickJoinUrl(joinCodeOverride = null) {
  const code = (joinCodeOverride || getConfig().erlcPublic.joinCode || 'WVRP').trim();
  return `https://policeroleplay.community/join/${encodeURIComponent(code)}`;
}

export function buildSessionPanelPayload() {
  const branding = getBrandingConfig();
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('session:ctrl:vote').setLabel('Start Vote').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('session:ctrl:startup').setLabel('Startup').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('session:ctrl:low').setLabel('Low Players').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('session:ctrl:full').setLabel('Server Full').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('session:ctrl:shutdown').setLabel('Shutdown').setStyle(ButtonStyle.Danger)
  );

  const container = new ContainerBuilder().setAccentColor(branding.colors.primary);
  const topBanner = buildBannerGallery(branding.assets.topBannerUrl, `${branding.brandName} Sessions`);
  if (topBanner) container.addMediaGalleryComponents(topBanner);

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      `## ${emojiPrefix('siren', '🚨')}${branding.brandName} — Session Control Panel\n-# ER:LC Roleplay Session Management\nAuthorized staff can launch session polls and broadcast official server session updates below.`
    )
  );
  container.addActionRowComponents(row);

  const bottomBanner = buildBannerGallery(branding.assets.bottomBannerUrl, `${branding.brandName} Footer Banner`);
  if (bottomBanner) container.addMediaGalleryComponents(bottomBanner);

  return buildV2Payload({ containers: [container] });
}

export function buildLiveSessionsPanelPayload({
  serverName = null,
  joinCode = null,
  serverOwner = null,
  playerCount = 0,
  queueCount = 0,
  staffCount = 0,
  startedAt = Date.now(),
  updatedAt = Date.now(),
  online = true,
} = {}) {
  const branding = getBrandingConfig();
  const cfg = getConfig();
  const effectiveName = serverName || `${branding.brandName} I Strict I Realistic`;
  const effectiveCode = joinCode || cfg.erlcPublic.joinCode || 'WVRP';
  const effectiveOwner = serverOwner || cfg.erlcPublic.serverOwner || 'WVRP Ownership';

  const container = new ContainerBuilder().setAccentColor(online ? branding.colors.success : branding.colors.danger);

  const topBanner = buildBannerGallery(branding.assets.topBannerUrl, `${branding.brandName} Sessions`);
  if (topBanner) container.addMediaGalleryComponents(topBanner);

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent([
      `## ${emojiPrefix('logo', '🏔️')}${branding.brandName} Sessions`,
      `> Welcome to ${branding.brandName} sessions. We run on a session-based operating system — sessions are managed by our Community Directive & Management teams, but please don't demand a session management action be taken.`,
    ].join('\n'))
  );

  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent([
      `### ${emojiPrefix('reason', '📌')}In-Game Information`,
      `Server Name: \`${effectiveName}\``,
      `Server Join Code: \`${effectiveCode}\``,
      `Server Owner: \`${effectiveOwner}\``,
    ].join('\n'))
  );

  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));

  container.addSectionComponents(
    new SectionBuilder()
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(`${emojiPrefix('people', '👥')}**Player Count:**`))
      .setButtonAccessory(
        new ButtonBuilder()
          .setCustomId('session:stat:players')
          .setLabel(`${playerCount} Players`)
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(true)
      )
  );

  container.addSectionComponents(
    new SectionBuilder()
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(`${emojiPrefix('clock', '🕒')}**In-Queue:**`))
      .setButtonAccessory(
        new ButtonBuilder()
          .setCustomId('session:stat:queue')
          .setLabel(`${queueCount} In Queue`)
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(true)
      )
  );

  container.addSectionComponents(
    new SectionBuilder()
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(`${emojiPrefix('userCard', '🪪')}**Staff In-Game:**`))
      .setButtonAccessory(
        new ButtonBuilder()
          .setCustomId('session:stat:staff')
          .setLabel(`${staffCount} Staff`)
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(true)
      )
  );

  container.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('session:stat:status')
        .setLabel(online ? 'Status: Online' : 'Status: Offline / Unreachable')
        .setStyle(online ? ButtonStyle.Success : ButtonStyle.Danger)
        .setDisabled(true),
      new ButtonBuilder()
        .setLabel('Quick-Join')
        .setStyle(ButtonStyle.Link)
        .setURL(getErlcQuickJoinUrl(effectiveCode)),
      new ButtonBuilder()
        .setCustomId('session:toggle_ping')
        .setLabel('Session Notification')
        .setEmoji('🔔')
        .setStyle(ButtonStyle.Secondary)
    )
  );

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      `-# Session active since ${discordTimestamp(startedAt, 'R')} · updated ${discordTimestamp(updatedAt, 'R')}`
    )
  );

  const bottomBanner = buildBannerGallery(branding.assets.bottomBannerUrl, `${branding.brandName} Footer Banner`);
  if (bottomBanner) container.addMediaGalleryComponents(bottomBanner);

  return buildV2Payload({ containers: [container] });
}

export function buildSessionAnnouncementPayload({
  session,
  status,
  hostId,
  voteCount = 0,
  joinInfo = null,
  notes = null,
  serverName = null,
  serverOwner = null,
  fullSince = null,
}) {
  const branding = getBrandingConfig();
  const cfg = getConfig();
  const effectiveCode = joinInfo || cfg.erlcPublic.joinCode || 'WVRP';
  const effectiveName = serverName || branding.brandName;
  const effectiveOwner = serverOwner || cfg.erlcPublic.serverOwner || 'WVRP Ownership';
  const quickJoinUrl = getErlcQuickJoinUrl(effectiveCode);

  const colorMap = {
    vote: branding.colors.primary,
    startup: branding.colors.success,
    low: branding.colors.warning,
    full: branding.colors.secondary,
    shutdown: branding.colors.danger,
  };

  const container = new ContainerBuilder().setAccentColor(colorMap[status] ?? branding.colors.primary);
  const topBanner = buildBannerGallery(branding.assets.topBannerUrl, `${branding.brandName} Sessions`);
  if (topBanner) container.addMediaGalleryComponents(topBanner);

  const extraRows = [];

  if (status === 'startup') {
    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent([
        `## ${emojiPrefix('siren', '🚨')}Session Startup!`,
        '> The In-Game Server has officially started up! Join us in game now for an immersive ER:LC experience!',
      ].join('\n'))
    );
    container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));
    const infoLines = [
      `### ${emojiPrefix('check', '✅')}Server Information`,
      `> Server Name: \`${effectiveName}\``,
      `> Server Owner: \`${effectiveOwner}\``,
      `> Server Code: \`${effectiveCode}\``,
      `> Session Host: <@${hostId}>`,
    ];
    if (notes) infoLines.push(`> Notes: ${notes}`);
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(infoLines.join('\n')));

    extraRows.push(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setLabel('Join Server')
          .setStyle(ButtonStyle.Link)
          .setURL(quickJoinUrl)
      )
    );
  } else if (status === 'full') {
    container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));
    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent([
        '## 🎮 Session Full',
        `> Our in-game server has been full since ${discordTimestamp(fullSince || Date.now(), 'R')}, join up for some immersive roleplay and fun experiences! Keep joining — spots will open shortly.`,
      ].join('\n'))
    );
    container.addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setLabel('Quick-Join')
          .setStyle(ButtonStyle.Link)
          .setURL(quickJoinUrl)
      )
    );
  } else if (status === 'vote') {
    const lines = [
      `## ${emojiPrefix('siren', '🗳️')}Session Startup Poll`,
      `> A roleplay session poll has been started by <@${hostId}>! Vote below if you plan to join.`,
      `\n**Current Votes:** \`${voteCount} / ${session.votes_required}\``,
    ];
    if (notes) lines.push(`**Host Notes:** ${notes}`);
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(lines.join('\n')));
    container.addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`session:vote:${session.id}`)
          .setLabel(`Vote to Join (${voteCount})`)
          .setStyle(ButtonStyle.Primary)
      )
    );
  } else if (status === 'low') {
    const lines = [
      `## ${emojiPrefix('warn', '📣')}Session Low Activity Notice`,
      `> Our active **${branding.brandName}** ER:LC session needs more players! Hop in-game to keep the roleplay moving.`,
      `> Server Code: \`${effectiveCode}\` • Host: <@${hostId}>`,
    ];
    if (notes) lines.push(`> Host Notes: ${notes}`);
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(lines.join('\n')));
    container.addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setLabel('Quick-Join').setStyle(ButtonStyle.Link).setURL(quickJoinUrl)
      )
    );
  } else {
    const lines = [
      `## ${emojiPrefix('cross', '🔒')}Session Shutdown`,
      `> The current **${branding.brandName}** session has concluded and the server is shutting down. Thank you for roleplaying!`,
      `> Closed By: <@${hostId}>`,
    ];
    if (notes) lines.push(`> Notes: ${notes}`);
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(lines.join('\n')));
  }

  const bottomBanner = buildBannerGallery(branding.assets.bottomBannerUrl, `${branding.brandName} Footer Banner`);
  if (bottomBanner) container.addMediaGalleryComponents(bottomBanner);

  return buildV2Payload({ containers: [container], extraRows });
}

export function buildSessionHistoryPayload(rows = []) {
  const branding = getBrandingConfig();
  const body = rows.length > 0
    ? rows.map((s) =>
        `• **#${s.id}** \`${s.status.toUpperCase()}\` — Host: <@${s.host_id}>` +
        (s.peak_players ? ` • Peak: \`${s.peak_players}\`` : '') +
        (s.duration_ms > 0 ? ` • Duration: \`${formatDuration(s.duration_ms)}\`` : '') +
        ` (${discordTimestamp(s.created_at, 'R')})`
      ).join('\n')
    : 'No ER:LC sessions recorded yet.';
  const container = createWvrpContainer({
    title: `${emojiPrefix('siren', '📜')}${branding.brandName} — Session History`,
    subtitle: `Showing latest ${rows.length} session record(s)`,
    body,
    color: branding.colors.primary,
    showLogo: true,
  });
  return buildV2Payload({ containers: [container], ephemeral: true });
}

export function buildSessionStatsPayload(stats) {
  const branding = getBrandingConfig();
  const hostLines = stats.topHosts.length > 0
    ? stats.topHosts.map((h, i) => `**#${i + 1}** <@${h.host_id}> — \`${h.cnt}\` startup(s)`).join('\n')
    : '*No startups recorded in this period.*';
  const container = createWvrpContainer({
    title: `${emojiPrefix('crown', '📊')}${branding.brandName} — Session Analytics (${stats.days}d)`,
    subtitle: 'ER:LC Roleplay Session Metrics',
    sections: [
      {
        text: [
          `• **Total Session Events:** \`${stats.totalEvents}\``,
          `• **Startups / Shutdowns:** \`${stats.startups}\` startups / \`${stats.shutdowns}\` shutdowns`,
          `• **Full Server Reaches:** \`${stats.fullCount}\``,
          `• **Max Peak Players Observed:** \`${stats.maxPeakPlayers}\``,
          `• **Average Completed Duration:** \`${stats.avgDurationMs ? formatDuration(stats.avgDurationMs) : 'N/A'}\``,
        ].join('\n'),
      },
      { dividerBefore: true, text: `### Top Session Hosts\n${hostLines}` },
    ],
    color: branding.colors.secondary,
    showLogo: true,
  });
  return buildV2Payload({ containers: [container], ephemeral: true });
}

export function buildSessionAttendancePayload(session, rows = []) {
  const branding = getBrandingConfig();
  const body = rows.length > 0
    ? rows.map((r) => `• **${r.roblox_username}**${r.discord_id ? ` (<@${r.discord_id}>)` : ''} — \`${r.role_label || 'Staff'}\` • On Duty: \`${formatDuration(r.duration_seconds * 1000)}\`${r.left_at ? '' : ' *(Active)*'}`).join('\n')
    : 'No in-game ER:LC staff attendance logged for this session yet.';
  const container = createWvrpContainer({
    title: `${emojiPrefix('userCard', '🪪')}Session Staff Attendance — #${session.id}`,
    subtitle: `Status: ${session.status.toUpperCase()} • Host: <@${session.host_id}>`,
    body,
    color: branding.colors.primary,
  });
  return buildV2Payload({ containers: [container], ephemeral: true });
}
