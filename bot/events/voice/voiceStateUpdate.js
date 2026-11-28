import { Events } from 'discord.js';
import { communityRepo } from '../../database/repositories/communityRepo.js';

const activeVoiceJoins = new Map();

export default {
  name: Events.VoiceStateUpdate,
  async execute(_client, oldState, newState) {
    const guildId = newState.guild?.id || oldState.guild?.id;
    const userId = newState.id || oldState.id;
    if (!guildId || !userId) return;
    const key = `${guildId}:${userId}`;

    if (!oldState.channelId && newState.channelId) {
      activeVoiceJoins.set(key, Date.now());
    } else if (oldState.channelId && !newState.channelId) {
      const joinedAt = activeVoiceJoins.get(key);
      activeVoiceJoins.delete(key);
      if (joinedAt) {
        const seconds = Math.floor((Date.now() - joinedAt) / 1000);
        if (seconds > 5 && seconds < 86400) {
          communityRepo.addPlaytime(guildId, userId, seconds, 'voice_seconds');
        }
      }
    }
  },
};
