import { erlcApiClient } from './apiClient.js';
import { erlcRepo } from '../../database/repositories/erlcRepo.js';
import { auditRepo } from '../../database/repositories/auditRepo.js';

export const erlcCommandService = {
  async executeCommand({ guildId = null, executorId, command }) {
    const cleanCmd = String(command || '').trim();
    if (!cleanCmd) {
      return { ok: false, error: 'Command string cannot be empty.' };
    }
    const normalized = cleanCmd.startsWith(':') ? cleanCmd : `:${cleanCmd}`;
    if (normalized.length > 250) {
      return { ok: false, error: 'ER:LC server command exceeds 250 character limit.' };
    }

    const res = await erlcApiClient.request('/server/command', {
      method: 'POST',
      body: { command: normalized },
      cacheTtlMs: 0,
      allowRetry: false,
    });

    erlcRepo.recordCommandExecution({
      guildId,
      executorId,
      commandText: normalized,
      success: res.ok,
      statusCode: res.status,
      responseText: res.ok ? 'Executed' : res.error,
    });

    auditRepo.log({
      guildId,
      actorId: executorId,
      action: 'erlc_command_executed',
      details: { command: normalized, ok: res.ok, status: res.status },
    });

    if (!res.ok) {
      return { ok: false, error: res.error, status: res.status };
    }
    return { ok: true, command: normalized, status: res.status };
  },

  async announce({ guildId = null, executorId, message }) {
    const text = String(message || '').trim();
    if (!text) return { ok: false, error: 'Announcement message cannot be empty.' };
    if (text.length > 200) return { ok: false, error: 'Announcement message must be 200 characters or fewer.' };
    return this.executeCommand({ guildId, executorId, command: `:h ${text}` });
  },
};
