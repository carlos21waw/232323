import crypto from 'node:crypto';
import { robloxService } from '../roblox/robloxService.js';
import { communityRepo } from '../../database/repositories/communityRepo.js';
import { erlcRepo } from '../../database/repositories/erlcRepo.js';
import { getRolesConfig } from '../../config/roles.js';
import { getChannelsConfig } from '../../config/channels.js';
import { auditService } from '../logging/auditService.js';

export const verificationService = {
  async initiateVerification({ discordUser, robloxUsername }) {
    const lookup = await robloxService.getUserByUsername(robloxUsername);
    if (!lookup.ok) return lookup;

    const code = `WVRP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const record = communityRepo.createVerificationCode({
      discordId: discordUser.id,
      robloxId: lookup.user.id,
      robloxUsername: lookup.user.username,
      code,
    });

    return {
      ok: true,
      code: record.code,
      robloxUser: lookup.user,
      expiresAt: record.expires_at,
    };
  },

  async confirmVerification({ client, guild, member }) {
    const pending = communityRepo.getVerificationCode(member.id);
    if (!pending) {
      return {
        ok: false,
        error: 'No active verification code found (or it expired). Press **Sign in with Roblox** or **Manual verification** to generate a new code.',
      };
    }

    const profileRes = await robloxService.getUserById(pending.roblox_id);
    if (!profileRes.ok) {
      return { ok: false, error: profileRes.error };
    }

    const bio = String(profileRes.user.description || '');
    if (!bio.includes(pending.code)) {
      return {
        ok: false,
        error: `Could not find verification code \`${pending.code}\` in **${profileRes.user.username}**'s Roblox profile About/Description. Please add it, save your Roblox profile, and press **Confirm** again.`,
      };
    }

    communityRepo.upsertRobloxAccount({
      discordId: member.id,
      robloxId: profileRes.user.id,
      robloxUsername: profileRes.user.username,
      displayName: profileRes.user.displayName,
      verifiedVia: 'roblox_bio',
    });
    erlcRepo.upsertAccountMapping(
      member.id,
      profileRes.user.id,
      profileRes.user.username,
      member.id
    );
    communityRepo.deleteVerificationCode(member.id);

    const rolesCfg = getRolesConfig();
    let roleAssigned = false;
    if (rolesCfg.verified && guild.roles.cache.has(rolesCfg.verified)) {
      await member.roles.add(rolesCfg.verified, 'WVRP Roblox bio verification').then(() => {
        roleAssigned = true;
      }).catch(() => null);
    }

    let nicknameUpdated = false;
    await member.setNickname(profileRes.user.username.slice(0, 32), 'WVRP verified Roblox username').then(() => {
      nicknameUpdated = true;
    }).catch(() => null);

    if (client) {
      await auditService.log(client, {
        guildId: guild.id,
        actorId: member.id,
        action: 'roblox_verified',
        targetId: member.id,
        details: {
          robloxId: profileRes.user.id,
          robloxUsername: profileRes.user.username,
          roleAssigned,
          nicknameUpdated,
        },
        channelOverrideId: getChannelsConfig().verificationLogs || getChannelsConfig().auditLogs,
      });
    }

    return {
      ok: true,
      robloxUser: profileRes.user,
      roleAssigned,
      nicknameUpdated,
    };
  },
};
