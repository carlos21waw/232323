import { routeModalInteraction } from '../interactions/modals/index.js';
import { handleCommandError } from './errorHandler.js';
import { securityService } from '../services/security/securityService.js';
import { statusPayload } from '../embeds/builders/v2Builder.js';

export async function handleModal(client, interaction) {
  try {
    const rl = await securityService.checkRateLimitAndRecord({
      client,
      guildId: interaction.guildId,
      userId: interaction.user.id,
      scope: 'modal_submit',
      maxHits: 6,
      windowMs: 15000,
    });
    if (rl.limited) {
      return interaction.reply(statusPayload({
        type: 'warning',
        title: 'Rate Limit Active',
        message: 'Too many form submissions in a short period. Please wait a moment.',
        ephemeral: true,
      })).catch(() => null);
    }
    await routeModalInteraction(client, interaction);
  } catch (err) {
    await handleCommandError(interaction, err, `Modal:${interaction.customId}`);
  }
}
