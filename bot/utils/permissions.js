import { PermissionFlagsBits } from 'discord.js';
import { PERMISSION_LEVELS, PERMISSION_LABELS } from '../../shared/constants/index.js';
import { getRolesConfig } from '../config/roles.js';

export function getMemberPermissionLevel(member) {
  if (!member) return PERMISSION_LEVELS.MEMBER;
  const rolesConfig = getRolesConfig();
  const memberRoleIds = member.roles?.cache ? new Set(member.roles.cache.keys()) : new Set();
  const hasAny = (list) => list.some((id) => memberRoleIds.has(id));

  if ((member.guild?.ownerId && member.id && member.guild.ownerId === member.id) || hasAny(rolesConfig.directive)) {
    return PERMISSION_LEVELS.DIRECTIVE;
  }
  if (member.permissions?.has(PermissionFlagsBits.Administrator) || hasAny(rolesConfig.management)) {
    return PERMISSION_LEVELS.MANAGEMENT;
  }
  if (hasAny(rolesConfig.highRank)) {
    return PERMISSION_LEVELS.HIGH_RANK;
  }
  if (hasAny(rolesConfig.reviewer)) {
    return PERMISSION_LEVELS.REVIEWER;
  }
  if (hasAny(rolesConfig.staff)) {
    return PERMISSION_LEVELS.STAFF;
  }
  if (hasAny(rolesConfig.trialStaff)) {
    return PERMISSION_LEVELS.TRIAL_STAFF;
  }
  return PERMISSION_LEVELS.MEMBER;
}

export function hasPermissionLevel(member, requiredLevel = PERMISSION_LEVELS.MEMBER) {
  return getMemberPermissionLevel(member) >= requiredLevel;
}

export function isStaffMember(member) {
  return hasPermissionLevel(member, PERMISSION_LEVELS.TRIAL_STAFF);
}

export function isReviewer(member) {
  if (!member) return false;
  const rolesConfig = getRolesConfig();
  const memberRoleIds = member.roles?.cache ? new Set(member.roles.cache.keys()) : new Set();
  if (rolesConfig.reviewer.some((id) => memberRoleIds.has(id))) return true;
  return hasPermissionLevel(member, PERMISSION_LEVELS.MANAGEMENT);
}

export function isDirective(member) {
  return hasPermissionLevel(member, PERMISSION_LEVELS.DIRECTIVE);
}

export function getPermissionLabel(level) {
  return PERMISSION_LABELS[level] || 'Member';
}
