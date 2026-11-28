import { Events } from 'discord.js';
import { handlePrefixMessage } from '../../handlers/prefixHandler.js';
import { ticketRepo } from '../../database/repositories/ticketRepo.js';
import { ticketAiService } from '../../services/groq/ticketAI.js';
import { communityRepo } from '../../database/repositories/communityRepo.js';
import { getRolesConfig } from '../../config/roles.js';
import { getMemberPermissionLevel } from '../../utils/permissions.js';
import { PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { buildAntiPingDirectivePayload } from '../../embeds/panels/communityPanels.js';
import { statusPayload, createWvrpContainer, buildV2Payload } from '../../embeds/builders/v2Builder.js';
import { getBrandingConfig, emojiPrefix } from '../../config/branding.js';
import { discordTimestamp } from '../../utils/formatters.js';

export default {
  name: Events.MessageCreate,
  async execute(client, message) {
    if (!message.guild || message.author.bot) return;

    // 1. Record ticket message if inside an open ticket channel
    const ticket = ticketRepo.getByChannelId(message.channelId);
    if (ticket && ticket.status === 'open') {
      ticketRepo.recordMessage({
        ticketId: ticket.id,
        messageId: message.id,
        authorId: message.author.id,
        authorTag: message.author.tag,
        authorAvatar: message.author.displayAvatarURL?.() || null,
        isBot: false,
        content: message.content || '',
        attachments: [...message.attachments.values()].map((a) => ({ name: a.name, url: a.url })),
      });
      ticketRepo.touchActivity(message.channelId);
    }

    // 2. AFK return & mention notifications
    const clearedAfk = communityRepo.clearAfk(message.guild.id, message.author.id);
    if (clearedAfk) {
      await message.reply(statusPayload({
        type: 'info',
        title: 'Welcome Back',
        message: `Removed your AFK status (set ${discordTimestamp(clearedAfk.since_at, 'R')}).`,
      })).catch(() => null);
    }
    if (message.mentions.users.size > 0) {
      for (const [, mentionedUser] of message.mentions.users) {
        if (mentionedUser.id === message.author.id || mentionedUser.bot) continue;
        const afk = communityRepo.getAfk(message.guild.id, mentionedUser.id);
        if (afk) {
          await message.reply(statusPayload({
            type: 'info',
            title: 'Member is AFK',
            message: `<@${mentionedUser.id}> is currently AFK: **${afk.reason}** (since ${discordTimestamp(afk.since_at, 'R')}).`,
          })).catch(() => null);
          break;
        }
      }
    }

    // 3. Directive / Founder Anti-Ping Protection
    const rolesCfg = getRolesConfig();
    if (rolesCfg.directive.length > 0 && message.mentions.members?.size > 0) {
      const senderLevel = getMemberPermissionLevel(message.member);
      const isExempt = senderLevel >= PERMISSION_LEVELS.HIGH_RANK ||
        rolesCfg.antiPingExempt.some((id) => message.member.roles.cache.has(id));
      if (!isExempt) {
        const pingedDirective = message.mentions.members.find((m) =>
          m.id !== message.author.id && rolesCfg.directive.some((rid) => m.roles.cache.has(rid))
        );
        if (pingedDirective) {
          await message.reply(buildAntiPingDirectivePayload(message.author.id, pingedDirective.id)).catch(() => null);
        }
      }
    }

    // 4. Prefix Command Handling
    const ranCommand = await handlePrefixMessage(client, message);
    if (ranCommand) return;

    // 5. Ticket AI Support Assistant (Groq)
    if (ticket && ticket.status === 'open' && !ticket.ai_paused && message.content?.trim()) {
      const recent = ticketRepo.getMessages(ticket.id, 15);
      const aiRes = await ticketAiService.handleTicketMessage({
        guildId: message.guild.id,
        ticket,
        message,
        recentMessages: recent,
      });

      if (aiRes.responded && aiRes.reply) {
        const branding = getBrandingConfig();
        const container = createWvrpContainer({
          title: `${emojiPrefix('ai', '🤖')}West Virginia Roleplay Community Support Assistant`,
          body: aiRes.reply,
          color: aiRes.escalated ? branding.colors.warning : branding.colors.primary,
        });
        const sent = await message.reply(buildV2Payload({ containers: [container] })).catch(() => null);
        if (sent) {
          ticketRepo.recordMessage({
            ticketId: ticket.id,
            messageId: sent.id,
            authorId: client.user.id,
            authorTag: client.user.tag,
            isBot: true,
            content: aiRes.reply,
          });
        }
        if (aiRes.escalated) {
          const { buildTicketEscalatedPayload } = await import('../../embeds/panels/ticketPanels.js');
          const escMsg = await message.channel.send(
            buildTicketEscalatedPayload(ticket, null, aiRes.escalationReason || 'Flagged for human staff review', aiRes.escalationRoleId || null)
          ).catch(() => null);
          if (escMsg) {
            ticketRepo.recordMessage({
              ticketId: ticket.id,
              messageId: escMsg.id,
              authorId: client.user.id,
              authorTag: client.user.tag,
              isBot: true,
              content: `Ticket ${ticket.ticket_code} escalated to human staff.`,
            });
          }
        }
      }
    }
  },
};
