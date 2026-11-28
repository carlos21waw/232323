const SECRET_ENV_KEYS = [
  'DISCORD_TOKEN',
  'DISCORD_CLIENT_SECRET',
  'SESSION_SECRET',
  'ERLC_API_KEY',
  'GROQ_API_KEY',
  'SAPLING_API_KEY',
  'BLOXLINK_API_KEY',
  'ROBLOX_OPEN_CLOUD_KEY',
  'COOKIE_API_KEY',
];

const SECRET_OBJ_KEYS = [
  'token',
  'apikey',
  'api_key',
  'authorization',
  'secret',
  'password',
  'server-key',
  'access_token',
  'refresh_token',
  'bot_token',
];

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function redactString(input) {
  let out = String(input ?? '');

  for (const envKey of SECRET_ENV_KEYS) {
    const val = process.env[envKey]?.trim();
    if (val && val.length >= 6) {
      out = out.replace(new RegExp(escapeRegExp(val), 'g'), `[REDACTED:${envKey}]`);
    }
  }

  return out
    .replace(/(Bot\s+|Bearer\s+)[A-Za-z0-9._\-+/=]{10,}/gi, '$1[REDACTED]')
    .replace(/(gsk_|sk-|sap_|rblx_)[A-Za-z0-9_\-]{8,}/gi, '[REDACTED_KEY]')
    .replace(/[A-Za-z0-9_-]{22,}\.[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{20,}/g, '[REDACTED_TOKEN]');
}

export function redactSecrets(value, depth = 0) {
  if (value === null || value === undefined) return value;
  if (depth > 6) return '[TRUNCATED]';
  if (typeof value === 'string') return redactString(value);
  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactString(value.message),
      stack: value.stack ? redactString(value.stack) : undefined,
    };
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactSecrets(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (SECRET_OBJ_KEYS.some((sk) => k.toLowerCase().includes(sk))) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactSecrets(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}
