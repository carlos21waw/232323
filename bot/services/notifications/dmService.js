import { auditRepo } from '../../database/repositories/auditRepo.js';
import { getChannelsConfig } from '../../config/channels.js';
import { getBrandingConfig } from '../../config/branding.js';
import { createWvrpContainer, buildV2Payload } from '../../embeds/builders/v2Builder.js';
import { logger } from '../../utils/logger.js';

export const dmService = {
  async sendTrackedDm({
    client,
    guildId = null,
    userId,
    actorId = null,
    eventType,
    referenceCode = null,
    dedupeKey = null,
    payload,
    files = [],
    failLogChannelId = null,
  }) {
    if (!userId || !payload) {
      return { ok: false, delivered: false, error: 'Missing recipient userId or DM payload.' };
    }

    const effectiveKey = dedupeKey || `${eventType}:${guildId || 'global'}:${userId}:${referenceCode || Date.now()}`;
    const existing = auditRepo.getDmByDedupeKey(effectiveKey);
    if (existing && existing.status === 'sent') {
      return {
        ok: true,
        delivered: true,
        deduplicated: true,
        record: existing,
      };
    }

    if (!client?.users?.fetch) {
      const errorText = 'Discord client unavailable for DM delivery.';
      const record = auditRepo.upsertDmNotification({
        dedupeKey: effectiveKey,
        guildId,
        recipientId: userId,
        actorId,
        eventType,
        referenceCode,
        status: 'failed',
        errorText,
      });
      return { ok: false, delivered: false, error: errorText, record };
    }

    let userObj = null;
    try {
      userObj = await client.users.fetch(userId);
    } catch {
      userObj = null;
    }

    if (!userObj || typeof userObj.send !== 'function') {
      const errorText = 'Recipient Discord user could not be fetched for DM delivery.';
      const record = auditRepo.upsertDmNotification({
        dedupeKey: effectiveKey,
        guildId,
        recipientId: userId,
        actorId,
        eventType,
        referenceCode,
        status: 'failed',
        errorText,
      });
      await this.notifyStaffFailure({ client, guildId, userId, actorId, eventType, referenceCode, errorText, failLogChannelId });
      return { ok: false, delivered: false, error: errorText, record };
    }

    try {
      const messageOptions = files && files.length > 0 ? { ...payload, files } : payload;
      await userObj.send(messageOptions);

      const record = auditRepo.upsertDmNotification({
        dedupeKey: effectiveKey,
        guildId,
        recipientId: userId,
        actorId,
        eventType,
        referenceCode,
        status: 'sent',
        errorText: null,
      });

      if (guildId) {
        auditRepo.log({
          guildId,
          actorId: actorId || userId,
          action: 'dm_sent',
          targetId: userId,
          details: { eventType, referenceCode, dedupeKey: effectiveKey },
        });
      }

      return { ok: true, delivered: true, deduplicated: false, record };
    } catch (err) {
      const errorText = err?.message || 'Direct Messages are closed or blocked.';
      const record = auditRepo.upsertDmNotification({
        dedupeKey: effectiveKey,
        guildId,
        recipientId: userId,
        actorId,
        eventType,
        referenceCode,
        status: 'failed',
        errorText,
      });

      if (guildId) {
        auditRepo.log({
          guildId,
          actorId: actorId || userId,
          action: 'dm_failed',
          targetId: userId,
          details: { eventType, referenceCode, dedupeKey: effectiveKey, error: errorText },
        });
      }

      logger.warn('DMService', `Failed to deliver DM (${eventType}) to ${userId}: ${errorText}`);
      await this.notifyStaffFailure({ client, guildId, userId, actorId, eventType, referenceCode, errorText, failLogChannelId });

      return { ok: false, delivered: false, deduplicated: false, error: errorText, record };
    }
  },

  async notifyStaffFailure({ client, guildId, userId, actorId, eventType, referenceCode, errorText, failLogChannelId }) {
    if (!client?.channels?.fetch || !guildId) return;
    const channels = getChannelsConfig();
    const targetChannelId = failLogChannelId || channels.staffLogs || channels.auditLogs;
    if (!targetChannelId) return;

    const ch = await client.channels.fetch(targetChannelId).catch(() => null);
    if (!ch || typeof ch.isTextBased !== 'function' || !ch.isTextBased()) return;

    const branding = getBrandingConfig();
    const lines = [
      `**Recipient:** <@${userId}> (\`${userId}\`)`,
      `**Notification Event:** \`${eventType}\``,
      referenceCode ? `**Reference ID:** \`${referenceCode}\`` : null,
      actorId ? `**Triggered By:** <@${actorId}>` : null,
      `**Reason:** ${String(errorText).slice(0, 300)}`,
      '-# The underlying staff action was preserved; this user likely has Direct Messages disabled.',
    ].filter(Boolean);

    const container = createWvrpContainer({
      title: `${branding.brandName} — Failed DM Delivery Alert`,
      body: lines.join('\n'),
      color: branding.colors.warning,
    });

    await ch.send(buildV2Payload({ containers: [container] })).catch(() => null);
  },
};
