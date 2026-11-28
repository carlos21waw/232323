import crypto from 'node:crypto';
import { engagementRepo } from '../../database/repositories/engagementRepo.js';
import { getChannelsConfig } from '../../config/channels.js';
import { auditService } from '../logging/auditService.js';
import { dmService } from '../notifications/dmService.js';
import {
  buildPollPayload,
  buildSuggestionPayload,
  buildAnnouncementPayload,
  buildMilestonePayload,
  buildSuggestionDecisionDmPayload,
} from '../../embeds/panels/communityPanels.js';

const MEMBER_MILESTONES = [50, 100, 250, 500, 1000, 2500, 5000, 10000];
const BOOST_MILESTONES = [2, 7, 14, 25, 50];

export const engagementService = {
  async checkAndSendMilestone({ client, guild, milestoneType, currentValue, channelId = null }) {
    const cfg = engagementRepo.getConfig(guild.id);
    if (!cfg.milestones_enabled) return { sent: false, reason: 'disabled' };

    const thresholds = milestoneType === 'boosts' ? BOOST_MILESTONES : MEMBER_MILESTONES;
    if (!thresholds.includes(Number(currentValue))) {
      return { sent: false, reason: 'not_milestone' };
    }

    const inserted = engagementRepo.recordMilestoneIfNew(guild.id, milestoneType, Number(currentValue));
    if (!inserted) {
      return { sent: false, reason: 'already_sent' };
    }

    const channels = getChannelsConfig();
    const targetChId = channelId || (milestoneType === 'boosts' ? channels.boost : channels.welcome) || cfg.announcements_channel_id || channels.announcements;
    if (!targetChId || !client?.channels?.fetch) return { sent: false, reason: 'no_channel' };

    const ch = await client.channels.fetch(targetChId).catch(() => null);
    if (!ch?.isTextBased()) return { sent: false, reason: 'channel_unavailable' };

    await ch.send(buildMilestonePayload({
      milestoneType,
      value: Number(currentValue),
      guildName: guild.name,
    })).catch(() => null);

    return { sent: true, value: Number(currentValue) };
  },

  async createAndPostPoll({ client, guildId, channelId, creatorId, question, options, durationMs = null }) {
    const cleanOptions = options.map((o) => String(o).trim()).filter(Boolean).slice(0, 5);
    if (cleanOptions.length < 2) {
      return { ok: false, error: 'Polls require between 2 and 5 options.' };
    }

    const pollCode = `POL-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const endsAt = durationMs ? Date.now() + durationMs : null;
    const poll = engagementRepo.createPoll({
      pollCode,
      guildId,
      channelId,
      creatorId,
      question,
      options: cleanOptions,
      endsAt,
    });

    if (client?.channels?.fetch) {
      const ch = await client.channels.fetch(channelId).catch(() => null);
      if (ch?.isTextBased()) {
        const sent = await ch.send(buildPollPayload(poll, { total: 0, counts: cleanOptions.map(() => 0) })).catch(() => null);
        if (sent) engagementRepo.attachPollMessage(poll.id, sent.id);
      }
      await auditService.log(client, {
        guildId,
        actorId: creatorId,
        action: 'poll_created',
        targetId: pollCode,
        details: { question, optionCount: cleanOptions.length, endsAt },
        channelOverrideId: getChannelsConfig().auditLogs,
      });
    }

    return { ok: true, poll: engagementRepo.getPollById(poll.id) };
  },

  async submitSuggestion({ client, guildId, channelId, authorId, title, content }) {
    const suggestionCode = `SUG-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const sug = engagementRepo.createSuggestion({
      suggestionCode,
      guildId,
      channelId,
      authorId,
      title: String(title).trim().slice(0, 140),
      content: String(content).trim().slice(0, 1500),
    });

    if (client?.channels?.fetch) {
      const ch = await client.channels.fetch(channelId).catch(() => null);
      if (ch?.isTextBased()) {
        const sent = await ch.send(buildSuggestionPayload(sug, { up: 0, down: 0 })).catch(() => null);
        if (sent) engagementRepo.attachSuggestionMessage(sug.id, sent.id);
      }
      await auditService.log(client, {
        guildId,
        actorId: authorId,
        action: 'suggestion_submitted',
        targetId: suggestionCode,
        details: { title: sug.title },
        channelOverrideId: getChannelsConfig().auditLogs,
      });
    }

    return { ok: true, suggestion: engagementRepo.getSuggestionById(sug.id) };
  },

  async reviewSuggestion({ client, guildId, code, reviewerUser, status, reason = null }) {
    const sug = engagementRepo.getSuggestionByCode(guildId, code);
    if (!sug) return { ok: false, error: `Suggestion \`${code}\` not found.` };

    const updated = engagementRepo.updateSuggestionStatus(sug.id, status, reviewerUser.id, reason);
    const counts = engagementRepo.getSuggestionCounts(sug.id);

    if (client?.channels?.fetch && updated.channel_id && updated.message_id) {
      const ch = await client.channels.fetch(updated.channel_id).catch(() => null);
      const msg = ch?.isTextBased() ? await ch.messages.fetch(updated.message_id).catch(() => null) : null;
      if (msg) {
        await msg.edit(buildSuggestionPayload(updated, counts)).catch(() => null);
      }
    }

    if (client) {
      await dmService.sendTrackedDm({
        client,
        guildId,
        userId: updated.author_id,
        actorId: reviewerUser.id,
        eventType: 'suggestion_reviewed',
        referenceCode: updated.suggestion_code,
        dedupeKey: `suggestion_${status}:${updated.suggestion_code}`,
        payload: buildSuggestionDecisionDmPayload(updated),
        failLogChannelId: getChannelsConfig().auditLogs,
      });
    }

    return { ok: true, suggestion: updated };
  },

  async publishAnnouncement({ client, guildId, channelId, authorId, title, content, pingRoleId = null }) {
    const ch = await client.channels.fetch(channelId).catch(() => null);
    if (!ch?.isTextBased()) return { ok: false, error: 'Target announcement channel could not be reached.' };

    const payload = buildAnnouncementPayload({ title, content, authorId, pingRoleId });
    const sent = await ch.send(payload).catch(() => null);
    if (!sent) return { ok: false, error: 'Failed to send announcement to channel.' };

    await auditService.log(client, {
      guildId,
      actorId: authorId,
      action: 'announcement_published',
      targetId: channelId,
      details: { title, pingRoleId },
      channelOverrideId: getChannelsConfig().auditLogs,
    });

    return { ok: true, messageId: sent.id, channelId };
  },
};
