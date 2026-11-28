import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS, INFRACTION_TYPES } from '../../../shared/constants/index.js';
import { staffService } from '../../services/moderation/staffService.js';
import { buildInfractionCardPayload } from '../../embeds/panels/staffPanels.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { getChannelsConfig } from '../../config/channels.js';
import { dmService } from '../../services/notifications/dmService.js';

export default {
  name: 'infract',
  description: 'Issue a staff warning, strike, suspension, termination, or retirement.',
  category: COMMAND_CATEGORIES.MODERATION,
  usage: '/infract <user> <type> <reason>',
  minLevel: PERMISSION_LEVELS.HIGH_RANK,
  cooldown: 3,
  slash: new SlashCommandBuilder()
    .setName('infract')
    .setDescription('Issue an official WVRP staff infraction.')
    .addUserOption((o) => o.setName('user').setDescription('Target staff member').setRequired(true))
    .addStringOption((o) => o.setName('type').setDescription('Infraction type').setRequired(true).addChoices(
      { name: 'Warning', value: INFRACTION_TYPES.WARNING },
      { name: 'Strike', value: INFRACTION_TYPES.STRIKE },
      { name: 'Suspension', value: INFRACTION_TYPES.SUSPENSION },
      { name: 'Termination (Auto-Removes Staff Roles)', value: INFRACTION_TYPES.TERMINATION },
      { name: 'Retirement (Auto-Removes Staff Roles)', value: INFRACTION_TYPES.RETIREMENT },
    ))
    .addStringOption((o) => o.setName('reason').setDescription('Reason for infraction').setRequired(true)),
  async execute(ctx) {
    const target = await ctx.getUser(0, 'user');
    const type = (ctx.isSlash ? ctx.getString('type') : ctx.args[1])?.toLowerCase();
    const reason = ctx.isSlash ? ctx.getString('reason') : ctx.getRestText(2);

    if (!target || !Object.values(INFRACTION_TYPES).includes(type) || !reason) {
      return ctx.reply(statusPayload({
        type: 'error',
        title: 'Invalid Arguments',
        message: 'Usage: `/infract <user> <warning|strike|suspension|termination|retirement> <reason>`',
        ephemeral: true,
      }));
    }

    await ctx.defer();
    const res = await staffService.issueInfraction({
      client: ctx.client,
      guild: ctx.guild,
      targetUser: target,
      issuerUser: ctx.user,
      type,
      reason,
    });

    const cardOptions = {
      guildId: ctx.guild.id,
      infractionChannelId: getChannelsConfig().infractionLogs || ctx.channel.id,
    };
    const payload = buildInfractionCardPayload(res.infraction, res.rolesRemoved, cardOptions);

    const dmRes = await dmService.sendTrackedDm({
      client: ctx.client,
      guildId: ctx.guild.id,
      userId: target.id,
      actorId: ctx.user.id,
      eventType: `infraction_${type}`,
      referenceCode: res.infraction.case_code,
      dedupeKey: `infraction_issued:${res.infraction.case_code}`,
      payload,
      failLogChannelId: getChannelsConfig().infractionLogs,
    });

    await ctx.reply(payload);
    if (!dmRes.delivered && ctx.isSlash && ctx.interaction) {
      await ctx.interaction.followUp(statusPayload({
        type: 'warning',
        title: 'DM Delivery Notice',
        message: `Infraction \`${res.infraction.case_code}\` was recorded, but <@${target.id}> has DMs disabled (${dmRes.error}). Failure logged for staff review.`,
        ephemeral: true,
      })).catch(() => null);
    }
  },
};

