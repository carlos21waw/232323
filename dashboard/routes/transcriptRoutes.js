import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { requireOAuthSession } from '../middleware/auth.js';
import { ticketRepo } from '../../bot/database/repositories/ticketRepo.js';
import { isStaffMember } from '../../bot/utils/permissions.js';
import { getConfig } from '../../bot/config/index.js';

const TRANSCRIPT_BASE_DIR = path.resolve(process.cwd(), 'data/transcripts');

export function createTranscriptRouter(botClient) {
  const router = Router();

  router.get('/api/transcripts/:ticketCode', requireOAuthSession, async (req, res) => {
    const code = String(req.params.ticketCode || '').trim().toUpperCase();
    if (!/^WVRP-[A-F0-9]{6}$/.test(code)) {
      return res.status(400).json({ ok: false, error: 'Invalid ticket code format.' });
    }

    const transcript = ticketRepo.getTranscriptByCode(code);
    if (!transcript) {
      return res.status(404).json({ ok: false, error: 'Transcript not found.' });
    }

    let authorized = transcript.opener_id === req.oauthSession.discord_id;
    if (!authorized && botClient) {
      const guildId = getConfig().discord.guildId;
      const guild = guildId ? await botClient.guilds.fetch(guildId).catch(() => null) : null;
      const member = guild ? await guild.members.fetch(req.oauthSession.discord_id).catch(() => null) : null;
      if (member && isStaffMember(member)) {
        authorized = true;
      }
    }

    if (!authorized) {
      return res.status(403).json({ ok: false, error: 'Access denied. Only the ticket opener or authorized WVRP staff may view this transcript.' });
    }

    const resolvedPath = path.resolve(transcript.file_path);
    if (!resolvedPath.startsWith(TRANSCRIPT_BASE_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
      return res.status(404).json({ ok: false, error: 'Transcript file is unavailable.' });
    }

    return res.sendFile(resolvedPath);
  });

  return router;
}
