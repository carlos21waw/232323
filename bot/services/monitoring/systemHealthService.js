import { getDb } from '../../database/connection.js';
import { getConfig } from '../../config/index.js';
import { getChannelsConfig } from '../../config/channels.js';
import { erlcApiClient } from '../erlc/apiClient.js';
import { groqClient } from '../groq/groqClient.js';
import { saplingService } from '../sapling/saplingService.js';
import { cookieApiService } from '../tickets/cookieApiService.js';
import { bloxlinkService } from '../bloxlink/bloxlinkService.js';
import { pruneRateLimitBuckets } from '../../middleware/rateLimits.js';
import { redactSecrets } from '../../utils/redact.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { logger } from '../../utils/logger.js';
import { integrationStatusStore } from './integrationStatusStore.js';

const runtimeState = {
  gateway: {
    status: 'UNKNOWN',
    connectedAt: null,
    lastDisconnectedAt: null,
    reconnectCount: 0,
    pingMs: null,
    lastError: null,
  },
  discordRateLimits: {
    totalHits: 0,
    lastHitAt: null,
    lastRoute: null,
    lastTimeoutMs: null,
  },
  integrations: new Map(), // name -> { status, latencyMs, lastCheckedAt, lastSuccessAt, error }
  alertDedupe: new Map(),
  jobRestarters: new Map(),
};

export const systemHealthService = {
  registerJobRestarter(jobName, restartFn) {
    runtimeState.jobRestarters.set(jobName, restartFn);
  },

  recordGatewayState({ status, pingMs = null, reconnected = false, error = null }) {
    const now = Date.now();
    runtimeState.gateway.status = status;
    if (pingMs !== null) runtimeState.gateway.pingMs = pingMs;
    if (status === 'CONNECTED' && !runtimeState.gateway.connectedAt) {
      runtimeState.gateway.connectedAt = now;
    }
    if (status === 'DISCONNECTED') {
      runtimeState.gateway.lastDisconnectedAt = now;
    }
    if (reconnected) {
      runtimeState.gateway.reconnectCount += 1;
      runtimeState.gateway.connectedAt = now;
    }
    if (error) {
      runtimeState.gateway.lastError = redactSecrets(String(error));
    }
    this.logHealthEvent('gateway', status === 'CONNECTED' ? 'healthy' : 'degraded', `Gateway status: ${status}`, {
      pingMs,
      reconnectCount: runtimeState.gateway.reconnectCount,
    });
  },

  recordDiscordRateLimit(info = {}) {
    runtimeState.discordRateLimits.totalHits += 1;
    runtimeState.discordRateLimits.lastHitAt = Date.now();
    runtimeState.discordRateLimits.lastRoute = info.route || info.url || 'unknown';
    runtimeState.discordRateLimits.lastTimeoutMs = info.timeToReset ?? info.retryAfter ?? null;
    this.logHealthEvent('discord_api', 'degraded', `Discord API rate limit on ${runtimeState.discordRateLimits.lastRoute}`, {
      timeoutMs: runtimeState.discordRateLimits.lastTimeoutMs,
      global: Boolean(info.global),
    });
  },

  recordIntegrationResult(name, { ok, latencyMs = null, error = null, unconfigured = false }) {
    const prev = runtimeState.integrations.get(name) || {};
    const now = Date.now();
    const status = unconfigured ? 'UNKNOWN' : ok ? 'HEALTHY' : 'DEGRADED';
    runtimeState.integrations.set(name, {
      status,
      latencyMs: latencyMs ?? prev.latencyMs ?? null,
      lastCheckedAt: now,
      lastSuccessAt: ok ? now : (prev.lastSuccessAt ?? null),
      error: ok ? null : (error ? redactSecrets(String(error)) : prev.error || null),
    });
  },

  logHealthEvent(component, status, message, details = {}, recovered = false) {
    try {
      const db = getDb();
      db.prepare(`
        INSERT INTO system_health_events (component, status, message, details_json, recovered, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(
        String(component),
        String(status),
        redactSecrets(String(message)).slice(0, 500),
        JSON.stringify(redactSecrets(details)),
        recovered ? 1 : 0,
        Date.now()
      );
    } catch {
      // Never crash caller if telemetry DB write fails
    }
  },

  async sendCriticalAlert(client, key, title, message) {
    if (!client) return false;
    const now = Date.now();
    const lastSent = runtimeState.alertDedupe.get(key) || 0;
    if (now - lastSent < 5 * 60 * 1000) return false;
    runtimeState.alertDedupe.set(key, now);

    const channels = getChannelsConfig();
    const chId = channels.monitoringAlerts || channels.watchdogAlerts || channels.auditLogs;
    if (!chId) return false;

    const ch = await client.channels.fetch(chId).catch(() => null);
    if (!ch?.isTextBased()) return false;

    await ch.send(statusPayload({ type: 'error', title, message: redactSecrets(message) })).catch(() => null);
    return true;
  },

  recordJobStart(jobName, intervalMs) {
    try {
      const now = Date.now();
      getDb().prepare(`
        INSERT INTO job_heartbeats (job_name, interval_ms, last_started_at, last_status, updated_at)
        VALUES (?, ?, ?, 'running', ?)
        ON CONFLICT(job_name) DO UPDATE SET
          interval_ms = excluded.interval_ms,
          last_started_at = excluded.last_started_at,
          last_status = 'running',
          updated_at = excluded.updated_at
      `).run(jobName, intervalMs, now, now);
    } catch {
      // ignore
    }
  },

  recordJobFinish(jobName, ok = true, error = null) {
    try {
      const now = Date.now();
      const db = getDb();
      const prev = db.prepare('SELECT consecutive_failures FROM job_heartbeats WHERE job_name = ?').get(jobName);
      const nextFailures = ok ? 0 : ((prev?.consecutive_failures || 0) + 1);
      db.prepare(`
        UPDATE job_heartbeats
        SET last_finished_at = ?, last_status = ?, last_error = ?, consecutive_failures = ?, updated_at = ?
        WHERE job_name = ?
      `).run(now, ok ? 'ok' : 'failed', error ? redactSecrets(String(error)).slice(0, 400) : null, nextFailures, now, jobName);
      if (!ok) {
        this.logHealthEvent(`job:${jobName}`, 'degraded', `Job failed: ${error}`, { consecutiveFailures: nextFailures });
      }
    } catch {
      // ignore
    }
  },

  detectMissedJobs(now = Date.now()) {
    try {
      const rows = getDb().prepare('SELECT * FROM job_heartbeats').all();
      const missed = [];
      for (const row of rows) {
        const refTime = row.last_finished_at || row.last_started_at;
        if (!refTime) continue;
        const threshold = Math.max(row.interval_ms * 2.5, 120000);
        if (now - refTime > threshold) {
          missed.push({
            jobName: row.job_name,
            overdueMs: now - refTime,
            lastStatus: row.last_status,
            consecutiveFailures: row.consecutive_failures,
          });
        }
      }
      return missed;
    } catch {
      return [];
    }
  },

  async recordCommandExecution({ client = null, guildId = null, commandName, source = 'slash', userId = null, success = true, latencyMs = 0, errorMessage = null }) {
    try {
      const db = getDb();
      const now = Date.now();
      const safeErr = errorMessage ? redactSecrets(String(errorMessage)).slice(0, 400) : null;
      db.prepare(`
        INSERT INTO command_telemetry (guild_id, command_name, source, user_id, success, latency_ms, error_message, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(guildId, commandName, source, userId, success ? 1 : 0, Math.round(latencyMs), safeErr, now);

      if (!success) {
        this.logHealthEvent('command', 'degraded', `Command "${commandName}" (${source}) failed: ${safeErr}`, { userId });
        const recentFails = db.prepare(`
          SELECT COUNT(*) AS cnt FROM command_telemetry
          WHERE command_name = ? AND success = 0 AND created_at >= ?
        `).get(commandName, now - 10 * 60 * 1000)?.cnt || 0;

        if (recentFails >= 3) {
          await this.sendCriticalAlert(
            client,
            `cmd_fail:${commandName}`,
            `Repeated Command Failures — ${commandName}`,
            `Command \`${commandName}\` failed **${recentFails}** times in the last 10 minutes.\nLatest error: \`${safeErr || 'Unknown'}\``
          );
        }
      }
    } catch {
      // Never block command path
    }
  },

  checkDatabaseHealth() {
    const start = Date.now();
    try {
      const db = getDb();
      db.prepare('SELECT 1').get();
      const quick = db.prepare('PRAGMA quick_check').get();
      const integrity = quick ? String(Object.values(quick)[0]) : 'unknown';
      const latencyMs = Date.now() - start;
      return {
        status: integrity.toLowerCase() === 'ok' ? 'HEALTHY' : 'DEGRADED',
        latencyMs,
        integrity,
        ok: integrity.toLowerCase() === 'ok',
      };
    } catch (err) {
      return {
        status: 'OFFLINE',
        latencyMs: Date.now() - start,
        integrity: redactSecrets(err.message),
        ok: false,
      };
    }
  },

  getIntegrationsSnapshot() {
    const cfg = getConfig();
    const db = getDb();

    let erlcRow = null;
    try {
      erlcRow = db.prepare('SELECT * FROM erlc_api_status ORDER BY updated_at DESC LIMIT 1').get() || null;
    } catch {
      erlcRow = null;
    }

    const resolveExternal = (name, configured, fallbackRow = null) => {
      if (!configured) {
        return {
          name,
          status: 'UNKNOWN',
          reason: 'Not configured in .env',
          latencyMs: null,
          lastSyncAt: null,
        };
      }
      const mem = integrationStatusStore.get(name) || runtimeState.integrations.get(name);
      if (mem) {
        return {
          name,
          status: mem.status,
          latencyMs: mem.latencyMs,
          lastSyncAt: mem.lastSuccessAt,
          error: mem.error,
        };
      }
      if (fallbackRow) {
        return {
          name,
          status: fallbackRow.last_ok ? 'HEALTHY' : 'DEGRADED',
          latencyMs: fallbackRow.last_latency_ms ?? null,
          lastSyncAt: fallbackRow.last_success_at ?? null,
          error: fallbackRow.last_error || null,
        };
      }
      return {
        name,
        status: 'UNKNOWN',
        reason: 'Configured, awaiting first live request',
        latencyMs: null,
        lastSyncAt: null,
      };
    };

    const recentAi = (() => {
      try {
        return db.prepare('SELECT success, latency_ms, error_text, created_at FROM ai_activity_logs ORDER BY created_at DESC LIMIT 1').get() || null;
      } catch {
        return null;
      }
    })();

    const groqFallback = recentAi
      ? { last_ok: recentAi.success, last_latency_ms: recentAi.latency_ms, last_success_at: recentAi.success ? recentAi.created_at : null, last_error: recentAi.error_text }
      : null;

    return [
      resolveExternal('ER:LC API v2', erlcApiClient.isConfigured(), erlcRow),
      resolveExternal('Groq AI', groqClient.isConfigured(), groqFallback),
      resolveExternal('Sapling AI', saplingService.isConfigured()),
      resolveExternal('CookieAPI', cookieApiService.isConfigured()),
      resolveExternal('Bloxlink', bloxlinkService.isConfigured()),
      resolveExternal('Roblox Open API', Boolean(cfg.roblox.openCloudKey || cfg.roblox.groupId)),
    ];
  },

  async runSafeSelfHealing(client) {
    const actions = [];

    // 1. Prune expired in-memory rate-limit buckets (idempotent & safe)
    const prunedBuckets = pruneRateLimitBuckets();
    if (prunedBuckets > 0) {
      actions.push(`Pruned ${prunedBuckets} expired rate-limit buckets`);
    }

    // 2. Safe SQLite WAL passive checkpoint (never replays mutations)
    try {
      getDb().pragma('wal_checkpoint(PASSIVE)');
      actions.push('Executed SQLite PASSIVE WAL checkpoint');
    } catch (err) {
      this.logHealthEvent('self_heal', 'degraded', `WAL checkpoint skipped: ${err.message}`);
    }

    // 3. Restart missed background loops safely if a restarter hook is registered
    const missed = this.detectMissedJobs();
    for (const m of missed) {
      const restarter = runtimeState.jobRestarters.get(m.jobName);
      if (typeof restarter === 'function' && client) {
        try {
          restarter(client);
          actions.push(`Restarted stalled polling timer: ${m.jobName}`);
          this.logHealthEvent('self_heal', 'healthy', `Restarted stalled job loop ${m.jobName}`, m, true);
        } catch (err) {
          this.logHealthEvent('self_heal', 'degraded', `Failed restarting ${m.jobName}: ${err.message}`);
        }
      }
    }

    logger.info('SelfHeal', `Completed safe self-healing pass (${actions.length} action(s)).`);
    return { ok: true, actions, missedJobsDetected: missed.length };
  },

  getFullHealthReport(client = null) {
    const db = getDb();
    const dbHealth = this.checkDatabaseHealth();
    const integrations = this.getIntegrationsSnapshot();
    const missedJobs = this.detectMissedJobs();
    const heartbeats = (() => {
      try {
        return db.prepare('SELECT * FROM job_heartbeats ORDER BY job_name ASC').all();
      } catch {
        return [];
      }
    })();

    const cmdStats = (() => {
      try {
        const since = Date.now() - 24 * 60 * 60 * 1000;
        const agg = db.prepare(`
          SELECT
            COUNT(*) AS total,
            SUM(CASE WHEN success = 1 THEN 1 ELSE 0 END) AS succeeded,
            SUM(CASE WHEN success = 0 THEN 1 ELSE 0 END) AS failed,
            AVG(latency_ms) AS avg_latency
          FROM command_telemetry WHERE created_at >= ?
        `).get(since);
        const topFailed = db.prepare(`
          SELECT command_name, COUNT(*) AS failures
          FROM command_telemetry
          WHERE success = 0 AND created_at >= ?
          GROUP BY command_name
          ORDER BY failures DESC
          LIMIT 5
        `).all(since);
        return {
          total24h: agg?.total || 0,
          succeeded24h: agg?.succeeded || 0,
          failed24h: agg?.failed || 0,
          avgLatencyMs: agg?.avg_latency ? Math.round(agg.avg_latency) : null,
          topFailed,
        };
      } catch {
        return { total24h: 0, succeeded24h: 0, failed24h: 0, avgLatencyMs: null, topFailed: [] };
      }
    })();

    const dmStats = (() => {
      try {
        const failed24h = db.prepare("SELECT COUNT(*) AS cnt FROM dm_notifications WHERE status = 'failed' AND created_at >= ?")
          .get(Date.now() - 24 * 60 * 60 * 1000)?.cnt || 0;
        return { failed24h };
      } catch {
        return { failed24h: 0 };
      }
    })();

    const recentExceptions = (() => {
      try {
        return db.prepare("SELECT component, status, message, created_at FROM system_health_events WHERE status != 'healthy' ORDER BY created_at DESC LIMIT 8").all();
      } catch {
        return [];
      }
    })();

    const livePing = client?.ws?.ping;
    const gatewayUptimeMs = runtimeState.gateway.connectedAt
      ? Math.max(0, Date.now() - runtimeState.gateway.connectedAt)
      : (client?.uptime ?? null);

    let overallStatus = 'HEALTHY';
    if (!dbHealth.ok || runtimeState.gateway.status === 'DISCONNECTED') {
      overallStatus = 'CRITICAL';
    } else if (
      missedJobs.length > 0 ||
      cmdStats.failed24h > 5 ||
      integrations.some((i) => i.status === 'DEGRADED')
    ) {
      overallStatus = 'DEGRADED';
    } else if (runtimeState.gateway.status === 'UNKNOWN' && integrations.every((i) => i.status === 'UNKNOWN')) {
      overallStatus = 'STANDBY / PARTIAL UNKNOWN';
    }

    return {
      overallStatus,
      gateway: {
        status: client?.isReady?.() ? 'CONNECTED' : runtimeState.gateway.status,
        pingMs: Number.isFinite(livePing) && livePing >= 0 ? Math.round(livePing) : runtimeState.gateway.pingMs,
        uptimeMs: gatewayUptimeMs,
        reconnectCount: runtimeState.gateway.reconnectCount,
        lastError: runtimeState.gateway.lastError,
      },
      database: dbHealth,
      integrations,
      jobs: {
        heartbeats,
        missedJobs,
      },
      commands: cmdStats,
      dms: dmStats,
      discordRateLimits: runtimeState.discordRateLimits,
      recentExceptions,
    };
  },
};
