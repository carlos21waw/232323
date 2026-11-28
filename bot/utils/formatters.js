export function formatDuration(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '0s';
  const totalSec = Math.floor(ms / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const parts = [];
  if (days) parts.push(`${days}d`);
  if (hours) parts.push(`${hours}h`);
  if (minutes) parts.push(`${minutes}m`);
  if (seconds || parts.length === 0) parts.push(`${seconds}s`);
  return parts.join(' ');
}

export function parseDurationMs(input) {
  if (!input) return null;
  if (typeof input === 'number' && Number.isFinite(input) && input > 0) return input * 1000;
  const str = String(input).trim().toLowerCase();
  const match = str.match(/^(\d+(?:\.\d+)?)\s*(s|sec|secs|m|min|mins|h|hr|hrs|d|day|days)?$/);
  if (!match) return null;
  const num = Number.parseFloat(match[1]);
  const unit = match[2] || 'm';
  const multipliers = {
    s: 1000, sec: 1000, secs: 1000,
    m: 60000, min: 60000, mins: 60000,
    h: 3600000, hr: 3600000, hrs: 3600000,
    d: 86400000, day: 86400000, days: 86400000,
  };
  return Math.round(num * (multipliers[unit] || 60000));
}

export function discordTimestamp(dateOrMs, style = 'f') {
  const ms = dateOrMs instanceof Date ? dateOrMs.getTime() : Number(dateOrMs);
  const sec = Math.floor((Number.isFinite(ms) ? ms : Date.now()) / 1000);
  return `<t:${sec}:${style}>`;
}

export function formatCurrency(amount, symbol = '$') {
  const num = Number(amount) || 0;
  return `${symbol}${num.toLocaleString('en-US')}`;
}

export function truncate(str, max = 1000) {
  if (!str) return '';
  const s = String(str);
  return s.length <= max ? s : `${s.slice(0, max - 3)}...`;
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
