import crypto from 'node:crypto';
import { erlcApiClient } from './apiClient.js';
import { erlcRepo } from '../../database/repositories/erlcRepo.js';

function makeFingerprint(prefix, item) {
  return crypto.createHash('sha256').update(`${prefix}:${JSON.stringify(item)}`).digest('hex');
}

export const erlcLogService = {
  async fetchAndStoreAll() {
    const [killsRes, joinsRes, modRes, vehiclesRes, callsRes] = await Promise.all([
      erlcApiClient.request('/server/killlogs', { cacheTtlMs: 8000 }),
      erlcApiClient.request('/server/joinlogs', { cacheTtlMs: 8000 }),
      erlcApiClient.request('/server/commandlogs', { cacheTtlMs: 8000 }),
      erlcApiClient.request('/server/vehicles', { cacheTtlMs: 10000 }),
      erlcApiClient.request('/server/modcalls', { cacheTtlMs: 8000 }),
    ]);

    const newKills = [];
    if (killsRes.ok && Array.isArray(killsRes.data)) {
      for (const item of killsRes.data) {
        const fp = makeFingerprint('kill', item);
        const inserted = erlcRepo.insertKillLog({
          fingerprint: fp,
          killer: item.Killer || 'Unknown',
          victim: item.Killed || item.Victim || 'Unknown',
          timestampRaw: Number(item.Timestamp) || Math.floor(Date.now() / 1000),
          raw: item,
        });
        if (inserted) newKills.push(item);
      }
    }

    const newJoins = [];
    if (joinsRes.ok && Array.isArray(joinsRes.data)) {
      for (const item of joinsRes.data) {
        const fp = makeFingerprint('join', item);
        const inserted = erlcRepo.insertJoinLog({
          fingerprint: fp,
          player: item.Player || 'Unknown',
          joinType: item.Join ? 'join' : 'leave',
          timestampRaw: Number(item.Timestamp) || Math.floor(Date.now() / 1000),
          raw: item,
        });
        if (inserted) newJoins.push(item);
      }
    }

    const newMods = [];
    if (modRes.ok && Array.isArray(modRes.data)) {
      for (const item of modRes.data) {
        const fp = makeFingerprint('cmd', item);
        const inserted = erlcRepo.insertModLog({
          fingerprint: fp,
          moderator: item.Player || 'System',
          action: item.Command || 'Command',
          reason: null,
          timestampRaw: Number(item.Timestamp) || Math.floor(Date.now() / 1000),
          raw: item,
        });
        if (inserted) newMods.push(item);
      }
    }

    const newVehicles = [];
    if (vehiclesRes.ok && Array.isArray(vehiclesRes.data)) {
      for (const item of vehiclesRes.data) {
        const fp = makeFingerprint('veh', item);
        const inserted = erlcRepo.insertVehicleEvent({
          fingerprint: fp,
          owner: item.Owner || 'Unknown',
          vehicleName: item.Name || 'Unknown',
          texture: item.Texture || null,
          raw: item,
        });
        if (inserted) newVehicles.push(item);
      }
    }

    const newCalls = [];
    if (callsRes.ok && Array.isArray(callsRes.data)) {
      for (const item of callsRes.data) {
        const fp = makeFingerprint('call', item);
        const inserted = erlcRepo.insertEmergencyCall({
          fingerprint: fp,
          caller: item.Caller || 'Unknown',
          position: item.Position || null,
          callText: item.Text || item.Caller || 'Emergency Call',
          raw: item,
        });
        if (inserted) newCalls.push(item);
      }
    }

    return {
      kills: { ok: killsRes.ok, error: killsRes.error, items: killsRes.data || [], newlyStored: newKills },
      joins: { ok: joinsRes.ok, error: joinsRes.error, items: joinsRes.data || [], newlyStored: newJoins },
      commands: { ok: modRes.ok, error: modRes.error, items: modRes.data || [], newlyStored: newMods },
      vehicles: { ok: vehiclesRes.ok, error: vehiclesRes.error, items: vehiclesRes.data || [], newlyStored: newVehicles },
      calls: { ok: callsRes.ok, error: callsRes.error, items: callsRes.data || [], newlyStored: newCalls },
    };
  },
};
