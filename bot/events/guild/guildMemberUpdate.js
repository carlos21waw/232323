import { Events } from 'discord.js';
import { getChannelsConfig } from '../../config/channels.js';
import { engagementRepo } from '../../database/repositories/engagementRepo.js';
import { engagementService } from '../../services/community/engagementService.js';
import { buildBoostPayload, buildServerTagPayload } from '../../embeds/panels/communityPanels.js';

export default {
  name: Events.GuildMemberUpdate,
  async execute(client, oldMember, newMember) {
    const channels = getChannelsConfig();
    const cfg = engagementRepo.getConfig(newMember.guild.id);

    const wasBoosting = Boolean(oldMember.premiumSince);
    const isBoosting = Boolean(newMember.premiumSince);
    if (!wasBoosting && isBoosting && cfg.boost_enabled) {
      const chId = channels.boost;
      if (chId) {
        const ch = await client.channels.fetch(chId).catch(() => null);
        if (ch?.isTextBased()) {
          await ch.send(buildBoostPayload(newMember, newMember.guild.premiumSubscriptionCount || 1)).catch(() => null);
        }
      }
      await engagementService.checkAndSendMilestone({
        client,
        guild: newMember.guild,
        milestoneType: 'boosts',
        currentValue: newMember.guild.premiumSubscriptionCount || 0,
      }).catch(() => null);
    }

    if (cfg.tag_enabled) {
      const oldTagGuild = oldMember.user?.primaryGuild?.identityGuildId || null;
      const newTagGuild = newMember.user?.primaryGuild?.identityGuildId || null;
      const equippedHere = newTagGuild === newMember.guild.id && oldTagGuild !== newMember.guild.id;
      if (equippedHere) {
        const chId = channels.welcome || channels.boost;
        if (chId) {
          const ch = await client.channels.fetch(chId).catch(() => null);
          if (ch?.isTextBased()) {
            await ch.send(buildServerTagPayload(newMember)).catch(() => null);
          }
        }
      }
    }
  },
};
