import crypto from 'node:crypto';
import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { staffRepo } from '../../database/repositories/staffRepo.js';
import { buildStaffRecognitionPayload } from '../../embeds/panels/staffPanels.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { dmService } from '../../services/notifications/dmService.js';
import { auditService } from '../../services/logging/auditService.js';
import { getChannelsConfig } from '../../config/channels.js';

export default {
  name: 'staffrecognize',
  aliases: ['srecognize', 'commend'],
  description: 'Issue an official commendation and merit points to a WVRP staff member.',
  category: COMMAND_CATEGORIES.STAFF,
  usage: '/staffrecognize <user> <category> <message> [points]',
  minLevel: PERMISSION_LEVELS.HIGH_RANK,
  cooldown: 5,
  slash: new SlashCommandBuilder()
    .setName('staffrecognize')
    .setDescription('Recognize a WVRP staff member with a commendation and points.')
    .addUserOption((o) => o.setName('user').setDescription('Staff member to recognize').setRequired(true))
    .addStringOption((o) =>
      o.setName('category')
        .setDescription('Recognition category')
        .setRequired(true)
        .addChoices(
          { name: 'Commendation', value: 'commendation' },
          { name: 'Exceptional Shift', value: 'exceptional_shift' },
          { name: 'Ticket Excellence', value: 'ticket_excellence' },
          { name: 'Leadership', value: 'leadership' },
          { name: 'Teamwork', value: 'teamwork' },
        )
    )
    .addStringOption((o) => o.setName('message').setDescription('Recognition message').setRequired(true))
    .addIntegerOption((o) => o.setName('points').setDescription('Merit points to award (0-100)').setMinValue(0).setMaxValue(100).setRequired(false)),
  async execute(ctx) {
    if (!ctx.guild) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Guild Only', message: 'This command must be run inside a server.', ephemeral: true }));
    }
    const target = await ctx.getUser(0, 'user');
    const category = ctx.isSlash ? ctx.getString('category') : (ctx.args[1] || 'commendation');
    const message = ctx.isSlash ? ctx.getString('message') : ctx.getRestText(2);
    const points = ctx.isSlash ? (ctx.getInteger('points') ?? 10) : 10;

    if (!target || !message) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Arguments', message: 'Usage: `/staffrecognize <user> <category> <message> [points]`', ephemeral: true }));
    }
    if (target.id === ctx.user.id) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Not Allowed', message: 'You cannot recognize yourself.', ephemeral: true }));
    }

    const recognitionCode = `REC-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const recog = staffRepo.createRecognition({
      recognitionCode,
      guildId: ctx.guild.id,
      targetUserId: target.id,
      issuerId: ctx.user.id,
      category,
      message,
      pointsAwarded: points,
    });

    const payload = buildStaffRecognitionPayload(recog);
    const channels = getChannelsConfig();

    if (channels.staffLogs) {
      const logCh = await ctx.client.channels.fetch(channels.staffLogs).catch(() => null);
      if (logCh?.isTextBased()) {
        await logCh.send(payload).catch(() => null);
      }
    }

    await auditService.log(ctx.client, {
      guildId: ctx.guild.id,
      actorId: ctx.user.id,
      action: 'staff_recognized',
      targetId: target.id,
      details: { recognitionCode, category, points },
      channelOverrideId: channels.auditLogs,
    });

    const dmRes = await dmService.sendTrackedDm({
      client: ctx.client,
      guildId: ctx.guild.id,
      userId: target.id,
      actorId: ctx.user.id,
      eventType: 'staff_recognition',
      referenceCode: recognitionCode,
      dedupeKey: `staff_recognition:${recognitionCode}`,
      payload,
      failLogChannelId: channels.staffLogs,
    });

    await ctx.reply(payload);
    if (!dmRes.delivered && ctx.isSlash && ctx.interaction) {
      await ctx.interaction.followUp(statusPayload({
        type: 'warning',
        title: 'DM Delivery Notice',
        message: `Recognition \`${recognitionCode}\` recorded, but DM delivery to <@${target.id}> failed (${dmRes.error}).`,
        ephemeral: true,
      })).catch(() => null);
    }
  },
};
