import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { staffRepo } from '../../database/repositories/staffRepo.js';
import { auditService } from '../../services/logging/auditService.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';

export default {
  name: 'gban',
  description: 'Globally ban a user from WVRP bot systems and attempt Discord server ban.',
  category: COMMAND_CATEGORIES.MODERATION,
  usage: '-gban <@user|id> [reason]',
  minLevel: PERMISSION_LEVELS.MANAGEMENT,
  cooldown: 5,
  slash: new SlashCommandBuilder()
    .setName('gban')
    .setDescription('Globally ban a user across WVRP systems.')
    .addUserOption((o) => o.setName('user').setDescription('User to globally ban').setRequired(true))
    .addStringOption((o) => o.setName('reason').setDescription('Reason for global ban').setRequired(false)),
  async execute(ctx) {
    const target = await ctx.getUser(0, 'user');
    if (!target) return ctx.reply(statusPayload({ type: 'error', title: 'Missing User', message: 'Provide a valid user.', ephemeral: true }));
    const reason = (ctx.isSlash ? ctx.getString('reason') : ctx.getRestText(1)) || 'Global ban issued by WVRP Management.';

    const res = staffRepo.addBlacklist({ guildId: ctx.guild.id, userId: target.id, type: 'gban', reason, issuerId: ctx.user.id });
    if (!res.ok) return ctx.reply(statusPayload({ type: 'warning', title: 'Already Globally Banned', message: res.error, ephemeral: true }));

    let guildBanned = false;
    await ctx.guild.members.ban(target.id, { reason: `WVRP Global Ban: ${reason}` }).then(() => { guildBanned = true; }).catch(() => null);

    await auditService.log(ctx.client, {
      guildId: ctx.guild.id,
      actorId: ctx.user.id,
      action: 'global_ban',
      targetId: target.id,
      details: { reason, guildBanned },
    });

    return ctx.reply(statusPayload({
      type: 'success',
      title: 'Global Ban Issued',
      message: `<@${target.id}> (\`${target.id}\`) has been globally banned.\n**Discord Ban:** ${guildBanned ? 'Executed' : 'Recorded in DB (user not bannable or outside server)'}\n**Reason:** ${reason}`,
    }));
  },
};
