import fs from 'node:fs';
import path from 'node:path';
import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  StringSelectMenuBuilder,
  TextDisplayBuilder,
  ThumbnailBuilder,
} from 'discord.js';
import { createWvrpContainer, buildV2Payload, buildBannerGallery } from '../builders/v2Builder.js';
import { getBrandingConfig, emojiPrefix } from '../../config/branding.js';
import { getConfig } from '../../config/index.js';
import { discordTimestamp } from '../../utils/formatters.js';
import { isValidHttpUrl } from '../../utils/validators.js';

export function buildDashboardPayload() {
  const branding = getBrandingConfig();
  const cfg = getConfig();
  const container = new ContainerBuilder().setAccentColor(branding.colors.primary);

  const topBanner = buildBannerGallery(branding.assets.topBannerUrl, `${branding.brandName} Dashboard`);
  if (topBanner) container.addMediaGalleryComponents(topBanner);

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      `> *Welcome to ${emojiPrefix('logo', '🏔️')}**${branding.brandName}**! We are a realistic and passionate ER:LC roleplay community set in the Mountain State. Join us in delivering one of the most immersive West Virginia ER:LC Private Server experiences!*`
    )
  );

  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));

  const formatLink = (label, url) => (isValidHttpUrl(url) ? `» [${label}](${url})` : `» ${label} *(Configure in .env)*`);
  const portalUrl = isValidHttpUrl(cfg.portal.appUrl) ? `${cfg.portal.appUrl}/apply` : '';
  const websiteUrl = cfg.links.website || portalUrl;

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent([
      '🔗 ***Important Links:***',
      formatLink('Official Website', websiteUrl),
      formatLink('Tiktok', cfg.links.tiktok),
      formatLink('Youtube', cfg.links.youtube),
      formatLink('Ban Appeals', cfg.links.appeals),
    ].join('\n'))
  );

  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));

  const selectRow = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId('dash:regulations')
      .setPlaceholder('View Regulations')
      .addOptions([
        {
          label: 'Discord Regulations',
          value: 'discord',
          emoji: '💬',
          description: 'Set regulations that are to be followed by all members of the discord server.',
        },
        {
          label: 'Game Regulations',
          value: 'game',
          emoji: '🎮',
          description: 'Set in game regulations that are to be followed at all times during sessions.',
        },
      ])
  );
  container.addActionRowComponents(selectRow);

  const bottomBanner = buildBannerGallery(branding.assets.bottomBannerUrl, `${branding.brandName} Footer Banner`);
  if (bottomBanner) container.addMediaGalleryComponents(bottomBanner);

  return buildV2Payload({ containers: [container] });
}

export function buildDiscordRegulationsPayload({ ephemeral = true } = {}) {
  const branding = getBrandingConfig();
  const tag = emojiPrefix('rule', '📌');
  const container = new ContainerBuilder().setAccentColor(branding.colors.primary);

  const topBanner = buildBannerGallery(branding.assets.topBannerUrl, `${branding.brandName} Discord Regulations`);
  if (topBanner) container.addMediaGalleryComponents(topBanner);

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      `## ${emojiPrefix('shield', '📜')}${branding.brandName} — Discord Regulations`
    )
  );
  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));

  const rulesBlock1 = [
    `${tag} — **Respect**\nYou must respect all users, regardless of your liking towards them. Treat others the way you want to be treated.`,
    `${tag} — **Language**\nThe use of profanity is prohibited, including bypassing chat filter. Any derogatory language towards any user is prohibited.`,
    `${tag} — **Spamming**\nDon’t send a lot of small messages right after each other. Do not disrupt chat by spamming.`,
    `${tag} — **NSFW**\nThis is a community server and not intended to promote or share NSFW material.`,
    `${tag} — **Offensive Profiles**\nYou will be asked to change your name, bio, status or picture if our staff team deems them inappropriate.`,
  ].join('\n\n');

  const rulesBlock2 = [
    `${tag} — **Discord Server Raiding**\nRaiding or mentions of raiding are not allowed.`,
    `${tag} — **Direct & Indirect Threats**\nThreats to other users of DDoS, Death, DoX, abuse, and other malicious threats are absolutely prohibited and disallowed.`,
    `${tag} — **Staff Disrespect and Orders**\nWhen a staff member gives you an order or moderates you, you must continue to treat them with respect. Disrespect, or failure to obey staff's request will result in moderation. If you feel a staff member is being un-ethical, open a support ticket do not discuss it publicly.`,
    `${tag} — **Systems Abuse and Reactions**\nMembers are given the privilege of participating in fun games run by West Virginia Systems, and have reaction permissions. The abuse of the system with intentions to find a glitch will result in a command blacklist. The use of reactions to spell inappropriate words or inflict bad sayings under any message will result in moderation.`,
    'You can find Discord’s official TOS [here](https://discord.com/terms).',
  ].join('\n\n');

  container.addTextDisplayComponents(new TextDisplayBuilder().setContent(rulesBlock1));
  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));
  container.addTextDisplayComponents(new TextDisplayBuilder().setContent(rulesBlock2));

  const bottomBanner = buildBannerGallery(branding.assets.bottomBannerUrl, `${branding.brandName} Footer Banner`);
  if (bottomBanner) container.addMediaGalleryComponents(bottomBanner);

  return buildV2Payload({ containers: [container], ephemeral });
}

export function buildGameRegulationsPayload({ ephemeral = true } = {}) {
  const branding = getBrandingConfig();
  const tag = emojiPrefix('rule', '🎮');
  const container = new ContainerBuilder().setAccentColor(branding.colors.secondary);

  const topBanner = buildBannerGallery(branding.assets.topBannerUrl, `${branding.brandName} Game Regulations`);
  if (topBanner) container.addMediaGalleryComponents(topBanner);

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      `## ${emojiPrefix('siren', '🚔')}${branding.brandName} — ER:LC Game Regulations`
    )
  );
  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent([
      `${tag} — **Realistic Roleplay (No FailRP)**\nMaintain realistic driving, interactions, and emergency scenes at all times. Random Deathmatch (RDM), Vehicle Deathmatch (VDM), Metagaming, and Powergaming are strictly prohibited.`,
      `${tag} — **New Life Rule (NLR) & FearRP**\nUpon respawning, you must forget all details of your prior life and avoid returning to the active scene for at least 5 minutes. Value your character's life when outnumbered or at gunpoint.`,
      `${tag} — **Department Whitelisting & Liveries**\nUse only approved department vehicles, uniforms, and liveries for your assigned team. Stay in your designated department radio/voice communications while on duty.`,
      `${tag} — **Staff Orders & Active Scenes**\nDo not interrupt active staff sits or ignore in-game moderator instructions. Exploiting game mechanics, avatars, or glitches results in an immediate server ban.`,
    ].join('\n\n'))
  );

  const bottomBanner = buildBannerGallery(branding.assets.bottomBannerUrl, `${branding.brandName} Footer Banner`);
  if (bottomBanner) container.addMediaGalleryComponents(bottomBanner);

  return buildV2Payload({ containers: [container], ephemeral });
}

export function buildVerificationPanelPayload() {
  const branding = getBrandingConfig();
  const container = new ContainerBuilder().setAccentColor(0xea580c);

  const headerText = new TextDisplayBuilder().setContent(
    '## Verification\n> Link your Roblox account to unlock the rest of the server.'
  );

  if (isValidHttpUrl(branding.assets.serverLogoUrl)) {
    const headerSection = new SectionBuilder()
      .addTextDisplayComponents(headerText)
      .setThumbnailAccessory(
        new ThumbnailBuilder()
          .setURL(branding.assets.serverLogoUrl)
          .setDescription(`${branding.brandName} Logo`)
      );
    container.addSectionComponents(headerSection);
  } else {
    container.addTextDisplayComponents(headerText);
  }

  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent([
      '### How it works',
      '> **1.** Press **Sign in with Roblox** below',
      '> **2.** Enter your Roblox username',
      '> **3.** Add the generated code to your Roblox profile description',
      `> **4.** Press **Confirm** — ${branding.shortName} Systems checks instantly`,
      '',
      '-# Your server nickname is set to your Roblox username once you\'re verified.',
    ].join('\n'))
  );

  container.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('verify:start:roblox')
        .setLabel('Sign in with Roblox')
        .setEmoji('🔗')
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId('verify:start:manual')
        .setLabel('Manual verification')
        .setStyle(ButtonStyle.Secondary)
    )
  );

  const bottomBanner = buildBannerGallery(branding.assets.bottomBannerUrl, `${branding.brandName} Verification`);
  if (bottomBanner) container.addMediaGalleryComponents(bottomBanner);

  return buildV2Payload({ containers: [container] });
}

export function buildVerificationCodePromptPayload({ code, robloxUser }) {
  const branding = getBrandingConfig();
  const container = createWvrpContainer({
    title: `${emojiPrefix('check', '🔗')}Roblox Verification Step`,
    subtitle: `Linking ${robloxUser.username} (ID: ${robloxUser.id})`,
    body: [
      `Add the verification code below to your Roblox profile **About / Description**:`,
      `\`\`\`\n${code}\n\`\`\``,
      'Once saved on Roblox, click **Confirm Verification** below to finish linking, receive your Verified role, and sync your server nickname.',
    ].join('\n'),
    thumbnailUrl: robloxUser.avatarUrl,
    color: 0xea580c,
    actionRows: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('verify:confirm')
          .setLabel('Confirm Verification')
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setLabel('Open Roblox Profile')
          .setStyle(ButtonStyle.Link)
          .setURL(`https://www.roblox.com/users/${encodeURIComponent(robloxUser.id)}/profile`)
      ),
    ],
  });

  return buildV2Payload({ containers: [container], ephemeral: true });
}

export function buildMarketplacePanelPayload() {
  const branding = getBrandingConfig();
  const container = new ContainerBuilder().setAccentColor(branding.colors.primary);

  const topBanner = buildBannerGallery(branding.assets.topBannerUrl, `${branding.brandName} Marketplace`);
  if (topBanner) container.addMediaGalleryComponents(topBanner);

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      `> The **${branding.shortName} Marketplace** is your one stop destination for supporting the community while getting your name, brand, or community noticed. Here, you can purchase **paid advertisements**, sponsor exciting **giveaways**, make **donations**, purchase exclusive **memberships**, and explore a variety of other ways to get involved.`
    )
  );

  const infoSection = new SectionBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent([
        `### ${emojiPrefix('store', '🛒')}Marketplace Information`,
        `> Before purchasing from our marketplace, all customers are required to **read, understand and comply** with our **Marketplace Terms Of Service**. Please Note: **${branding.brandName} DOES NOT** sell access to in-game ER:LC content.`,
      ].join('\n'))
    )
    .setButtonAccessory(
      new ButtonBuilder()
        .setCustomId('mkt:tos')
        .setLabel('Terms Of Service')
        .setStyle(ButtonStyle.Secondary)
    );
  container.addSectionComponents(infoSection);

  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));

  container.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId('mkt:explore')
        .setPlaceholder('✨ Explore Marketplace')
        .addOptions([
          { label: 'Paid Advertisements', value: 'ads', description: 'Community & server promotion packages.' },
          { label: 'Giveaway Sponsorships', value: 'sponsorships', description: 'Sponsor official WVRP community giveaways.' },
          { label: 'Community Donations', value: 'donations', description: 'Support WVRP server infrastructure & events.' },
          { label: 'Exclusive Memberships', value: 'memberships', description: 'Supporter & VIP community perks.' },
          { label: 'In-Server Collector Items', value: 'shop_items', description: 'View live WVRP economy marketplace items.' },
        ])
    )
  );

  container.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('mkt:offers')
        .setLabel('» Limited Time Offers')
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId('mkt:queue')
        .setLabel('🛒 Marketplace Queue')
        .setStyle(ButtonStyle.Secondary)
    )
  );

  const bottomBanner = buildBannerGallery(branding.assets.bottomBannerUrl, `${branding.brandName} Footer Banner`);
  if (bottomBanner) container.addMediaGalleryComponents(bottomBanner);

  return buildV2Payload({ containers: [container] });
}

export function buildDepartmentsPanelPayload() {
  const branding = getBrandingConfig();
  const container = new ContainerBuilder().setAccentColor(branding.colors.primary);

  const topBanner = buildBannerGallery(branding.assets.topBannerUrl, `${branding.brandName} Departments`);
  if (topBanner) container.addMediaGalleryComponents(topBanner);

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      `> Explore the various Departments within **${branding.brandName}**, each offering a unique role and experience within our community. Our departments provide opportunities to get involved, serve the community, and create immersive roleplay experiences. Find your place, build your career, and become part of something bigger.`
    )
  );

  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));

  container.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('dept:info:wvsp').setLabel('West Virginia State Police').setEmoji('🚓').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('dept:info:kcso').setLabel("Kanawha County Sheriff's Office").setEmoji('⭐').setStyle(ButtonStyle.Secondary)
    )
  );
  container.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('dept:info:wvng').setLabel('West Virginia National Guard').setEmoji('🎖️').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('dept:info:doj').setLabel('Department of Justice').setEmoji('⚖️').setStyle(ButtonStyle.Secondary)
    )
  );
  container.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('dept:info:gov').setLabel('West Virginia State Government').setEmoji('🏛️').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('dept:info:cfd').setLabel('Charleston Fire Department').setEmoji('🚒').setStyle(ButtonStyle.Secondary)
    )
  );
  container.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('dept:info:wvdot').setLabel('WVDOT & Statewide Dispatch').setEmoji('🚧').setStyle(ButtonStyle.Secondary)
    )
  );

  const bottomBanner = buildBannerGallery(branding.assets.bottomBannerUrl, `${branding.brandName} Footer Banner`);
  if (bottomBanner) container.addMediaGalleryComponents(bottomBanner);

  return buildV2Payload({ containers: [container] });
}

export function buildServerTagPayload(member) {
  const branding = getBrandingConfig();
  const container = new ContainerBuilder().setAccentColor(branding.colors.primary);

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent([
      `## ${emojiPrefix('logo', '🏔️')}Thank You for Repping Us!`,
      `> Thank you <@${member.id}> for equipping our **${branding.shortName}** server tag! Showing it off helps more people find **${branding.brandName}**.`,
    ].join('\n'))
  );

  const bottomBanner = buildBannerGallery(branding.assets.bottomBannerUrl, `${branding.brandName} Footer Banner`);
  if (bottomBanner) container.addMediaGalleryComponents(bottomBanner);

  return buildV2Payload({ containers: [container] });
}

export function buildGiveawayPayload(giveaway, entryCount = 0) {
  const branding = getBrandingConfig();
  const isEnded = Boolean(giveaway.ended);
  const winners = giveaway.winners_json ? JSON.parse(giveaway.winners_json) : [];

  const lines = [
    `**Prize:** ${giveaway.prize}`,
    `**Hosted By:** <@${giveaway.host_id}>`,
    `**Winners:** \`${giveaway.winner_count}\``,
    `**Entries:** \`${entryCount}\``,
    isEnded
      ? `**Ended:** ${discordTimestamp(giveaway.ends_at, 'R')}\n**Winners Selected:** ${winners.length ? winners.map((id) => `<@${id}>`).join(', ') : '*No valid entries*'}`
      : `**Ends:** ${discordTimestamp(giveaway.ends_at, 'F')} (${discordTimestamp(giveaway.ends_at, 'R')})`,
    `**Giveaway Code:** \`${giveaway.giveaway_code}\``,
  ];

  const rows = isEnded
    ? []
    : [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId(`giveaway:enter:${giveaway.id}`)
            .setLabel(`Enter Giveaway (${entryCount})`)
            .setStyle(ButtonStyle.Primary)
        ),
      ];

  const container = createWvrpContainer({
    title: `${emojiPrefix('giveaway', '🎉')}${branding.brandName} — Giveaway`,
    body: lines.join('\n'),
    color: isEnded ? branding.colors.neutral : branding.colors.secondary,
    showLogo: true,
    actionRows: rows,
  });

  return buildV2Payload({ containers: [container] });
}

export function buildWelcomePayload(member, memberCount) {
  const branding = getBrandingConfig();
  const container = createWvrpContainer({
    title: `${emojiPrefix('logo', '🏔️')}Welcome to ${branding.brandName}!`,
    subtitle: `Member #${memberCount}`,
    body: [
      `Welcome <@${member.id}> to **${branding.brandName}**!`,
      '• Review server rules with `-regulation` or `/dashboard`.',
      '• Open a ticket via `-ticketpanel` if you need assistance.',
      '• Watch session announcements for live ER:LC roleplay.',
    ].join('\n'),
    color: branding.colors.primary,
    showTopBanner: true,
    showBottomBanner: true,
    thumbnailUrl: member.user.displayAvatarURL({ size: 256 }),
  });
  return buildV2Payload({ containers: [container] });
}

export function buildBoostPayload(member, boostCount) {
  const branding = getBrandingConfig();
  const container = createWvrpContainer({
    title: `${emojiPrefix('crown', '💎')}New Server Boost!`,
    subtitle: `${branding.brandName} • Total Boosts: ${boostCount}`,
    body: `Thank you <@${member.id}> for boosting **${branding.brandName}** and supporting our ER:LC community!`,
    color: branding.colors.secondary,
    thumbnailUrl: member.user.displayAvatarURL({ size: 256 }),
    showLogo: true,
  });
  return buildV2Payload({ containers: [container] });
}

export function buildAntiPingDirectivePayload(senderId, targetId) {
  const branding = getBrandingConfig();
  const files = [];
  let mediaUrl = branding.assets.antiPingGifUrl;
  const localGif = path.resolve(process.cwd(), branding.assets.antiPingLocalPath);

  if (!mediaUrl && fs.existsSync(localGif)) {
    files.push(new AttachmentBuilder(localGif, { name: 'anti_ping.gif' }));
    mediaUrl = 'attachment://anti_ping.gif';
  }

  const container = createWvrpContainer({
    title: `${emojiPrefix('antiPing', '🚫')}Directive & Founder Anti-Ping Notice`,
    body: `<@${senderId}>, please avoid pinging WVRP Directives or Founders (<@${targetId}>) directly.\nIf you require High Rank or Management assistance, please open a **High Rank Support** ticket.`,
    color: branding.colors.danger,
  });

  if (mediaUrl) {
    container.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder().setURL(mediaUrl).setDescription('WVRP Anti-Ping Notice')
      )
    );
  }

  return buildV2Payload({ containers: [container], files });
}

export function buildGoodbyePayload(member, memberCount) {
  const branding = getBrandingConfig();
  const container = createWvrpContainer({
    title: `${emojiPrefix('logo', '👋')}Member Departed — ${branding.shortName}`,
    subtitle: `Remaining Community Size: ${memberCount}`,
    body: `**${member.user?.tag || member.id}** (<@${member.id}>) has left **${branding.brandName}**. We hope to see them patrol the Mountain State again soon!`,
    color: branding.colors.neutral,
    thumbnailUrl: member.user?.displayAvatarURL?.({ size: 256 }) || null,
  });
  return buildV2Payload({ containers: [container] });
}

export function buildMilestonePayload({ milestoneType, value, guildName }) {
  const branding = getBrandingConfig();
  const label = milestoneType === 'boosts' ? 'Server Boosts' : 'Community Members';
  const container = createWvrpContainer({
    title: `${emojiPrefix('crown', '🎉')}${branding.brandName} Milestone Reached!`,
    subtitle: `${value.toLocaleString()} ${label}`,
    body: `**${guildName || branding.brandName}** has officially reached **${value.toLocaleString()} ${label.toLowerCase()}**! Thank you to everyone who helps make this ER:LC roleplay community thriving.`,
    color: branding.colors.secondary,
    showTopBanner: true,
    showLogo: true,
  });
  return buildV2Payload({ containers: [container] });
}

export function buildPollPayload(poll, results = { total: 0, counts: [] }) {
  const branding = getBrandingConfig();
  const options = JSON.parse(poll.options_json || '[]');
  const isClosed = Boolean(poll.closed);
  const total = results.total || 0;

  const optionLines = options.map((opt, idx) => {
    const cnt = results.counts[idx] || 0;
    const pct = total > 0 ? Math.round((cnt / total) * 100) : 0;
    const filled = Math.round(pct / 10);
    const bar = '█'.repeat(filled) + '░'.repeat(10 - filled);
    return `**${idx + 1}. ${opt}**\n\`${bar}\` \`${cnt}\` vote(s) (${pct}%)`;
  }).join('\n\n');

  const buttons = options.slice(0, 5).map((_, idx) =>
    new ButtonBuilder()
      .setCustomId(`poll:vote:${poll.id}:${idx}`)
      .setLabel(`Option ${idx + 1}`)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(isClosed)
  );

  const container = createWvrpContainer({
    title: `${emojiPrefix('siren', '📊')}${branding.brandName} — Community Poll`,
    subtitle: `Code: ${poll.poll_code} • ${isClosed ? 'CLOSED' : 'OPEN'} • Total Votes: ${total}`,
    sections: [
      {
        text: [
          `### ${poll.question}`,
          poll.ends_at
            ? (isClosed ? `**Ended:** ${discordTimestamp(poll.ends_at, 'R')}` : `**Closes:** ${discordTimestamp(poll.ends_at, 'F')} (${discordTimestamp(poll.ends_at, 'R')})`)
            : '**Duration:** Open until closed by staff',
          `**Created By:** <@${poll.creator_id}>`,
        ].join('\n'),
      },
      { dividerBefore: true, text: optionLines },
    ],
    color: isClosed ? branding.colors.neutral : branding.colors.primary,
    actionRows: buttons.length ? [new ActionRowBuilder().addComponents(buttons)] : [],
    showLogo: true,
  });
  return buildV2Payload({ containers: [container] });
}

export function buildSuggestionPayload(suggestion, counts = { up: 0, down: 0 }) {
  const branding = getBrandingConfig();
  const statusColors = {
    open: branding.colors.primary,
    under_review: branding.colors.warning,
    approved: branding.colors.success,
    implemented: branding.colors.success,
    denied: branding.colors.danger,
  };
  const net = (counts.up || 0) - (counts.down || 0);
  const lines = [
    `### ${suggestion.title}`,
    suggestion.content,
    '',
    `**Submitted By:** <@${suggestion.author_id}> • **Status:** \`${suggestion.status.toUpperCase()}\``,
    `**Community Score:** \`${net >= 0 ? `+${net}` : net}\` (👍 ${counts.up || 0} / 👎 ${counts.down || 0})`,
  ];
  if (suggestion.reviewed_by) {
    lines.push(`**Reviewed By:** <@${suggestion.reviewed_by}>${suggestion.staff_reason ? ` — ${suggestion.staff_reason}` : ''}`);
  }

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`suggest:vote:${suggestion.id}:up`).setLabel(`Upvote (${counts.up || 0})`).setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`suggest:vote:${suggestion.id}:down`).setLabel(`Downvote (${counts.down || 0})`).setStyle(ButtonStyle.Danger)
  );

  const container = createWvrpContainer({
    title: `${emojiPrefix('logo', '💡')}${branding.brandName} — Community Suggestion`,
    subtitle: `Code: ${suggestion.suggestion_code}`,
    body: lines.join('\n'),
    color: statusColors[suggestion.status] ?? branding.colors.primary,
    actionRows: [row],
    showLogo: true,
  });
  return buildV2Payload({ containers: [container] });
}

export function buildSuggestionDecisionDmPayload(suggestion) {
  const branding = getBrandingConfig();
  const approved = suggestion.status === 'approved' || suggestion.status === 'implemented';
  const container = createWvrpContainer({
    title: `${branding.brandName} — Suggestion Update (${suggestion.suggestion_code})`,
    subtitle: `Status: ${suggestion.status.toUpperCase()}`,
    body: [
      `Your community suggestion **${suggestion.title}** (\`${suggestion.suggestion_code}\`) has been reviewed.`,
      `**New Status:** \`${suggestion.status.toUpperCase()}\``,
      suggestion.reviewed_by ? `**Reviewed By:** <@${suggestion.reviewed_by}>` : null,
      suggestion.staff_reason ? `**Staff Notes:** ${suggestion.staff_reason}` : null,
    ].filter(Boolean).join('\n'),
    color: approved ? branding.colors.success : suggestion.status === 'denied' ? branding.colors.danger : branding.colors.warning,
    showLogo: true,
  });
  return buildV2Payload({ containers: [container] });
}

export function buildAnnouncementPayload({ title, content, authorId, pingRoleId = null }) {
  const branding = getBrandingConfig();
  const sections = [{ text: content }];
  if (pingRoleId) {
    sections.push({ dividerBefore: true, text: `**Notification Ping:** <@&${pingRoleId}>` });
  }
  const container = createWvrpContainer({
    title: `${emojiPrefix('siren', '📢')}${title}`,
    subtitle: `${branding.brandName} Official Announcement • Posted by <@${authorId}>`,
    sections,
    color: branding.colors.secondary,
    showTopBanner: true,
    showBottomBanner: true,
    showLogo: true,
  });
  const payload = buildV2Payload({ containers: [container] });
  if (pingRoleId) {
    payload.allowedMentions = { roles: [pingRoleId] };
  }
  return payload;
}

export function buildCommunityStatsPayload(stats, guildName = 'West Virginia Roleplay') {
  const branding = getBrandingConfig();
  const milestoneText = stats.milestones.length > 0
    ? stats.milestones.slice(0, 5).map((m) => `• **${m.milestone_value.toLocaleString()}** ${m.milestone_type} (${discordTimestamp(m.sent_at, 'd')})`).join('\n')
    : '*No milestones recorded yet.*';
  const container = createWvrpContainer({
    title: `${emojiPrefix('crown', '📈')}${guildName} — Community Engagement Stats`,
    subtitle: `${branding.brandName} Activity Overview`,
    sections: [
      {
        text: [
          `• **Open Polls:** \`${stats.pollsOpen}\` (\`${stats.pollVotes}\` total poll votes)`,
          `• **Community Suggestions:** \`${stats.suggestionsTotal}\` total (\`${stats.suggestionsOpen}\` open • \`${stats.suggestionsApproved}\` approved/implemented)`,
          `• **Active Giveaways:** \`${stats.giveawaysActive}\``,
          `• **Scheduled Announcements Queued:** \`${stats.pendingAnnouncements}\``,
          `• **Tracked Community Hours:** \`${stats.totalTrackedHours.toLocaleString()}h\``,
        ].join('\n'),
      },
      { dividerBefore: true, text: `### Recent Milestones\n${milestoneText}` },
    ],
    color: branding.colors.primary,
    showLogo: true,
  });
  return buildV2Payload({ containers: [container], ephemeral: true });
}

export function buildCommunityConfigPayload(cfg) {
  const branding = getBrandingConfig();
  const flag = (v) => (v ? 'Enabled' : 'Disabled');
  const container = createWvrpContainer({
    title: `${emojiPrefix('shield', '⚙️')}${branding.brandName} — Community Engagement Config`,
    subtitle: 'Management Configuration',
    body: [
      `• **Welcome Messages:** \`${flag(cfg.welcome_enabled)}\``,
      `• **Goodbye Messages:** \`${flag(cfg.goodbye_enabled)}\``,
      `• **Boost Thank-Yous:** \`${flag(cfg.boost_enabled)}\``,
      `• **Server Tag Repping:** \`${flag(cfg.tag_enabled)}\``,
      `• **Deduplicated Milestones:** \`${flag(cfg.milestones_enabled)}\``,
      `• **Announcements Channel Override:** ${cfg.announcements_channel_id ? `<#${cfg.announcements_channel_id}>` : '*Default env*'}`,
      `• **Suggestions Channel Override:** ${cfg.suggestions_channel_id ? `<#${cfg.suggestions_channel_id}>` : '*Default env*'}`,
      `• **Polls Channel Override:** ${cfg.polls_channel_id ? `<#${cfg.polls_channel_id}>` : '*Default env*'}`,
      `• **Goodbye Channel Override:** ${cfg.goodbye_channel_id ? `<#${cfg.goodbye_channel_id}>` : '*Default env*'}`,
    ].join('\n'),
    color: branding.colors.primary,
  });
  return buildV2Payload({ containers: [container], ephemeral: true });
}
