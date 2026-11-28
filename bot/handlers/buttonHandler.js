import { routeButtonInteraction } from '../interactions/buttons/index.js';
import { handleCommandError } from './errorHandler.js';
import { securityService } from '../services/security/securityService.js';
import { statusPayload } from '../embeds/builders/v2Builder.js';

export async function handleButton(client, interaction) {
  try {
    const rl = await securityService.checkRateLimitAndRecord({
      client,
      guildId: interaction.guildId,
      userId: interaction.user.id,
      scope: 'button_interaction',
      maxHits: 12,
      windowMs: 10000,
    });
    if (rl.limited) {
      return interaction.reply(statusPayload({
        type: 'warning',
        title: 'Interaction Cooldown',
        message: 'You are clicking controls too rapidly. Please wait a moment.',
        ephemeral: true,
      })).catch(() => null);
    }
    await routeButtonInteraction(client, interaction);
  } catch (err) {
    await handleCommandError(interaction, err, `Button:${interaction.customId}`);
  }
}
