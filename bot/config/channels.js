function cleanId(val) {
  const v = val?.trim();
  return v && /^\d{15,22}$/.test(v) ? v : null;
}

export function getChannelsConfig() {
  const generalCat = cleanId(process.env.CHANNEL_TICKET_CATEGORY_GENERAL);
  const highRankCat = cleanId(process.env.CHANNEL_TICKET_CATEGORY_HIGH_RANK);
  const deptCat = cleanId(process.env.CHANNEL_TICKET_CATEGORY_DEPARTMENT);

  return {
    ticketCategories: {
      general: generalCat,
      high_rank: highRankCat,
      department: deptCat || generalCat,
      discord_reports: cleanId(process.env.CHANNEL_TICKET_CATEGORY_REPORTS) || generalCat,
      internal_affairs: cleanId(process.env.CHANNEL_TICKET_CATEGORY_IA) || highRankCat,
      management: cleanId(process.env.CHANNEL_TICKET_CATEGORY_MANAGEMENT) || highRankCat,
      purchase_redemption: cleanId(process.env.CHANNEL_TICKET_CATEGORY_PURCHASE) || generalCat,
    },
    ticketLogs: cleanId(process.env.CHANNEL_TICKET_LOGS),
    applicationReview: cleanId(process.env.CHANNEL_APPLICATION_REVIEW),
    applicationLogs: cleanId(process.env.CHANNEL_APPLICATION_LOGS),
    applicationDiscussion: cleanId(process.env.CHANNEL_APPLICATION_DISCUSSION),
    sessionAnnouncements: cleanId(process.env.CHANNEL_SESSION_ANNOUNCEMENTS),
    staffLogs: cleanId(process.env.CHANNEL_STAFF_LOGS),
    infractionLogs: cleanId(process.env.CHANNEL_INFRACTION_LOGS),
    promotionLogs: cleanId(process.env.CHANNEL_PROMOTION_LOGS),
    shiftLogs: cleanId(process.env.CHANNEL_SHIFT_LOGS),
    feedback: cleanId(process.env.CHANNEL_FEEDBACK),
    watchdogAlerts: cleanId(process.env.CHANNEL_WATCHDOG_ALERTS),
    monitoringAlerts: cleanId(process.env.CHANNEL_MONITORING_ALERTS),
    securityLogs: cleanId(process.env.CHANNEL_SECURITY_LOGS),
    erlcJoinLogs: cleanId(process.env.CHANNEL_ERLC_JOIN_LOGS),
    erlcKillLogs: cleanId(process.env.CHANNEL_ERLC_KILL_LOGS),
    erlcModLogs: cleanId(process.env.CHANNEL_ERLC_MOD_LOGS),
    erlcCommandLogs: cleanId(process.env.CHANNEL_ERLC_COMMAND_LOGS),
    erlcVehicleLogs: cleanId(process.env.CHANNEL_ERLC_VEHICLE_LOGS),
    erlcCallLogs: cleanId(process.env.CHANNEL_ERLC_CALL_LOGS),
    welcome: cleanId(process.env.CHANNEL_WELCOME),
    goodbye: cleanId(process.env.CHANNEL_GOODBYE),
    boost: cleanId(process.env.CHANNEL_BOOST),
    announcements: cleanId(process.env.CHANNEL_ANNOUNCEMENTS),
    suggestions: cleanId(process.env.CHANNEL_SUGGESTIONS),
    polls: cleanId(process.env.CHANNEL_POLLS),
    auditLogs: cleanId(process.env.CHANNEL_AUDIT_LOGS),
    giveaways: cleanId(process.env.CHANNEL_GIVEAWAYS),
    aiLogs: cleanId(process.env.CHANNEL_AI_LOGS),
    loaLogs: cleanId(process.env.CHANNEL_LOA_LOGS),
    verificationLogs: cleanId(process.env.CHANNEL_VERIFICATION_LOGS),
    marketplace: cleanId(process.env.CHANNEL_MARKETPLACE),
  };
}
