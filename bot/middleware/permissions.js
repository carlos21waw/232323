import { staffRepo } from '../database/repositories/staffRepo.js';
import { getMemberPermissionLevel } from '../utils/permissions.js';
import { PERMISSION_LABELS } from '../../shared/constants/index.js';

export function checkAccess(member, guildId, userId, requiredLevel = 0) {
  if (guildId && staffRepo.hasActiveBlacklist(guildId, userId, 'gban')) {
    return { allowed: false, reason: 'You are globally banned from West Virginia Roleplay systems.' };
  }
  if (guildId && staffRepo.hasActiveBlacklist(guildId, userId, 'bot')) {
    return { allowed: false, reason: 'You are blacklisted from using WVRP bot commands.' };
  }
  const userLevel = getMemberPermissionLevel(member);
  if (userLevel < requiredLevel) {
    const label = PERMISSION_LABELS[requiredLevel] || 'Authorized Staff';
    return {
      allowed: false,
      reason: `Insufficient permissions. Required role level: **${label}**.`,
    };
  }
  return { allowed: true, userLevel };
}
