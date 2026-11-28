import crypto from 'node:crypto';
import { economyRepo } from '../../database/repositories/economyRepo.js';
import { getConfig } from '../../config/index.js';

export const economyService = {
  claimDaily(guildId, userId) {
    const acc = economyRepo.getAccount(guildId, userId);
    const cooldownMs = 86400000;
    const elapsed = Date.now() - (acc.last_daily_at || 0);
    if (elapsed < cooldownMs) {
      return { ok: false, remainingMs: cooldownMs - elapsed };
    }
    const reward = getConfig().economy.dailyAmount;
    const updated = economyRepo.adjustCash(guildId, userId, reward, 'daily', 'Daily WVRP reward');
    economyRepo.updateCooldown(guildId, userId, 'last_daily_at');
    return { ok: true, reward, account: updated };
  },

  work(guildId, userId) {
    const acc = economyRepo.getAccount(guildId, userId);
    const cooldownMs = 1800000; // 30 minutes
    const elapsed = Date.now() - (acc.last_work_at || 0);
    if (elapsed < cooldownMs) {
      return { ok: false, remainingMs: cooldownMs - elapsed };
    }
    const cfg = getConfig().economy;
    const reward = crypto.randomInt(cfg.workMin, cfg.workMax + 1);
    const jobs = [
      'patrolled I-79 as a State Trooper',
      'responded to a Charleston fire call',
      'dispatched 911 units across Kanawha County',
      'cleared a highway incident with WVDOT',
      'completed a mountain rescue shift',
    ];
    const job = jobs[crypto.randomInt(0, jobs.length)];
    const updated = economyRepo.adjustCash(guildId, userId, reward, 'work', `Work: ${job}`);
    economyRepo.updateCooldown(guildId, userId, 'last_work_at');
    return { ok: true, reward, job, account: updated };
  },

  async fetchRealCryptoMarket(coinIds = ['bitcoin', 'ethereum', 'solana']) {
    if (!getConfig().economy.cryptoApiEnabled) {
      return { ok: false, error: 'Live crypto market integration is disabled in configuration.' };
    }
    try {
      const ids = coinIds.map((c) => encodeURIComponent(c.toLowerCase())).join(',');
      const res = await fetch(`https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=usd&include_24hr_change=true`);
      if (!res.ok) {
        return { ok: false, error: `Market data unavailable (CoinGecko HTTP ${res.status}).` };
      }
      const data = await res.json();
      return { ok: true, prices: data, retrievedAt: Date.now() };
    } catch (err) {
      return { ok: false, error: `Market data provider unreachable: ${err.message}` };
    }
  },
};
