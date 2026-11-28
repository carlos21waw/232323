import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { buildLiveSessionsPanelPayload, buildSessionPanelPayload } from '../../embeds/panels/sessionPanels.js';
import { erlcServerService } from '../../services/erlc/serverService.js';
import { erlcPlayerService } from '../../services/erlc/playerService.js';
import { communityRepo } from '../../database/repositories/communityRepo.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';

export default {
  name: 'sessionpanel',
  description: 'Post the live WVRP Sessions status hub or staff session control panel.',
  category: COMMAND_CATEGORIES.SESSIONS,
  usage: '-sessionpanel [live|controls]',
  minLevel: PERMISSION_LEVELS.HIGH_RANK,
  cooldown: 5,
  slash: new SlashCommandBuilder()
    .setName('sessionpanel')
    .setDescription('Post the WVRP Live Sessions Hub or Staff Session Controls.')
    .addStringOption((o) =>
      o.setName('mode')
        .setDescription('Panel type to post')
        .setRequired(false)
        .addChoices(
          { name: 'Live Sessions Hub (Auto-Updating)', value: 'live' },
          { name: 'Staff Control Buttons', value: 'controls' },
        )
    ),
  async execute(ctx) {
    const mode = (ctx.isSlash ? ctx.getString('mode') : ctx.args[0])?.toLowerCase() || 'live';

    if (mode === 'controls') {
      await ctx.channel.send(buildSessionPanelPayload());
      if (ctx.isSlash) {
        await ctx.reply(statusPayload({ type: 'success', title: 'Session Control Panel Posted', message: 'Posted WVRP Staff Session Control Panel.', ephemeral: true }));
      }
      return;
    }

    if (ctx.isSlash) await ctx.defer({ ephemeral: true });

    const [srvRes, playersRes, staffRes] = await Promise.all([
      erlcServerService.getServerInfo().catch(() => ({ ok: false })),
      erlcPlayerService.getPlayers().catch(() => ({ ok: false, players: [] })),
      erlcPlayerService.getOnlineStaff().catch(() => ({ ok: false, staff: [] })),
    ]);

    const srv = srvRes.ok ? srvRes.server : null;
    const now = Date.now();
    const payload = buildLiveSessionsPanelPayload({
      serverName: srv?.name || null,
      joinCode: srv?.joinKey || null,
      serverOwner: srv?.ownerId ? String(srv.ownerId) : null,
      playerCount: srv?.currentPlayers ?? (playersRes.ok ? playersRes.players.length : 0),
      queueCount: srv?.queueCount ?? 0,
      staffCount: staffRes.ok ? staffRes.staff.length : 0,
      startedAt: now,
      updatedAt: now,
      online: srvRes.ok,
    });

    const sent = await ctx.channel.send(payload);
    communityRepo.upsertSessionStatusPanel({
      guildId: ctx.guild.id,
      channelId: sent.channelId,
      messageId: sent.id,
      startedAt: now,
    });

    if (ctx.isSlash) {
      await ctx.reply(statusPayload({
        type: 'success',
        title: 'Live Sessions Panel Posted',
        message: 'Posted auto-updating WVRP Live Sessions Hub in this channel.',
        ephemeral: true,
      }));
    }
  },
};
