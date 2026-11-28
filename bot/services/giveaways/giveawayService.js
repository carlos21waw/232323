import crypto from 'node:crypto';
import { communityRepo } from '../../database/repositories/communityRepo.js';

export const giveawayService = {
  create({ guildId, channelId, hostId, prize, winnerCount, durationMs }) {
    const giveawayCode = `GW-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    return communityRepo.createGiveaway({
      giveawayCode,
      guildId,
      channelId,
      hostId,
      prize,
      winnerCount,
      endsAt: Date.now() + durationMs,
    });
  },

  pickWinners(entries, count) {
    const pool = [...entries];
    const winners = [];
    const target = Math.min(count, pool.length);
    for (let i = 0; i < target; i++) {
      const idx = crypto.randomInt(0, pool.length);
      winners.push(pool.splice(idx, 1)[0]);
    }
    return winners;
  },

  endGiveaway(giveaway) {
    const entries = communityRepo.getGiveawayEntries(giveaway.id);
    const winners = this.pickWinners(entries, giveaway.winner_count);
    communityRepo.markGiveawayEnded(giveaway.id, winners);
    return { winners, entryCount: entries.length };
  },

  rerollGiveaway(giveaway) {
    const entries = communityRepo.getGiveawayEntries(giveaway.id);
    const winners = this.pickWinners(entries, giveaway.winner_count);
    communityRepo.markGiveawayEnded(giveaway.id, winners);
    return { winners, entryCount: entries.length };
  },
};
