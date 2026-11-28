import crypto from 'node:crypto';
import { groqClient } from '../groq/groqClient.js';
import { watchdogRepo } from '../../database/repositories/watchdogRepo.js';
import { erlcRepo } from '../../database/repositories/erlcRepo.js';
import { communityRepo } from '../../database/repositories/communityRepo.js';
import { auditRepo } from '../../database/repositories/auditRepo.js';

export const watchdogService = {
  detectRuleCandidates(guildId) {
    const kills = erlcRepo.recentKills(40);
    const modLogs = erlcRepo.recentModLogs(30);
    const candidates = [];

    const nowSec = Math.floor(Date.now() / 1000);
    const killsByPlayer = new Map();
    for (const k of kills) {
      if (nowSec - k.timestamp_raw > 600) continue; // Last 10 minutes
      const arr = killsByPlayer.get(k.killer) || [];
      arr.push(k);
      killsByPlayer.set(k.killer, arr);
    }

    for (const [killer, list] of killsByPlayer.entries()) {
      if (killer && killer !== 'Unknown' && list.length >= 3) {
        candidates.push({
          playerUsername: killer.split(':')[0],
          playerId: killer.split(':')[1] || null,
          category: 'Potential RDM / Rapid Kill Pattern',
          severity: list.length >= 5 ? 'high' : 'medium',
          eventTimestamp: list[0].timestamp_raw * 1000,
          evidence: list.map((x) => ({
            type: 'kill_log',
            killer: x.killer,
            victim: x.victim,
            timestamp: x.timestamp_raw,
          })),
          summary: `${killer} recorded ${list.length} kills within 10 minutes.`,
        });
      }
    }

    const recentExisting = watchdogRepo.listRecent(guildId, 20);
    const activeFingerprints = new Set(recentExisting.map((i) => `${i.player_username}:${i.category}:${Math.floor(i.event_timestamp / 600000)}`));

    return candidates.filter((c) => {
      const key = `${c.playerUsername}:${c.category}:${Math.floor(c.eventTimestamp / 600000)}`;
      return !activeFingerprints.has(key);
    });
  },

  async runAnalysis({ guildId }) {
    const aiCfg = communityRepo.getAiConfig(guildId);
    if (!aiCfg.watchdog_enabled) {
      return { ok: false, error: 'Watchdog monitoring is disabled for this server.', created: [] };
    }

    const candidates = this.detectRuleCandidates(guildId);
    if (candidates.length === 0) {
      return { ok: true, created: [], message: 'No new suspicious ER:LC activity patterns detected from verified logs.' };
    }

    const created = [];
    for (const cand of candidates) {
      let aiAnalysis = 'Groq AI analysis unavailable; flagging strictly from verified ER:LC API log counts.';
      let confidence = 0.55;

      if (groqClient.isConfigured()) {
        const prompt = [
          {
            role: 'system',
            content: 'You are WVRP Watchdog AI. Analyze ONLY the verified ER:LC API logs provided. Distinguish clearly between verified log facts and potential concern. Never invent evidence or recommend automatic bans without staff review. Respond in JSON with keys: analysis (string, max 350 chars), confidence (number 0-1), severity ("low"|"medium"|"high").',
          },
          {
            role: 'user',
            content: JSON.stringify({
              player: cand.playerUsername,
              category: cand.category,
              verifiedEvidence: cand.evidence,
            }),
          },
        ];

        const aiRes = await groqClient.chatCompletion({
          messages: prompt,
          temperature: 0.1,
          maxTokens: 250,
          responseFormat: { type: 'json_object' },
        });

        if (aiRes.ok) {
          try {
            const parsed = JSON.parse(aiRes.content);
            if (parsed.analysis) aiAnalysis = String(parsed.analysis).slice(0, 500);
            if (typeof parsed.confidence === 'number') confidence = Math.max(0, Math.min(1, parsed.confidence));
            if (['low', 'medium', 'high'].includes(parsed.severity)) cand.severity = parsed.severity;
          } catch {
            aiAnalysis = aiRes.content.slice(0, 500);
          }
          auditRepo.logAiActivity({
            guildId,
            feature: 'watchdog',
            promptSummary: cand.summary,
            responseSummary: aiAnalysis.slice(0, 120),
            success: true,
            latencyMs: aiRes.latencyMs || 0,
          });
        } else {
          auditRepo.logAiActivity({
            guildId,
            feature: 'watchdog',
            promptSummary: cand.summary,
            success: false,
            errorText: aiRes.error,
          });
        }
      }

      const incidentCode = `WD-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const incident = watchdogRepo.createIncident({
        incidentCode,
        guildId,
        playerUsername: cand.playerUsername,
        playerId: cand.playerId,
        category: cand.category,
        severity: cand.severity,
        confidence,
        summary: cand.summary,
        evidence: cand.evidence,
        aiAnalysis,
        eventTimestamp: cand.eventTimestamp,
      });
      created.push(incident);
    }

    return { ok: true, created };
  },
};
