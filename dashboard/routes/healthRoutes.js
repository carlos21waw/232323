import { Router } from 'express';
import { erlcHealthService } from '../../bot/services/erlc/healthService.js';
import { groqClient } from '../../bot/services/groq/groqClient.js';

export function createHealthRouter(botClient) {
  const router = Router();

  router.get('/api/health', (_req, res) => {
    const erlc = erlcHealthService.getSummary();
    return res.json({
      ok: true,
      community: 'West Virginia Roleplay (WVRP)',
      botReady: Boolean(botClient?.isReady?.()),
      registeredCommands: botClient?.commands?.size ?? 0,
      erlcConfigured: erlc.configured,
      groqConfigured: groqClient.isConfigured(),
      uptimeSeconds: Math.floor(process.uptime()),
    });
  });

  return router;
}
