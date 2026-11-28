import { Events } from 'discord.js';
import { getChannelsConfig } from '../../config/channels.js';
import { engagementRepo } from '../../database/repositories/engagementRepo.js';
import { engagementService } from '../../services/community/engagementService.js';
import { buildWelcomePayload } from '../../embeds/panels/communityPanels.js';

export default {
  name: Events.GuildMemberAdd,
  async execute(client, member) {
    const cfg = engagementRepo.getConfig(member.guild.id);
    if (cfg.welcome_enabled) {
      const chId = getChannelsConfig().welcome;
      if (chId) {
        const ch = await client.channels.fetch(chId).catch(() => null);
        if (ch?.isTextBased()) {
          await ch.send(buildWelcomePayload(member, member.guild.memberCount)).catch(() => null);
        }
      }
    }

    await engagementService.checkAndSendMilestone({
      client,
      guild: member.guild,
      milestoneType: 'members',
      currentValue: member.guild.memberCount,
    }).catch(() => null);
  },
};
