function parseIdList(raw) {
  if (!raw || typeof raw !== 'string') return [];
  return raw
    .split(',')
    .map((id) => id.trim())
    .filter((id) => /^\d{15,22}$/.test(id));
}

export function getRolesConfig() {
  return {
    directive: parseIdList(process.env.ROLE_DIRECTIVE_IDS),
    management: parseIdList(process.env.ROLE_MANAGEMENT_IDS),
    highRank: parseIdList(process.env.ROLE_HIGH_RANK_IDS),
    staff: parseIdList(process.env.ROLE_STAFF_IDS),
    trialStaff: parseIdList(process.env.ROLE_TRIAL_STAFF_IDS),
    reviewer: parseIdList(process.env.ROLE_REVIEWER_IDS),
    acceptedStaff: process.env.ROLE_ACCEPTED_STAFF_ID?.trim() || null,
    antiPingExempt: parseIdList(process.env.ROLE_ANTI_PING_EXEMPT_IDS),
    verified: process.env.ROLE_VERIFIED_ID?.trim() || null,
    loa: process.env.ROLE_LOA_ID?.trim() || null,
    sessionPing: process.env.ROLE_SESSION_PING_ID?.trim() || null,
  };
}
