import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { erlcRepo } from '../../database/repositories/erlcRepo.js';
import { auditService } from '../../services/logging/auditService.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';

export default {
  name: 'comms',
  description: 'Manage WVRP communications checker whitelists and notice messages.',
  category: COMMAND_CATEGORIES.ERLC,
  usage: '/comms <whitelist|unwhitelist|whitelists|message>',
  minLevel: PERMISSION_LEVELS.STAFF,
  cooldown: 3,
  slash: new SlashCommandBuilder()
    .setName('comms')
    .setDescription('Manage WVRP comms checker settings and whitelists.')
    .addSubcommand((s) => s.setName('whitelist').setDescription('Whitelist a user or unit from comms checks.').addStringOption((o) => o.setName('identifier').setDescription('Discord ID, Roblox username, or unit').setRequired(true)).addStringOption((o) => o.setName('notes').setDescription('Reason or department').setRequired(false)))
    .addSubcommand((s) => s.setName('unwhitelist').setDescription('Remove an entry from comms whitelist.').addStringOption((o) => o.setName('identifier').setDescription('Identifier to remove').setRequired(true)))
    .addSubcommand((s) => s.setName('whitelists').setDescription('List all comms checker whitelist entries.'))
    .addSubcommand((s) => s.setName('message').setDescription('View or update the comms checker notice message.').addStringOption((o) => o.setName('text').setDescription('New notice message (leave empty to view current)').setRequired(false))),
  async execute(ctx) {
    const sub = ctx.subcommand;

    if (sub === 'whitelist') {
      const id = ctx.isSlash ? ctx.getString('identifier') : ctx.args[1];
      if (!id) return ctx.reply(statusPayload({ type: 'error', title: 'Missing Identifier', message: 'Provide an identifier to whitelist.', ephemeral: true }));
      const notes = ctx.isSlash ? ctx.getString('notes') : ctx.getRestText(2);
      erlcRepo.addWhitelist(ctx.guild.id, 'comms', id, notes, ctx.user.id);
      await auditService.log(ctx.client, { guildId: ctx.guild.id, actorId: ctx.user.id, action: 'comms_whitelist_add', details: { id, notes } });
      return ctx.reply(statusPayload({ type: 'success', title: 'Comms Whitelisted', message: `Added \`${id}\` to the comms checker whitelist.` }));
    }

    if (sub === 'unwhitelist') {
      const id = ctx.isSlash ? ctx.getString('identifier') : ctx.args[1];
      if (!id) return ctx.reply(statusPayload({ type: 'error', title: 'Missing Identifier', message: 'Provide an identifier to remove.', ephemeral: true }));
      const ok = erlcRepo.removeWhitelist(ctx.guild.id, 'comms', id);
      if (!ok) return ctx.reply(statusPayload({ type: 'warning', title: 'Not Found', message: `\`${id}\` is not on the comms whitelist.` }));
      await auditService.log(ctx.client, { guildId: ctx.guild.id, actorId: ctx.user.id, action: 'comms_whitelist_remove', details: { id } });
      return ctx.reply(statusPayload({ type: 'success', title: 'Comms Whitelist Removed', message: `Removed \`${id}\` from the comms whitelist.` }));
    }

    if (sub === 'whitelists') {
      const list = erlcRepo.listWhitelists(ctx.guild.id, 'comms');
      const body = list.length
        ? list.map((x) => `• \`${x.identifier}\` — added by <@${x.added_by}>${x.notes ? ` (${x.notes})` : ''}`).join('\n')
        : 'No comms checker whitelist entries configured.';
      return ctx.reply(statusPayload({ type: 'info', title: `Comms Whitelists (${list.length})`, message: body }));
    }

    if (sub === 'message') {
      const text = ctx.isSlash ? ctx.getString('text') : ctx.getRestText(1);
      if (!text) {
        const current = erlcRepo.getCommsMessage(ctx.guild.id);
        return ctx.reply(statusPayload({ type: 'info', title: 'Current Comms Notice', message: current }));
      }
      erlcRepo.setCommsMessage(ctx.guild.id, text);
      await auditService.log(ctx.client, { guildId: ctx.guild.id, actorId: ctx.user.id, action: 'comms_message_update', details: { text } });
      return ctx.reply(statusPayload({ type: 'success', title: 'Comms Notice Updated', message: `Updated comms checker message:\n> ${text}` }));
    }

    return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Subcommand', message: 'Use `/comms <whitelist|unwhitelist|whitelists|message>`.', ephemeral: true }));
  },
};
