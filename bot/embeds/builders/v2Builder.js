import {
  ContainerBuilder,
  TextDisplayBuilder,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  ThumbnailBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
} from 'discord.js';
import { getBrandingConfig, emojiPrefix } from '../../config/branding.js';
import { isValidHttpUrl } from '../../utils/validators.js';
import { discordTimestamp } from '../../utils/formatters.js';

export function buildBannerGallery(url, description = 'West Virginia Roleplay') {
  if (!isValidHttpUrl(url)) return null;
  return new MediaGalleryBuilder().addItems(
    new MediaGalleryItemBuilder().setURL(url).setDescription(description)
  );
}

export function createWvrpContainer({
  title = null,
  subtitle = null,
  body = null,
  color = null,
  showTopBanner = false,
  showBottomBanner = false,
  showLogo = false,
  thumbnailUrl = null,
  footer = null,
  timestamp = true,
  sections = [],
  actionRows = [],
  files = [],
} = {}) {
  const branding = getBrandingConfig();
  const container = new ContainerBuilder()
    .setAccentColor(color ?? branding.colors.primary);

  if (showTopBanner && isValidHttpUrl(branding.assets.topBannerUrl)) {
    const gallery = buildBannerGallery(branding.assets.topBannerUrl, `${branding.brandName} Top Banner`);
    if (gallery) container.addMediaGalleryComponents(gallery);
  }

  const effectiveThumb = isValidHttpUrl(thumbnailUrl)
    ? thumbnailUrl
    : (showLogo && isValidHttpUrl(branding.assets.serverLogoUrl) ? branding.assets.serverLogoUrl : null);

  if (title || subtitle || body) {
    const headerLines = [];
    if (title) headerLines.push(`## ${title}`);
    if (subtitle) headerLines.push(`-# ${subtitle}`);
    if (body) headerLines.push(body);
    const textContent = headerLines.join('\n').slice(0, 3900);

    if (effectiveThumb) {
      const section = new SectionBuilder()
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(textContent))
        .setThumbnailAccessory(new ThumbnailBuilder().setURL(effectiveThumb).setDescription(branding.brandName));
      container.addSectionComponents(section);
    } else {
      container.addTextDisplayComponents(new TextDisplayBuilder().setContent(textContent));
    }
  }

  for (const sec of sections) {
    if (!sec) continue;
    if (sec.dividerBefore) {
      container.addSeparatorComponents(
        new SeparatorBuilder().setDivider(true).setSpacing(sec.spacing || SeparatorSpacingSize.Small)
      );
    }
    if (sec.button || sec.thumbnailUrl) {
      const s = new SectionBuilder();
      const texts = Array.isArray(sec.texts) ? sec.texts : [sec.text].filter(Boolean);
      for (const t of texts.slice(0, 3)) {
        s.addTextDisplayComponents(new TextDisplayBuilder().setContent(String(t).slice(0, 3900)));
      }
      if (sec.button) s.setButtonAccessory(sec.button);
      else if (isValidHttpUrl(sec.thumbnailUrl)) {
        s.setThumbnailAccessory(new ThumbnailBuilder().setURL(sec.thumbnailUrl));
      }
      container.addSectionComponents(s);
    } else if (sec.text) {
      container.addTextDisplayComponents(new TextDisplayBuilder().setContent(String(sec.text).slice(0, 3900)));
    }
  }

  for (const row of actionRows) {
    if (row) container.addActionRowComponents(row);
  }

  for (const file of files) {
    if (file) container.addFileComponents(file);
  }

  if (showBottomBanner && isValidHttpUrl(branding.assets.bottomBannerUrl)) {
    const gallery = buildBannerGallery(branding.assets.bottomBannerUrl, `${branding.brandName} Bottom Banner`);
    if (gallery) container.addMediaGalleryComponents(gallery);
  }

  const footerLine = footer || branding.footerText;
  const tsPart = timestamp ? ` • ${discordTimestamp(Date.now(), 'R')}` : '';
  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));
  container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`-# ${footerLine}${tsPart}`));

  return container;
}

export function buildV2Payload({ containers = [], extraRows = [], files = [], ephemeral = false } = {}) {
  const flags = ephemeral
    ? MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral
    : MessageFlags.IsComponentsV2;

  const payload = {
    components: [...containers, ...extraRows],
    flags,
  };
  if (files.length > 0) payload.files = files;
  return payload;
}

export function statusPayload({ type = 'info', title, message, ephemeral = false, actionRows = [] }) {
  const branding = getBrandingConfig();
  const colorMap = {
    success: branding.colors.success,
    error: branding.colors.danger,
    warning: branding.colors.warning,
    info: branding.colors.primary,
  };
  const prefixMap = {
    success: emojiPrefix('check', '✅'),
    error: emojiPrefix('cross', '❌'),
    warning: emojiPrefix('warn', '⚠️'),
    info: emojiPrefix('logo', 'ℹ️'),
  };
  const container = createWvrpContainer({
    title: `${prefixMap[type] || ''}${title}`,
    body: message,
    color: colorMap[type] ?? branding.colors.primary,
    actionRows,
  });
  return buildV2Payload({ containers: [container], ephemeral });
}
