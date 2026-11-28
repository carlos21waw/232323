import crypto from 'node:crypto';
import { staffRepo } from '../../database/repositories/staffRepo.js';
import { getRolesConfig } from '../../config/roles.js';
import { getChannelsConfig } from '../../config/channels.js';
import { INFRACTION_TYPES } from '../../../shared/constants/index.js';
import { auditService } from '../logging/auditService.js';

export const staffService = {
  async issueInfraction({ client, guild, targetUser, issuerUser, type, reason }) {
    const caseCode = `INF-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const rolesRemoved = [];

    if (type === INFRACTION_TYPES.TERMINATION || type === INFRACTION_TYPES.RETIREMENT) {
      const rolesCfg = getRolesConfig();
      const allStaffRoles = new Set([
        ...rolesCfg.trialStaff,
        ...rolesCfg.staff,
        ...rolesCfg.reviewer,
        ...rolesCfg.highRank,
        ...rolesCfg.management,
      ]);
      const member = await guild.members.fetch(targetUser.id).catch(() => null);
      if (member) {
        const toRemove = member.roles.cache.filter((r) => allStaffRoles.has(r.id)).map((r) => r.id);
        if (toRemove.length > 0) {
          await member.roles.remove(toRemove, `WVRP ${type}: ${reason}`).then(() => {
            rolesRemoved.push(...toRemove);
          }).catch(() => null);
        }
      }
      staffRepo.upsertStaffRecord(guild.id, targetUser.id, type, 'inactive');
    }

    const infraction = staffRepo.createInfraction({
      caseCode,
      guildId: guild.id,
      targetUserId: targetUser.id,
      issuerUserId: issuerUser.id,
      type,
      reason,
      rolesRemoved,
    });

    await auditService.log(client, {
      guildId: guild.id,
      actorId: issuerUser.id,
      action: `infraction_${type}`,
      targetId: targetUser.id,
      details: { caseCode, reason, rolesRemoved },
      channelOverrideId: getChannelsConfig().infractionLogs,
    });

    return { ok: true, infraction, rolesRemoved };
  },

  async issuePromotion({ client, guild, targetUser, issuerUser, actionType = 'promotion', newRank, oldRank = null, reason }) {
    const promoCode = `PRO-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const promotion = staffRepo.createPromotion({
      promoCode,
      guildId: guild.id,
      targetUserId: targetUser.id,
      issuerUserId: issuerUser.id,
      actionType,
      oldRank,
      newRank,
      reason,
    });

    await auditService.log(client, {
      guildId: guild.id,
      actorId: issuerUser.id,
      action: actionType,
      targetId: targetUser.id,
      details: { promoCode, oldRank, newRank, reason },
      channelOverrideId: getChannelsConfig().promotionLogs,
    });

    return { ok: true, promotion };
  },
};
