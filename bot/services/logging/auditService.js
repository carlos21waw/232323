import { auditRepo } from '../../database/repositories/auditRepo.js';
import { getChannelsConfig } from '../../config/channels.js';
import { createWvrpContainer, buildV2Payload } from '../../embeds/builders/v2Builder.js';
import { getBrandingConfig } from '../../config/branding.js';

export const auditService = {
  async log(client, { guildId, actorId, action, targetId = null, details = null, channelOverrideId = null }) {
    auditRepo.log({ guildId, actorId, action, targetId, details });
    if (!client || !guildId) return;

    const channels = getChannelsConfig();
    const targetChannelId = channelOverrideId || channels.auditLogs;
    if (!targetChannelId) return;

    const ch = await client.channels.fetch(targetChannelId).catch(() => null);
    if (!ch || !ch.isTextBased()) return;

    const branding = getBrandingConfig();
    const lines = [
      `**Action:** \`${action}\``,
      `**Actor:** <@${actorId}> (\`${actorId}\`)`,
    ];
    if (targetId) lines.push(`**Target:** <@${targetId}> (\`${targetId}\`)`);
    if (details) lines.push(`**Details:** \`\`\`json\n${JSON.stringify(details, null, 2).slice(0, 800)}\n\`\`\``);

    const container = createWvrpContainer({
      title: 'WVRP Audit Log',
      body: lines.join('\n'),
      color: branding.colors.secondary,
    });
    await ch.send(buildV2Payload({ containers: [container] })).catch(() => null);
  },
};
