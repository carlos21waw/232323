function parseColor(hex, fallback) {
  if (!hex || typeof hex !== 'string') return fallback;
  const cleaned = hex.trim().replace(/^#/, '');
  const parsed = Number.parseInt(cleaned, 16);
  return Number.isNaN(parsed) ? fallback : parsed;
}

export function getBrandingConfig() {
  const brandName = process.env.BRAND_NAME || 'West Virginia Roleplay';
  const shortName = process.env.BRAND_SHORT_NAME || 'WVRP';

  return {
    brandName,
    shortName,
    footerText: process.env.BRAND_FOOTER_TEXT || `${brandName} • Official Management System`,
    colors: {
      primary: parseColor(process.env.BRAND_PRIMARY_COLOR, 0x1e3a8a),
      secondary: parseColor(process.env.BRAND_SECONDARY_COLOR, 0xd97706),
      success: parseColor(process.env.BRAND_SUCCESS_COLOR, 0x16a34a),
      warning: parseColor(process.env.BRAND_WARNING_COLOR, 0xeab308),
      danger: parseColor(process.env.BRAND_DANGER_COLOR, 0xdc2626),
      neutral: 0x334155,
    },
    assets: {
      topBannerUrl: process.env.BRAND_TOP_BANNER_URL?.trim() || null,
      bottomBannerUrl: process.env.BRAND_BOTTOM_BANNER_URL?.trim() || null,
      serverLogoUrl: process.env.BRAND_SERVER_LOGO_URL?.trim() || null,
      antiPingGifUrl: process.env.BRAND_ANTI_PING_GIF_URL?.trim() || null,
      antiPingLocalPath: 'public/assets/anti_ping.gif',
    },
    emojis: {
      logo: process.env.EMOJI_LOGO?.trim() || '',
      shield: process.env.EMOJI_SHIELD?.trim() || '',
      ticket: process.env.EMOJI_TICKET?.trim() || '',
      application: process.env.EMOJI_APPLICATION?.trim() || '',
      erlc: process.env.EMOJI_ERLC?.trim() || '',
      watchdog: process.env.EMOJI_WATCHDOG?.trim() || '',
      ai: process.env.EMOJI_AI?.trim() || '',
      check: process.env.EMOJI_CHECK?.trim() || '',
      cross: process.env.EMOJI_CROSS?.trim() || '',
      warn: process.env.EMOJI_WARN?.trim() || '',
      crown: process.env.EMOJI_CROWN?.trim() || '',
      siren: process.env.EMOJI_SIREN?.trim() || '',
      coin: process.env.EMOJI_COIN?.trim() || '',
      giveaway: process.env.EMOJI_GIVEAWAY?.trim() || '',
      antiPing: process.env.EMOJI_ANTIPING?.trim() || '',
      rule: process.env.EMOJI_RULE?.trim() || '',
      userCard: process.env.EMOJI_USER_CARD?.trim() || '',
      infraction: process.env.EMOJI_INFRACTION?.trim() || '',
      reason: process.env.EMOJI_REASON?.trim() || '',
      rank: process.env.EMOJI_RANK?.trim() || '',
      clock: process.env.EMOJI_CLOCK?.trim() || '',
      hourglass: process.env.EMOJI_HOURGLASS?.trim() || '',
      people: process.env.EMOJI_PEOPLE?.trim() || '',
      bell: process.env.EMOJI_BELL?.trim() || '',
      store: process.env.EMOJI_STORE?.trim() || '',
      calendar: process.env.EMOJI_CALENDAR?.trim() || '',
      bullet: process.env.EMOJI_BULLET?.trim() || '',
    },
    panels: {
      showTopBannerByDefault: true,
      showBottomBannerByDefault: true,
      showLogoThumbnailByDefault: true,
    },
  };
}

export function emojiPrefix(key, fallback = '') {
  const { emojis } = getBrandingConfig();
  const value = emojis[key];
  if (value) return `${value} `;
  return fallback ? `${fallback} ` : '';
}
