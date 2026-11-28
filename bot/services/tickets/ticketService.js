import crypto from 'node:crypto';
import fs from 'node:fs';
import { ChannelType, PermissionFlagsBits } from 'discord.js';
import { ticketRepo } from '../../database/repositories/ticketRepo.js';
import { getChannelsConfig } from '../../config/channels.js';
import { getRolesConfig } from '../../config/roles.js';
import { TICKET_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { sanitizeChannelSlug, isValidHttpUrl } from '../../utils/validators.js';
import { getMemberPermissionLevel } from '../../utils/permissions.js';
import { transcriptService } from './transcriptService.js';
import { cookieApiService } from './cookieApiService.js';
import { getConfig } from '../../config/index.js';
import { auditService } from '../logging/auditService.js';
import { securityService } from '../security/securityService.js';
import { systemHealthService } from '../monitoring/systemHealthService.js';

const PRIORITY_ORDER = ['low', 'normal', 'high', 'urgent'];

export const ticketService = {
  canStaffHandleCategory(member, categoryKey) {
    const cat = TICKET_CATEGORIES[categoryKey] || TICKET_CATEGORIES.general;
    const required = cat.minLevel ?? PERMISSION_LEVELS.TRIAL_STAFF;
    return getMemberPermissionLevel(member) >= required;
  },

  canOverrideOwnership(member) {
    return getMemberPermissionLevel(member) >= PERMISSION_LEVELS.HIGH_RANK;
  },

  stepPriority(currentPriority, direction = 'up') {
    const idx = Math.max(0, PRIORITY_ORDER.indexOf(String(currentPriority || 'normal').toLowerCase()));
    const nextIdx = direction === 'down'
      ? Math.max(0, idx - 1)
      : Math.min(PRIORITY_ORDER.length - 1, idx + 1);
    return {
      changed: nextIdx !== idx,
      previous: PRIORITY_ORDER[idx],
      next: PRIORITY_ORDER[nextIdx],
    };
  },

  async mirrorEventToTicketLogs(client, payload) {
    try {
      const logChId = getChannelsConfig().ticketLogs;
      if (!client || !logChId) return;
      const ch = await client.channels.fetch(logChId).catch(() => null);
      if (ch?.isTextBased()) {
        await ch.send(payload).catch(() => null);
      }
    } catch {
      // Never block ticket action if mirror log fails
    }
  },

  async createTicket({ guild, opener, categoryKey = 'general', subject = null, linkedApplicationId = null, extraUserIds = [] }) {
    if (ticketRepo.isBlacklisted(guild.id, opener.id)) {
      return { ok: false, error: 'You are currently blacklisted from opening support tickets.' };
    }

    const catInfo = TICKET_CATEGORIES[categoryKey] || TICKET_CATEGORIES.general;
    const openTickets = ticketRepo.listOpenByOpener(guild.id, opener.id);
    if (openTickets.length >= 3 && !linkedApplicationId) {
      return { ok: false, error: 'You already have 3 open tickets. Please close an existing ticket before opening another.' };
    }

    const channelsCfg = getChannelsConfig();
    const rolesCfg = getRolesConfig();
    const parentId = channelsCfg.ticketCategories[catInfo.id] || null;
    const code = `WVRP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const channelName = sanitizeChannelSlug(`${catInfo.prefix}-${opener.username}-${code.slice(-4)}`);

    const permissionOverwrites = [
      { id: guild.id, deny: [PermissionFlagsBits.ViewChannel] },
      {
        id: opener.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.AttachFiles,
          PermissionFlagsBits.EmbedLinks,
          PermissionFlagsBits.ReadMessageHistory,
        ],
      },
      {
        id: guild.members.me.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ManageChannels,
          PermissionFlagsBits.AttachFiles,
          PermissionFlagsBits.ReadMessageHistory,
        ],
      },
    ];

    const restricted = ['high_rank', 'internal_affairs', 'management', 'purchase_redemption'].includes(catInfo.id);
    const staffRoleIds = restricted
      ? [...rolesCfg.highRank, ...rolesCfg.management, ...rolesCfg.directive]
      : [...rolesCfg.trialStaff, ...rolesCfg.staff, ...rolesCfg.highRank, ...rolesCfg.management, ...rolesCfg.directive, ...rolesCfg.reviewer];

    for (const rId of new Set(staffRoleIds)) {
      if (guild.roles.cache.has(rId)) {
        permissionOverwrites.push({
          id: rId,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.AttachFiles,
            PermissionFlagsBits.ReadMessageHistory,
          ],
        });
      }
    }

    for (const uid of extraUserIds) {
      permissionOverwrites.push({
        id: uid,
        allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory],
      });
    }

    const channel = await guild.channels.create({
      name: channelName,
      type: ChannelType.GuildText,
      parent: parentId || undefined,
      topic: `WVRP Ticket ${code} | Category: ${catInfo.label} | Opener: ${opener.id}`,
      permissionOverwrites,
    });

    const ticket = ticketRepo.create({
      ticketCode: code,
      guildId: guild.id,
      channelId: channel.id,
      openerId: opener.id,
      category: catInfo.id,
      subject,
      linkedApplicationId,
    });

    for (const uid of extraUserIds) {
      ticketRepo.addParticipant(ticket.id, uid, 'staff', opener.id);
    }

    await securityService.detectTicketBurst({
      client: guild.client,
      guildId: guild.id,
      userId: opener.id,
    }).catch(() => null);

    await auditService.log(guild.client, {
      guildId: guild.id,
      actorId: opener.id,
      action: 'ticket_created',
      details: { ticketCode: code, category: catInfo.id, channelId: channel.id, linkedApplicationId },
      channelOverrideId: channelsCfg.ticketLogs,
    });

    systemHealthService.logHealthEvent('tickets', 'healthy', `Ticket ${code} opened`, { category: catInfo.id });

    return { ok: true, ticket, channel, category: catInfo };
  },

  async syncChannelMessagesToDb(channel, ticket) {
    try {
      const fetched = await channel.messages.fetch({ limit: 100 });
      const ordered = [...fetched.values()].reverse();
      for (const m of ordered) {
        ticketRepo.recordMessage({
          ticketId: ticket.id,
          messageId: m.id,
          authorId: m.author.id,
          authorTag: m.author.tag,
          authorAvatar: m.author.displayAvatarURL?.() || null,
          isBot: m.author.bot,
          content: m.content || (m.components?.length ? '[Components V2 Message]' : ''),
          attachments: [...m.attachments.values()].map((a) => ({ name: a.name, url: a.url })),
        });
      }
    } catch {
      // Keep already recorded real-time messages
    }
  },

  async closeTicket({ guild, channel, ticket, closedByUser, reason = 'Resolved' }) {
    if (!ticket || ticket.status === 'closed') {
      return { ok: false, error: 'This ticket is already closed.' };
    }

    if (channel) {
      await this.syncChannelMessagesToDb(channel, ticket);
    }

    const messages = ticketRepo.getMessages(ticket.id);
    const participants = ticketRepo.listParticipants(ticket.id);

    // 1. Attempt CookieAPI transcript upload BEFORE closing/deleting the Discord channel
    let transcriptUrl = null;
    let transcriptProvider = 'local';
    let cookieError = null;
    let cookieOk = false;

    if (cookieApiService.isConfigured()) {
      const uploadRes = await cookieApiService.uploadTranscript({
        ticket,
        channelId: channel?.id || ticket.channel_id,
        botToken: getConfig().discord.token,
      });
      if (uploadRes.ok && uploadRes.url) {
        transcriptUrl = uploadRes.url;
        transcriptProvider = 'cookieapi';
        cookieOk = true;
      } else {
        cookieError = uploadRes.error || 'CookieAPI transcript upload failed.';
      }
    }

    // 2. Generate local HTML fallback archive
    let localTranscript = null;
    let localOk = false;
    try {
      localTranscript = transcriptService.generateHtml({
        ticket: { ...ticket, status: 'closed', closed_by: closedByUser.id, close_reason: reason, closed_at: Date.now() },
        messages,
        participants,
      });
      localOk = Boolean(localTranscript?.filePath && fs.existsSync(localTranscript.filePath));
    } catch (err) {
      systemHealthService.logHealthEvent('tickets', 'degraded', `Local HTML transcript archival failed for ${ticket.ticket_code}: ${err.message}`);
    }

    // Safety protection: Never delete the Discord channel if BOTH CookieAPI and local HTML archive failed
    const safeToDeleteChannel = cookieOk || localOk;
    if (!safeToDeleteChannel) {
      return {
        ok: false,
        error: `Closure aborted to preserve conversation: both CookieAPI (${cookieError || 'unconfigured'}) and local HTML transcript archival failed.`,
      };
    }

    const updated = ticketRepo.close(ticket.id, closedByUser.id, reason);
    ticketRepo.logEvent({
      ticketId: ticket.id,
      eventType: 'closed',
      actorId: closedByUser.id,
      summary: `Closed ticket (${reason}) • Provider: ${transcriptProvider}`,
      details: { messageCount: messages.length, transcriptProvider, cookieError },
    });

    if (!transcriptUrl && localOk) {
      const appUrl = getConfig().portal.appUrl;
      if (isValidHttpUrl(appUrl)) {
        transcriptUrl = `${appUrl}/api/transcripts/${updated.ticket_code}`;
        transcriptProvider = 'portal';
      }
    }

    if (transcriptUrl) {
      ticketRepo.updateTranscriptUrl(updated.id, transcriptUrl, transcriptProvider);
    }

    const durationMs = Math.max(0, (updated.closed_at || Date.now()) - (updated.created_at || Date.now()));
    const channelsCfg = getChannelsConfig();
    await auditService.log(guild.client, {
      guildId: guild.id,
      actorId: closedByUser.id,
      action: 'ticket_closed',
      targetId: ticket.opener_id,
      details: {
        ticketCode: ticket.ticket_code,
        reason,
        messageCount: messages.length,
        filePath: localTranscript?.filePath || null,
        transcriptUrl,
        transcriptProvider,
        cookieError,
      },
      channelOverrideId: channelsCfg.ticketLogs,
    });

    return {
      ok: true,
      safeToDeleteChannel,
      ticket: updated,
      attachment: localTranscript?.attachment || null,
      filePath: localTranscript?.filePath || null,
      messagesCount: messages.length,
      durationMs,
      transcriptUrl,
      transcriptProvider,
      cookieError,
    };
  },
};
