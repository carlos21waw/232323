import { Router } from 'express';
import { requireOAuthSession } from '../middleware/auth.js';
import { applicationRepo } from '../../bot/database/repositories/applicationRepo.js';
import { applicationService } from '../../bot/services/applications/applicationService.js';
import { robloxService } from '../../bot/services/roblox/robloxService.js';
import { getConfig } from '../../bot/config/index.js';

export function createApplicationRouter(botClient) {
  const router = Router();

  router.get('/api/applications/questions', (_req, res) => {
    const guildId = getConfig().discord.guildId || 'default';
    const cfg = applicationRepo.getConfig(guildId);
    const questions = applicationRepo.getQuestions(guildId);
    return res.json({
      ok: true,
      enabled: Boolean(cfg.enabled),
      questions: questions.map((q) => ({
        id: q.id,
        key: q.question_key,
        prompt: q.prompt,
        required: Boolean(q.required),
        maxLength: q.max_length,
      })),
    });
  });

  router.post('/api/applications/submit', requireOAuthSession, async (req, res) => {
    const guildId = getConfig().discord.guildId || 'default';
    const { robloxUsername, answers, telemetry } = req.body || {};

    if (!Array.isArray(answers) || answers.length === 0) {
      return res.status(400).json({ ok: false, error: 'Application answers are required.' });
    }

    let robloxInput = null;
    if (robloxUsername && String(robloxUsername).trim()) {
      const rbx = await robloxService.getUserByUsername(String(robloxUsername).trim());
      if (!rbx.ok) {
        return res.status(400).json({ ok: false, error: rbx.error });
      }
      robloxInput = { id: rbx.user.id, username: rbx.user.username };
    }

    const questions = applicationRepo.getQuestions(guildId);
    const questionMap = new Map(questions.map((q) => [q.question_key, q]));
    const formattedAnswers = answers.map((a) => {
      const q = questionMap.get(String(a.key));
      return {
        key: String(a.key),
        prompt: q ? q.prompt : String(a.key),
        answer: String(a.answer || '').trim().slice(0, 2000),
      };
    });

    if (formattedAnswers.some((a) => !a.answer)) {
      return res.status(400).json({ ok: false, error: 'All required application answers must be filled out.' });
    }

    const safeTelemetry = {
      trackingSupported: true,
      startedAt: Number(telemetry?.startedAt) || Date.now(),
      durationMs: Math.max(0, Number(telemetry?.durationMs) || 0),
      pageExits: Math.max(0, Number(telemetry?.pageExits) || 0),
      pageReturns: Math.max(0, Number(telemetry?.pageReturns) || 0),
      typedChars: Math.max(0, Number(telemetry?.typedChars) || 0),
      pastedChars: Math.max(0, Number(telemetry?.pastedChars) || 0),
      pasteEvents: Math.max(0, Number(telemetry?.pasteEvents) || 0),
      notes: 'Verified browser activity recorded via WVRP Discord OAuth Application Portal.',
    };

    const result = await applicationService.submitApplication({
      client: botClient,
      guildId,
      discordUser: {
        id: req.oauthSession.discord_id,
        tag: req.oauthSession.username,
        username: req.oauthSession.username,
      },
      answers: formattedAnswers,
      source: 'oauth_portal',
      robloxInput,
      activity: safeTelemetry,
    });

    if (!result.ok) {
      return res.status(400).json({ ok: false, error: result.error });
    }

    return res.json({
      ok: true,
      applicationCode: result.application.application_code,
      saplingStatus: result.application.sapling_status,
    });
  });

  return router;
}
