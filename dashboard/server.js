import express from 'express';
import path from 'node:path';
import { getConfig } from '../bot/config/index.js';
import { createAuthRouter } from './routes/authRoutes.js';
import { createApplicationRouter } from './routes/applicationRoutes.js';
import { createTranscriptRouter } from './routes/transcriptRoutes.js';
import { createHealthRouter } from './routes/healthRoutes.js';
import { logger } from '../bot/utils/logger.js';

export function createPortalApp(botClient = null) {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '512kb' }));

  app.use(createAuthRouter());
  app.use(createApplicationRouter(botClient));
  app.use(createTranscriptRouter(botClient));
  app.use(createHealthRouter(botClient));

  app.get('/apply', (_req, res) => {
    res.sendFile(path.resolve(process.cwd(), 'dashboard/public/apply.html'));
  });

  app.get('/', (_req, res) => {
    res.json({
      service: 'West Virginia Roleplay (WVRP) Discord Bot & OAuth Application Portal',
      portal: '/apply',
      health: '/api/health',
    });
  });

  return app;
}

export function startPortalServer(botClient = null) {
  const cfg = getConfig();
  const app = createPortalApp(botClient);
  const server = app.listen(cfg.portal.port, '0.0.0.0', () => {
    logger.info('Portal', `WVRP OAuth Portal & Health Server listening on port ${cfg.portal.port}`);
  });
  return server;
}
