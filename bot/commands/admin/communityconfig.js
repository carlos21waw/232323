import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { engagementRepo } from '../../database/repositories/engagementRepo.js';
import { buildCommunityConfigPayload } from '../../embeds/panels/communityPanels.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';

export default {
  name: 'communityconfig',
  aliases: ['cconfig'],
  description: 'View or configure WVRP community welcome, goodbye, boost, tag, and milestone settings.',
  category: COMMAND_CATEGORIES.ADMIN,
  usage: '/communityconfig <view|set>',
  minLevel: PERMISSION_LEVELS.MANAGEMENT,
  cooldown: 5,
  slash: new SlashCommandBuilder()
    .setName('communityconfig')
    .setDescription('Configure WVRP community engagement automation (Management+).')
    .addSubcommand((s) => s.setName('view').setDescription('View current community engagement toggles and channel overrides.'))
    .addSubcommand((s) =>
      s.setName('set')
        .setDescription('Update community toggles or channel overrides.')
        .addBooleanOption((o) => o.setName('welcome_enabled').setDescription('Enable welcome messages').setRequired(false))
        .addBooleanOption((o) => o.setName('goodbye_enabled').setDescription('Enable goodbye messages').setRequired(false))
        .addBooleanOption((o) => o.setName('boost_enabled').setDescription('Enable boost thank-you cards').setRequired(false))
        .addBooleanOption((o) => o.setName('tag_enabled').setDescription('Enable server tag repping thank-you').setRequired(false))
        .addBooleanOption((o) => o.setName('milestones_enabled').setDescription('Enable deduped member/boost milestones').setRequired(false))
        .addChannelOption((o) => o.setName('announcements_channel').setDescription('Override announcements channel').setRequired(false))
        .addChannelOption((o) => o.setName('suggestions_channel').setDescription('Override suggestions channel').setRequired(false))
        .addChannelOption((o) => o.setName('polls_channel').setDescription('Override polls channel').setRequired(false))
        .addChannelOption((o) => o.setName('goodbye_channel').setDescription('Override goodbye channel').setRequired(false))
    ),
  async execute(ctx) {
    if (!ctx.guild) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Guild Only', message: 'This command must be run inside a server.', ephemeral: true }));
    }
    const sub = ctx.subcommand || (ctx.args[0]?.toLowerCase() === 'set' ? 'set' : 'view');
    if (sub === 'set') {
      const patch = {};
      const w = ctx.getBoolean('welcome_enabled');
      const g = ctx.getBoolean('goodbye_enabled');
      const b = ctx.getBoolean('boost_enabled');
      const t = ctx.getBoolean('tag_enabled');
      const m = ctx.getBoolean('milestones_enabled');
      const ach = ctx.getChannel('announcements_channel');
      const sch = ctx.getChannel('suggestions_channel');
      const pch = ctx.getChannel('polls_channel');
      const gch = ctx.getChannel('goodbye_channel');
      if (w !== null) patch.welcome_enabled = w;
      if (g !== null) patch.goodbye_enabled = g;
      if (b !== null) patch.boost_enabled = b;
      if (t !== null) patch.tag_enabled = t;
      if (m !== null) patch.milestones_enabled = m;
      if (ach) patch.announcements_channel_id = ach.id;
      if (sch) patch.suggestions_channel_id = sch.id;
      if (pch) patch.polls_channel_id = pch.id;
      if (gch) patch.goodbye_channel_id = gch.id;
      const updated = engagementRepo.updateConfig(ctx.guild.id, patch);
      return ctx.reply(buildCommunityConfigPayload(updated));
    }

    const cfg = engagementRepo.getConfig(ctx.guild.id);
    return ctx.reply(buildCommunityConfigPayload(cfg));
  },
};
