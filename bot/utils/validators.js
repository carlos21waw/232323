export function isValidDiscordId(value) {
  return typeof value === 'string' && /^\d{15,22}$/.test(value.trim());
}

export function extractDiscordId(input) {
  if (!input || typeof input !== 'string') return null;
  const match = input.trim().match(/^<@!?(\d{15,22})>$|^(\d{15,22})$/);
  return match ? (match[1] || match[2]) : null;
}

export function isValidHttpUrl(value) {
  if (!value || typeof value !== 'string') return false;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function sanitizeChannelSlug(name) {
  return String(name || 'ticket')
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 90) || 'ticket';
}

export function clampInt(val, min, max, fallback) {
  const num = Number.parseInt(String(val), 10);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}
