import { routeSelectMenuInteraction } from '../interactions/selectMenus/index.js';
import { handleCommandError } from './errorHandler.js';
import { securityService } from '../services/security/securityService.js';
import { statusPayload } from '../embeds/builders/v2Builder.js';

export async function handleSelectMenu(client, interaction) {
  try {
    const rl = await securityService.checkRateLimitAndRecord({
      client,
      guildId: interaction.guildId,
      userId: interaction.user.id,
      scope: 'select_menu',
      maxHits: 12,
      windowMs: 10000,
    });
    if (rl.limited) {
      return interaction.reply(statusPayload({
        type: 'warning',
        title: 'Interaction Cooldown',
        message: 'Too many menu selections. Please wait a moment.',
        ephemeral: true,
      })).catch(() => null);
    }
    await routeSelectMenuInteraction(client, interaction);
  } catch (err) {
    await handleCommandError(interaction, err, `SelectMenu:${interaction.customId}`);
  }
}
