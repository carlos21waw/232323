import { communityRepo } from '../../bot/database/repositories/communityRepo.js';

export function requireOAuthSession(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  if (!token) {
    return res.status(401).json({ ok: false, error: 'Authentication required. Sign in with Discord.' });
  }
  const session = communityRepo.getOAuthSession(token);
  if (!session) {
    return res.status(401).json({ ok: false, error: 'Invalid or expired Discord session.' });
  }
  req.oauthSession = session;
  return next();
}
