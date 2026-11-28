export const PERMISSION_LEVELS = Object.freeze({
  MEMBER: 0,
  TRIAL_STAFF: 1,
  STAFF: 2,
  REVIEWER: 3,
  HIGH_RANK: 4,
  MANAGEMENT: 5,
  DIRECTIVE: 6,
});

export const PERMISSION_LABELS = Object.freeze({
  [PERMISSION_LEVELS.MEMBER]: 'Member',
  [PERMISSION_LEVELS.TRIAL_STAFF]: 'Trial Staff',
  [PERMISSION_LEVELS.STAFF]: 'Staff',
  [PERMISSION_LEVELS.REVIEWER]: 'Application Reviewer',
  [PERMISSION_LEVELS.HIGH_RANK]: 'High Rank',
  [PERMISSION_LEVELS.MANAGEMENT]: 'Management',
  [PERMISSION_LEVELS.DIRECTIVE]: 'Directive / Founder',
});

export const COMMAND_CATEGORIES = Object.freeze({
  TICKETS: 'tickets',
  SESSIONS: 'sessions',
  ERLC: 'erlc',
  WATCHDOG: 'watchdog',
  STAFF: 'staff',
  SHIFTS: 'shifts',
  MODERATION: 'moderation',
  APPLICATIONS: 'applications',
  GIVEAWAYS: 'giveaways',
  ACCOUNT: 'account',
  ECONOMY: 'economy',
  UTILITY: 'utility',
  ADMIN: 'admin',
});

export const CATEGORY_LABELS = Object.freeze({
  [COMMAND_CATEGORIES.TICKETS]: 'Tickets',
  [COMMAND_CATEGORIES.SESSIONS]: 'Sessions',
  [COMMAND_CATEGORIES.ERLC]: 'ER:LC Integration',
  [COMMAND_CATEGORIES.WATCHDOG]: 'Watchdog AI',
  [COMMAND_CATEGORIES.STAFF]: 'Staff Management',
  [COMMAND_CATEGORIES.SHIFTS]: 'Staff Shifts',
  [COMMAND_CATEGORIES.MODERATION]: 'Moderation & Infractions',
  [COMMAND_CATEGORIES.APPLICATIONS]: 'Applications & AI',
  [COMMAND_CATEGORIES.GIVEAWAYS]: 'Giveaways',
  [COMMAND_CATEGORIES.ACCOUNT]: 'Account & Community',
  [COMMAND_CATEGORIES.ECONOMY]: 'Economy',
  [COMMAND_CATEGORIES.UTILITY]: 'Utility',
  [COMMAND_CATEGORIES.ADMIN]: 'Administration',
});

export const TICKET_CATEGORIES = Object.freeze({
  discord_reports: {
    id: 'discord_reports',
    label: 'Discord Reports',
    description: 'For reporting a Discord member for breaking server rules.',
    prefix: 'rep',
    minLevel: PERMISSION_LEVELS.STAFF,
  },
  general: {
    id: 'general',
    label: 'General Support',
    description: 'For general questions and concerns not related to staff.',
    prefix: 'gen',
    minLevel: PERMISSION_LEVELS.TRIAL_STAFF,
  },
  internal_affairs: {
    id: 'internal_affairs',
    label: 'Internal Affairs / Reports',
    description: 'For reporting staff members or handling Internal Affairs-related matters.',
    prefix: 'ia',
    minLevel: PERMISSION_LEVELS.HIGH_RANK,
  },
  management: {
    id: 'management',
    label: 'Management Tickets',
    description: 'For giveaways, partnerships, server proposals, ownership, or reporting IA+ members.',
    prefix: 'mgmt',
    minLevel: PERMISSION_LEVELS.MANAGEMENT,
  },
  high_rank: {
    id: 'high_rank',
    label: 'High Rank / LT Support',
    description: 'For reporting SHRs, major bugs, threats such as server raids, and livery submissions.',
    prefix: 'hr',
    minLevel: PERMISSION_LEVELS.HIGH_RANK,
  },
  department: {
    id: 'department',
    label: 'Department Coordination',
    description: 'For coordinating between in-game departments.',
    prefix: 'dept',
    minLevel: PERMISSION_LEVELS.STAFF,
  },
  purchase_redemption: {
    id: 'purchase_redemption',
    label: 'Purchase Redemption',
    description: 'For redeeming purchases made from the West Virginia Roleplay community store.',
    prefix: 'shop',
    minLevel: PERMISSION_LEVELS.MANAGEMENT,
  },
});

export const TICKET_PRIORITIES = Object.freeze({
  LOW: 'low',
  NORMAL: 'normal',
  HIGH: 'high',
  URGENT: 'urgent',
});

export const APPLICATION_DECISIONS = Object.freeze({
  PENDING: 'pending',
  ACCEPTED: 'accepted',
  DENIED: 'denied',
  INFO_REQUESTED: 'info_requested',
});

export const INFRACTION_TYPES = Object.freeze({
  WARNING: 'warning',
  STRIKE: 'strike',
  SUSPENSION: 'suspension',
  TERMINATION: 'termination',
  RETIREMENT: 'retirement',
});

export const WATCHDOG_STATUSES = Object.freeze({
  OPEN: 'open',
  REVIEWED: 'reviewed',
  DISMISSED: 'dismissed',
  ESCALATED: 'escalated',
});
