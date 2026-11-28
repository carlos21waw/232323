import dotenv from 'dotenv';
import path from 'node:path';
import { getBrandingConfig } from './branding.js';
import { getRolesConfig } from './roles.js';
import { getChannelsConfig } from './channels.js';
import { getPermissionsConfig } from './permissions.js';
import { getErlcConfig } from './erlc.js';

dotenv.config({ quiet: true });

export function getConfig() {
  const port = Number.parseInt(process.env.PORT || '3000', 10);
  return {
    env: process.env.NODE_ENV || 'production',
    logLevel: process.env.LOG_LEVEL || 'info',
    discord: {
      token: process.env.DISCORD_TOKEN?.trim() || '',
      clientId: process.env.DISCORD_CLIENT_ID?.trim() || '',
      guildId: process.env.DISCORD_GUILD_ID?.trim() || '',
      prefix: process.env.BOT_PREFIX?.trim() || '-',
      clientSecret: process.env.DISCORD_CLIENT_SECRET?.trim() || '',
      redirectUri: process.env.DISCORD_REDIRECT_URI?.trim() || `http://localhost:${Number.isFinite(port) ? port : 3000}/auth/discord/callback`,
    },
    database: {
      path: path.resolve(process.cwd(), process.env.DATABASE_PATH?.trim() || './data/database/wvrp.db'),
      backupRetentionDays: Number.parseInt(process.env.DB_BACKUP_RETENTION_DAYS || '14', 10) || 14,
      backupIntervalMinutes: Number.parseInt(process.env.DB_BACKUP_INTERVAL_MINUTES || '360', 10) || 360,
    },
    portal: {
      port: Number.isFinite(port) ? port : 3000,
      appUrl: (process.env.APP_URL?.trim() || `http://localhost:${Number.isFinite(port) ? port : 3000}`).replace(/\/+$/, ''),
      sessionSecret: process.env.SESSION_SECRET?.trim() || '',
    },
    groq: {
      apiKey: process.env.GROQ_API_KEY?.trim() || '',
      model: process.env.GROQ_MODEL?.trim() || 'llama-3.3-70b-versatile',
      enabled: String(process.env.GROQ_ENABLED ?? 'true').toLowerCase() !== 'false',
      cooldownMs: Number.parseInt(process.env.GROQ_COOLDOWN_MS || '5000', 10) || 5000,
    },
    sapling: {
      apiKey: process.env.SAPLING_API_KEY?.trim() || '',
      enabled: String(process.env.SAPLING_ENABLED ?? 'true').toLowerCase() !== 'false',
    },
    roblox: {
      bloxlinkApiKey: process.env.BLOXLINK_API_KEY?.trim() || '',
      groupId: process.env.ROBLOX_GROUP_ID?.trim() || '',
      openCloudKey: process.env.ROBLOX_OPEN_CLOUD_KEY?.trim() || '',
    },
    economy: {
      currencyName: process.env.ECONOMY_CURRENCY_NAME?.trim() || 'Mountaineer Bucks',
      currencySymbol: process.env.ECONOMY_CURRENCY_SYMBOL?.trim() || '$',
      dailyAmount: Number.parseInt(process.env.ECONOMY_DAILY_AMOUNT || '500', 10) || 500,
      workMin: Number.parseInt(process.env.ECONOMY_WORK_MIN || '120', 10) || 120,
      workMax: Number.parseInt(process.env.ECONOMY_WORK_MAX || '350', 10) || 350,
      cryptoApiEnabled: String(process.env.CRYPTO_API_ENABLED ?? 'true').toLowerCase() !== 'false',
    },
    cookieApi: {
      url: (process.env.COOKIE_API_URL?.trim() || 'https://api.cookie-api.com').replace(/\/+$/, ''),
      apiKey: process.env.COOKIE_API_KEY?.trim() || '',
    },
    links: {
      website: process.env.WVRP_WEBSITE_URL?.trim() || '',
      tiktok: process.env.WVRP_TIKTOK_URL?.trim() || '',
      youtube: process.env.WVRP_YOUTUBE_URL?.trim() || '',
      appeals: process.env.WVRP_APPEALS_URL?.trim() || '',
    },
    erlcPublic: {
      joinCode: process.env.WVRP_ERLC_JOIN_CODE?.trim() || '',
      serverOwner: process.env.WVRP_ERLC_SERVER_OWNER?.trim() || '',
    },
    branding: getBrandingConfig(),
    roles: getRolesConfig(),
    channels: getChannelsConfig(),
    permissions: getPermissionsConfig(),
    erlc: getErlcConfig(),
  };
}
