import { logger } from '../utils/logger.js';
import { statusPayload } from '../embeds/builders/v2Builder.js';
import { systemHealthService } from '../services/monitoring/systemHealthService.js';
import { redactSecrets } from '../utils/redact.js';

export async function handleCommandError(context, err, scope = 'Command') {
  const safeMsg = redactSecrets(err?.message || 'Unexpected error');
  logger.error(scope, safeMsg, err);
  systemHealthService.logHealthEvent('handler_error', 'degraded', `[${scope}] ${safeMsg}`, {
    userId: context?.user?.id || context?.author?.id || null,
    guildId: context?.guildId || context?.guild?.id || null,
  });

  const payload = statusPayload({
    type: 'error',
    title: 'Operation Error',
    message: `An error occurred while executing this action: ${safeMsg}`,
    ephemeral: true,
  });

  if (context?.isRepliable?.()) {
    if (context.deferred || context.replied) {
      await context.followUp(payload).catch(() => null);
    } else {
      await context.reply(payload).catch(() => null);
    }
  } else if (context?.reply) {
    await context.reply(payload).catch(() => null);
  }
}

export function registerProcessErrorHandlers() {
  process.on('unhandledRejection', (reason) => {
    const msg = reason instanceof Error ? reason.message : String(reason);
    logger.error('Process', 'Unhandled promise rejection', reason);
    systemHealthService.logHealthEvent('process', 'degraded', `UnhandledRejection: ${msg}`);
  });
  process.on('uncaughtException', (err) => {
    logger.error('Process', 'Uncaught exception', err);
    systemHealthService.logHealthEvent('process', 'critical', `UncaughtException: ${err?.message || err}`);
  });
}
