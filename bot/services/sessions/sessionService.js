import { communityRepo } from '../../database/repositories/communityRepo.js';
import { getChannelsConfig } from '../../config/channels.js';

export const sessionService = {
  createSession({
    guildId,
    hostId,
    status,
    notes = null,
    votesRequired = 5,
    serverName = null,
    joinKey = null,
    peakPlayers = 0,
    peakQueue = 0,
  }) {
    const channelId = getChannelsConfig().sessionAnnouncements;
    if (status === 'shutdown') {
      communityRepo.endActiveSession(guildId);
    }
    return communityRepo.createSession({
      guildId,
      hostId,
      status,
      channelId,
      notes,
      votesRequired,
      serverName,
      joinKey,
      peakPlayers,
      peakQueue,
    });
  },

  toggleVote(sessionId, userId) {
    return communityRepo.toggleSessionVote(sessionId, userId);
  },

  getSession(sessionId) {
    return communityRepo.getSession(sessionId);
  },

  getActiveSession(guildId) {
    return communityRepo.getActiveSession(guildId);
  },

  updateSessionMetrics(sessionId, metrics) {
    return communityRepo.updateSessionMetrics(sessionId, metrics);
  },

  syncStaffAttendance(sessionId, guildId, staffPlayers, robloxMappings) {
    return communityRepo.syncSessionStaffAttendance(sessionId, guildId, staffPlayers, robloxMappings);
  },

  listHistory(guildId, limit = 15) {
    return communityRepo.listSessionHistory(guildId, limit);
  },

  getStats(guildId, days = 30) {
    return communityRepo.getSessionStats(guildId, days);
  },

  listAttendance(sessionId) {
    return communityRepo.listSessionAttendance(sessionId);
  },
};
