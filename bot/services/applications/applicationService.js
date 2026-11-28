import crypto from 'node:crypto';
import { applicationRepo } from '../../database/repositories/applicationRepo.js';
import { staffRepo } from '../../database/repositories/staffRepo.js';
import { saplingService } from '../sapling/saplingService.js';
import { bloxlinkService } from '../bloxlink/bloxlinkService.js';
import { securityService } from '../security/securityService.js';
import { getChannelsConfig } from '../../config/channels.js';
import { getRolesConfig } from '../../config/roles.js';
import { APPLICATION_DECISIONS } from '../../../shared/constants/index.js';
import { auditService } from '../logging/auditService.js';
import { dmService } from '../notifications/dmService.js';
import {
  buildApplicationReviewPayload,
  buildApplicantDmPayload,
  buildApplicationDiscussionPayload,
} from '../../embeds/panels/applicationPanels.js';
import { discordTimestamp } from '../../utils/formatters.js';

function resolveAppType(source, explicitAppType = null) {
  if (explicitAppType) return explicitAppType;
  if (source === 'discord_modal_media') return 'media';
  if (source === 'discord_modal_cet') return 'cet';
  return 'staff';
}

export const applicationService = {
  checkEligibility({ guildId, discordUser, appType = 'staff' }) {
    const cfg = applicationRepo.getConfig(guildId);
    const now = Date.now();

    if (!cfg.enabled) {
      return { ok: false, error: 'Applications are currently closed by Management.' };
    }
    if (cfg.open_at && now < cfg.open_at) {
      return { ok: false, error: `Applications are scheduled to open ${discordTimestamp(cfg.open_at, 'F')}.` };
    }
    if (cfg.close_at && now > cfg.close_at) {
      return { ok: false, error: `The current recruitment window closed ${discordTimestamp(cfg.close_at, 'R')}.` };
    }

    let allowedTypes = ['staff', 'media', 'cet'];
    try {
      const parsed = JSON.parse(cfg.allowed_types_json || '["staff","media","cet"]');
      if (Array.isArray(parsed) && parsed.length > 0) allowedTypes = parsed;
    } catch { /* keep default */ }

    if (!allowedTypes.includes(appType)) {
      return { ok: false, error: `The **${appType.toUpperCase()}** application track is currently closed.` };
    }

    if (staffRepo.hasActiveBlacklist(guildId, discordUser.id, 'application')) {
      return { ok: false, error: 'You currently have an active application blacklist on West Virginia Roleplay.' };
    }

    const minAgeDays = cfg.min_account_age_days ?? 7;
    if (minAgeDays > 0 && discordUser.createdTimestamp) {
      const ageDays = (now - discordUser.createdTimestamp) / (24 * 60 * 60 * 1000);
      if (ageDays < minAgeDays) {
        return {
          ok: false,
          error: `Your Discord account must be at least **${minAgeDays} day(s)** old to apply.`,
        };
      }
    }

    const active = applicationRepo.findActiveSubmission(guildId, discordUser.id);
    if (active) {
      return {
        ok: false,
        error: `You already have an active submission (\`${active.application_code}\` — \`${active.status}\`). Wait for review before reapplying.`,
      };
    }

    const cooldownHours = cfg.cooldown_hours ?? 24;
    if (cooldownHours > 0) {
      const latestDecided = applicationRepo.getLatestDecidedByApplicant(guildId, discordUser.id);
      if (latestDecided && latestDecided.decided_at) {
        const nextAllowedAt = latestDecided.decided_at + cooldownHours * 60 * 60 * 1000;
        if (now < nextAllowedAt) {
          return {
            ok: false,
            error: `Application cooldown active after your previous decision (\`${latestDecided.application_code}\`). You may reapply ${discordTimestamp(nextAllowedAt, 'R')}.`,
          };
        }
      }
    }

    return { ok: true, config: cfg };
  },

  async submitApplication({ client, guildId, discordUser, answers, source = 'discord', appType = null, robloxInput = null, activity = null }) {
    const resolvedType = resolveAppType(source, appType);
    const eligibility = this.checkEligibility({ guildId, discordUser, appType: resolvedType });
    if (!eligibility.ok) {
      return eligibility;
    }
    const cfg = eligibility.config;

    let robloxId = robloxInput?.id || null;
    let robloxUsername = robloxInput?.username || null;
    if (!robloxId) {
      const resolved = await bloxlinkService.resolveDiscordToRoblox(guildId, discordUser.id);
      if (resolved.ok) {
        robloxId = resolved.user.id;
        robloxUsername = resolved.user.username;
      }
    }

    const combinedText = answers.map((a) => a.answer).join('\n\n');
    const sapling = await saplingService.analyzeText(combinedText);
    const applicationCode = `APP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const app = applicationRepo.createSubmission({
      applicationCode,
      guildId,
      applicantDiscordId: discordUser.id,
      applicantDiscordTag: discordUser.tag || discordUser.username,
      applicantRobloxId: robloxId,
      applicantRobloxUsername: robloxUsername,
      source,
      appType: resolvedType,
      answers,
      activity,
      sapling,
    });

    await securityService.detectApplicationSpam({ client, guildId, userId: discordUser.id });

    if (client) {
      const dmPayload = buildApplicantDmPayload({ application: app, status: 'received' });
      const dmRes = await dmService.sendTrackedDm({
        client,
        guildId,
        userId: discordUser.id,
        actorId: discordUser.id,
        eventType: 'application_received',
        referenceCode: app.application_code,
        dedupeKey: `app_received:${app.application_code}`,
        payload: dmPayload,
        failLogChannelId: getChannelsConfig().applicationLogs,
      });
      applicationRepo.updateDmStatus(app.id, dmRes.delivered ? 'sent' : 'failed', dmRes.error || null);

      const reviewChannelId = cfg.review_channel_id || getChannelsConfig().applicationReview;
      if (reviewChannelId) {
        const ch = await client.channels.fetch(reviewChannelId).catch(() => null);
        if (ch && ch.isTextBased()) {
          const payload = buildApplicationReviewPayload(applicationRepo.getFullById(app.id));
          const sent = await ch.send(payload).catch(() => null);
          if (sent) {
            applicationRepo.attachReviewMessage(app.id, ch.id, sent.id);
          }
        }
      }

      const discussionChId = cfg.discussion_channel_id || getChannelsConfig().applicationDiscussion;
      if (discussionChId) {
        const dch = await client.channels.fetch(discussionChId).catch(() => null);
        if (dch && dch.isTextBased()) {
          await dch.send(buildApplicationDiscussionPayload(applicationRepo.getFullById(app.id))).catch(() => null);
        }
      }
    }

    return { ok: true, application: applicationRepo.getFullById(app.id) };
  },

  async refreshReviewCard(client, app) {
    if (!client || !app?.review_channel_id || !app?.review_message_id) return;
    const ch = await client.channels.fetch(app.review_channel_id).catch(() => null);
    const msg = ch ? await ch.messages.fetch(app.review_message_id).catch(() => null) : null;
    if (msg) {
      await msg.edit(buildApplicationReviewPayload(app)).catch(() => null);
    }
  },

  async assignReviewer({ client, applicationId, actorUser, reviewerUserId }) {
    const existing = applicationRepo.getById(applicationId);
    if (!existing) return { ok: false, error: 'Application not found.' };
    const updated = applicationRepo.assignReviewer(applicationId, reviewerUserId, actorUser.id);
    await this.refreshReviewCard(client, updated);
    if (client) {
      await auditService.log(client, {
        guildId: updated.guild_id,
        actorId: actorUser.id,
        action: 'application_reviewer_assigned',
        targetId: reviewerUserId,
        details: { applicationCode: updated.application_code },
        channelOverrideId: getChannelsConfig().applicationLogs,
      });
    }
    return { ok: true, application: updated };
  },

  async requestClarification({ client, guild, applicationId, reviewerUser, message }) {
    const existing = applicationRepo.getById(applicationId);
    if (!existing) return { ok: false, error: 'Application not found.' };
    if (existing.status !== APPLICATION_DECISIONS.PENDING && existing.status !== APPLICATION_DECISIONS.INFO_REQUESTED) {
      return { ok: false, error: `Application \`${existing.application_code}\` is already finalized (${existing.status}).` };
    }
    const updated = applicationRepo.requestClarification(applicationId, reviewerUser.id, message);
    let dmDelivered = false;
    let dmError = null;
    if (client) {
      const dmPayload = buildApplicantDmPayload({
        application: updated,
        status: APPLICATION_DECISIONS.INFO_REQUESTED,
        reason: message,
      });
      const dmRes = await dmService.sendTrackedDm({
        client,
        guildId: guild?.id || updated.guild_id,
        userId: updated.applicant_discord_id,
        actorId: reviewerUser.id,
        eventType: 'application_info_requested',
        referenceCode: updated.application_code,
        dedupeKey: `app_clarify:${updated.application_code}:${Date.now()}`,
        payload: dmPayload,
        failLogChannelId: getChannelsConfig().applicationLogs,
      });
      dmDelivered = dmRes.delivered;
      dmError = dmRes.error || null;
      await this.refreshReviewCard(client, updated);
      await auditService.log(client, {
        guildId: guild?.id || updated.guild_id,
        actorId: reviewerUser.id,
        action: 'application_info_requested',
        targetId: updated.applicant_discord_id,
        details: { applicationCode: updated.application_code, dmDelivered },
        channelOverrideId: getChannelsConfig().applicationLogs,
      });
    }
    return { ok: true, application: updated, dmDelivered, dmError };
  },

  async scheduleInterview({ client, guild, applicationId, reviewerUser, scheduledAt, location = 'WVRP Interview Waiting VC', notes = null }) {
    const existing = applicationRepo.getById(applicationId);
    if (!existing) return { ok: false, error: 'Application not found.' };
    const { interview, application: updated } = applicationRepo.scheduleInterview({
      applicationId,
      schedulerId: reviewerUser.id,
      scheduledAt,
      location,
      notes,
    });
    let dmDelivered = false;
    let dmError = null;
    if (client) {
      const dmPayload = buildApplicantDmPayload({
        application: updated,
        status: 'interview_scheduled',
        interview,
      });
      const dmRes = await dmService.sendTrackedDm({
        client,
        guildId: guild?.id || updated.guild_id,
        userId: updated.applicant_discord_id,
        actorId: reviewerUser.id,
        eventType: 'application_interview_scheduled',
        referenceCode: updated.application_code,
        dedupeKey: `app_interview:${updated.application_code}:${interview.id}`,
        payload: dmPayload,
        failLogChannelId: getChannelsConfig().applicationLogs,
      });
      dmDelivered = dmRes.delivered;
      dmError = dmRes.error || null;
      await this.refreshReviewCard(client, updated);
      await auditService.log(client, {
        guildId: guild?.id || updated.guild_id,
        actorId: reviewerUser.id,
        action: 'application_interview_scheduled',
        targetId: updated.applicant_discord_id,
        details: { applicationCode: updated.application_code, scheduledAt, location, dmDelivered },
        channelOverrideId: getChannelsConfig().applicationLogs,
      });
    }
    return { ok: true, application: updated, interview, dmDelivered, dmError };
  },

  async decideApplication({ client, guild, applicationId, reviewerUser, decision, reason = null }) {
    const result = applicationRepo.recordDecisionTransactional({
      applicationId,
      reviewerDiscordId: reviewerUser.id,
      decision,
      reason,
    });

    if (!result.ok) {
      return result;
    }

    const app = result.application;
    let roleAssigned = false;

    if (decision === APPLICATION_DECISIONS.ACCEPTED && guild) {
      const rolesCfg = getRolesConfig();
      const cfg = applicationRepo.getConfig(guild.id);
      const roleId = cfg.accepted_role_id || rolesCfg.acceptedStaff;
      if (roleId && guild.roles.cache.has(roleId)) {
        const member = await guild.members.fetch(app.applicant_discord_id).catch(() => null);
        if (member) {
          await member.roles.add(roleId, `Application ${app.application_code} accepted by ${reviewerUser.tag}`).then(() => {
            roleAssigned = true;
          }).catch(() => null);
        }
      }
    }

    let dmDelivered = false;
    let dmError = null;
    if (client) {
      const dmPayload = buildApplicantDmPayload({ application: app, status: decision, reason });
      const dmRes = await dmService.sendTrackedDm({
        client,
        guildId: guild?.id || app.guild_id,
        userId: app.applicant_discord_id,
        actorId: reviewerUser.id,
        eventType: `application_${decision}`,
        referenceCode: app.application_code,
        dedupeKey: `app_${decision}:${app.application_code}`,
        payload: dmPayload,
        failLogChannelId: getChannelsConfig().applicationLogs,
      });
      dmDelivered = dmRes.delivered;
      dmError = dmRes.error || null;
      applicationRepo.updateDmStatus(app.id, dmDelivered ? 'sent' : 'failed', dmError);

      await auditService.log(client, {
        guildId: guild?.id || app.guild_id,
        actorId: reviewerUser.id,
        action: `application_${decision}`,
        targetId: app.applicant_discord_id,
        details: { applicationCode: app.application_code, reason, roleAssigned, dmDelivered, dmError },
        channelOverrideId: getChannelsConfig().applicationLogs,
      });
    }

    return { ok: true, application: applicationRepo.getFullById(app.id), roleAssigned, dmDelivered, dmError };
  },
};
