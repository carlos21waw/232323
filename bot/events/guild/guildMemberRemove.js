import { Events } from 'discord.js';
import { getChannelsConfig } from '../../config/channels.js';
import { engagementRepo } from '../../database/repositories/engagementRepo.js';
import { buildGoodbyePayload } from '../../embeds/panels/communityPanels.js';

export default {
  name: Events.GuildMemberRemove,
  async execute(client, member) {
    if (!member?.guild) return;
    const cfg = engagementRepo.getConfig(member.guild.id);
    if (!cfg.goodbye_enabled) return;

    const channels = getChannelsConfig();
    const chId = cfg.goodbye_channel_id || channels.goodbye || channels.welcome;
    if (!chId) return;

    const ch = await client.channels.fetch(chId).catch(() => null);
    if (!ch?.isTextBased()) return;
    await ch.send(buildGoodbyePayload(member, member.guild.memberCount)).catch(() => null);
  },
};
