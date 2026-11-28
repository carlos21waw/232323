import crypto from 'node:crypto';
import { Router } from 'express';
import { getConfig } from '../../bot/config/index.js';
import { communityRepo } from '../../bot/database/repositories/communityRepo.js';
import { requireOAuthSession } from '../middleware/auth.js';

const pendingStates = new Map();
const exchangeCodes = new Map();

export function createAuthRouter() {
  const router = Router();

  router.get('/auth/discord', (_req, res) => {
    const cfg = getConfig();
    if (!cfg.discord.clientId || !cfg.discord.clientSecret) {
      return res.status(503).json({
        ok: false,
        error: 'Discord OAuth is not configured (DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET required).',
      });
    }

    const state = crypto.randomBytes(24).toString('hex');
    pendingStates.set(state, Date.now() + 300000);

    const params = new URLSearchParams({
      client_id: cfg.discord.clientId,
      redirect_uri: cfg.discord.redirectUri,
      response_type: 'code',
      scope: 'identify',
      state,
    });

    return res.redirect(`https://discord.com/api/oauth2/authorize?${params.toString()}`);
  });

  router.get('/auth/discord/callback', async (req, res) => {
    const { code, state } = req.query;
    const stateExpiry = state ? pendingStates.get(String(state)) : null;
    if (!state || !stateExpiry || stateExpiry < Date.now()) {
      return res.status(400).send('Invalid or expired OAuth state parameter.');
    }
    pendingStates.delete(String(state));

    if (!code) {
      return res.status(400).send('Missing authorization code from Discord.');
    }

    const cfg = getConfig();
    try {
      const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: cfg.discord.clientId,
          client_secret: cfg.discord.clientSecret,
          grant_type: 'authorization_code',
          code: String(code),
          redirect_uri: cfg.discord.redirectUri,
        }),
      });

      const tokenData = await tokenRes.json();
      if (!tokenRes.ok || !tokenData.access_token) {
        return res.status(400).send('Discord OAuth token exchange failed.');
      }

      const userRes = await fetch('https://discord.com/api/users/@me', {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      const userData = await userRes.json();
      if (!userRes.ok || !userData.id) {
        return res.status(400).send('Failed to fetch Discord user profile.');
      }

      const sessionToken = crypto.randomBytes(32).toString('hex');
      communityRepo.createOAuthSession({
        sessionToken,
        discordId: userData.id,
        username: userData.username,
        globalName: userData.global_name || userData.username,
        avatar: userData.avatar || null,
        accessToken: tokenData.access_token,
        expiresAt: Date.now() + 3600000,
      });

      const oneTimeCode = crypto.randomBytes(20).toString('hex');
      exchangeCodes.set(oneTimeCode, { sessionToken, expiresAt: Date.now() + 120000 });

      return res.redirect(`/apply?auth_code=${encodeURIComponent(oneTimeCode)}`);
    } catch {
      return res.status(500).send('Discord OAuth authentication failed.');
    }
  });

  router.post('/api/auth/exchange', (req, res) => {
    const { authCode } = req.body || {};
    const entry = authCode ? exchangeCodes.get(String(authCode)) : null;
    if (!entry || entry.expiresAt < Date.now()) {
      return res.status(401).json({ ok: false, error: 'Invalid or expired exchange code.' });
    }
    exchangeCodes.delete(String(authCode));
    const session = communityRepo.getOAuthSession(entry.sessionToken);
    if (!session) {
      return res.status(401).json({ ok: false, error: 'Session unavailable.' });
    }
    return res.json({
      ok: true,
      token: entry.sessionToken,
      user: {
        id: session.discord_id,
        username: session.username,
        globalName: session.global_name,
      },
    });
  });

  router.get('/api/auth/me', requireOAuthSession, (req, res) => {
    return res.json({
      ok: true,
      user: {
        id: req.oauthSession.discord_id,
        username: req.oauthSession.username,
        globalName: req.oauthSession.global_name,
      },
    });
  });

  return router;
}
