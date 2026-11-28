import { getDb } from '../../database/connection.js';
import { PERMISSION_LEVELS } from '../../../shared/constants/index.js';

const DEFAULT_WVRP_KB = [
  {
    topic_key: 'wvrp_overview',
    title: 'West Virginia Roleplay (WVRP) Overview',
    category: 'general',
    access_level: PERMISSION_LEVELS.MEMBER,
    content: 'West Virginia Roleplay (WVRP) is an Emergency Response: Liberty County (ER:LC) roleplay community based in West Virginia. Official community updates, regulations, and department information are posted in the Dashboard and Department channels.',
  },
  {
    topic_key: 'ticket_categories',
    title: 'WVRP Support Ticket Categories',
    category: 'tickets',
    access_level: PERMISSION_LEVELS.MEMBER,
    content: 'WVRP Support Center provides 7 ticket categories: (1) Discord Reports — reporting Discord members for rule violations; (2) General Support — general questions not related to staff; (3) Internal Affairs / Reports — reporting staff members or IA matters; (4) Management Tickets — giveaways, partnerships, proposals, ownership, or reporting IA+ members; (5) High Rank / LT Support — reporting SHRs, major bugs, raid/security threats, and livery submissions; (6) Department Coordination — in-game department inquiries; (7) Purchase Redemption — redeeming store purchases or sponsorships.',
  },
  {
    topic_key: 'discord_rules',
    title: 'Discord Server Regulations Summary',
    category: 'rules',
    access_level: PERMISSION_LEVELS.MEMBER,
    content: 'Members must follow all Discord Regulations: Respect all users, zero profanity or slurs/filter bypassing, no spamming, strictly no NSFW content, appropriate profiles/bios/avatars, no raiding or threats (DDoS/DoX/abuse), respect staff orders, no ticket/reaction/ping abuse, and full compliance with Discord Terms of Service.',
  },
  {
    topic_key: 'game_rules',
    title: 'In-Game ER:LC Roleplay Regulations Summary',
    category: 'rules',
    access_level: PERMISSION_LEVELS.MEMBER,
    content: 'All ER:LC session participants must follow Game Regulations: No RDM (Random Deathmatch), VDM (Vehicle Deathmatch), FailRP, FearRP violations, cop-baiting, combat logging, or realistic physics/vehicle abuse. Follow traffic laws during active scenes and obey directives from on-duty staff and emergency supervisors.',
  },
  {
    topic_key: 'applications_process',
    title: 'Staff, Media & CET Applications',
    category: 'applications',
    access_level: PERMISSION_LEVELS.MEMBER,
    content: 'Members can apply for Staff, Media, or CET via the Application Hub panel or the WVRP OAuth Application Portal. Applicants must be 13+, write full detailed sentences with strong SPaG, avoid any AI/external writing assistance, avoid asking staff to read applications, and maintain clean standing across WVRP and PRC servers.',
  },
  {
    topic_key: 'appeals_and_reports',
    title: 'Appeals & Staff Reports Escalation',
    category: 'appeals',
    access_level: PERMISSION_LEVELS.MEMBER,
    content: 'Ban appeals, staff infraction disputes, Internal Affairs reports against staff, and Management reports require human High Rank / IA / Management review. AI assistants must never promise outcomes, reverse punishments, or disclose private internal staff discussions.',
  },
  {
    topic_key: 'sessions_protocol',
    title: 'WVRP Sessions & ER:LC Queue',
    category: 'sessions',
    access_level: PERMISSION_LEVELS.MEMBER,
    content: 'Sessions are coordinated with /session vote, /session startup, /session low, /session full, /sessionpanel, and the live ER:LC Sessions dashboard. Members can toggle Session Notification pings in the live sessions panel and link their Roblox account via /verify.',
  },
  {
    topic_key: 'departments_list',
    title: 'Official WVRP Departments',
    category: 'departments',
    access_level: PERMISSION_LEVELS.MEMBER,
    content: 'WVRP features West Virginia State Police (WVSP), Kanawha County Sheriff\'s Office (KCSO), West Virginia National Guard (WVNG), Department of Justice (DOJ), West Virginia State Government, Charleston Fire Department (CFD), and WVDOT & Statewide Dispatch. Use Department Coordination tickets for transfer/onboarding inquiries.',
  },
  {
    topic_key: 'dept_law_enforcement',
    title: 'WVRP Law Enforcement (WVSP & KCSO)',
    category: 'departments',
    department_code: 'LE',
    access_level: PERMISSION_LEVELS.STAFF,
    content: 'WVSP handles statewide highways, criminal investigations, and felony stops. KCSO handles county patrol, warrants, and court security. Pursuit PIT/boxing requires supervisor authorization and adherence to Pursuit Guidelines.',
  },
  {
    topic_key: 'dept_fire_dot_gov',
    title: 'WVRP Fire/EMS, WVDOT, DOJ & State Gov',
    category: 'departments',
    department_code: 'CIV',
    access_level: PERMISSION_LEVELS.STAFF,
    content: 'CFD provides fire suppression and EMS; WVDOT manages highway recovery and CAD dispatch; DOJ handles legal proceedings; WVNG deploys only under State Leadership emergency activation.',
  },
  {
    topic_key: 'mgmt_escalation_protocol',
    title: 'Management Executive Escalation & IA Handling Protocol',
    category: 'management',
    access_level: PERMISSION_LEVELS.MANAGEMENT,
    content: 'CONFIDENTIAL MANAGEMENT ONLY: Internal Affairs cases involving High Rank+ staff, security alerts, and private management notes (/staffnotes) must remain restricted to Management/Directive channels. All automated punishments remain disabled; Management reviews Watchdog and Security incidents manually before issuing final disciplinary actions.',
  },
];

const seededGuilds = new Set();

export const knowledgeBaseService = {
  ensureSeeded(guildId) {
    if (!guildId || seededGuilds.has(guildId)) return;
    const db = getDb();
    const now = Date.now();
    const insert = db.prepare(`
      INSERT OR IGNORE INTO ai_knowledge_base (guild_id, topic_key, title, category, content, access_level, department_code, updated_by, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'system_seed', ?)
    `);
    const tx = db.transaction(() => {
      for (const item of DEFAULT_WVRP_KB) {
        insert.run(
          guildId,
          item.topic_key,
          item.title,
          item.category,
          item.content,
          item.access_level ?? 0,
          item.department_code ?? null,
          now
        );
      }
    });
    tx();
    seededGuilds.add(guildId);
  },

  listTopics(guildId, { maxAccessLevel = PERMISSION_LEVELS.MEMBER } = {}) {
    this.ensureSeeded(guildId);
    const maxLvl = Number.isFinite(Number(maxAccessLevel)) ? Number(maxAccessLevel) : PERMISSION_LEVELS.MEMBER;
    return getDb().prepare(`
      SELECT * FROM ai_knowledge_base
      WHERE guild_id = ? AND COALESCE(access_level, 0) <= ?
      ORDER BY access_level ASC, category ASC, title ASC
    `).all(guildId, maxLvl);
  },

  getTopic(guildId, topicKey, { maxAccessLevel = PERMISSION_LEVELS.DIRECTIVE } = {}) {
    this.ensureSeeded(guildId);
    const maxLvl = Number.isFinite(Number(maxAccessLevel)) ? Number(maxAccessLevel) : PERMISSION_LEVELS.DIRECTIVE;
    return getDb().prepare(`
      SELECT * FROM ai_knowledge_base
      WHERE guild_id = ? AND LOWER(topic_key) = LOWER(?) AND COALESCE(access_level, 0) <= ?
    `).get(guildId, topicKey, maxLvl) || null;
  },

  upsertTopic({ guildId, topicKey, title, category = 'custom', content, accessLevel = 0, departmentCode = null, updatedBy = null }) {
    this.ensureSeeded(guildId);
    const normalizedKey = String(topicKey).trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_').slice(0, 64);
    if (!normalizedKey || !title || !content) {
      return { ok: false, error: 'Topic key, title, and content are required.' };
    }
    const cleanLevel = Math.max(0, Math.min(PERMISSION_LEVELS.DIRECTIVE, Number(accessLevel) || 0));
    getDb().prepare(`
      INSERT INTO ai_knowledge_base (guild_id, topic_key, title, category, content, access_level, department_code, updated_by, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(guild_id, topic_key) DO UPDATE SET
        title = excluded.title,
        category = excluded.category,
        content = excluded.content,
        access_level = excluded.access_level,
        department_code = excluded.department_code,
        updated_by = excluded.updated_by,
        updated_at = excluded.updated_at
    `).run(
      guildId,
      normalizedKey,
      String(title).trim().slice(0, 140),
      String(category).trim().slice(0, 40),
      String(content).trim().slice(0, 2000),
      cleanLevel,
      departmentCode ? String(departmentCode).trim().toUpperCase().slice(0, 16) : null,
      updatedBy,
      Date.now()
    );
    return { ok: true, topic: this.getTopic(guildId, normalizedKey, { maxAccessLevel: PERMISSION_LEVELS.DIRECTIVE }) };
  },

  deleteTopic(guildId, topicKey) {
    const res = getDb().prepare('DELETE FROM ai_knowledge_base WHERE guild_id = ? AND LOWER(topic_key) = LOWER(?)').run(guildId, topicKey);
    return res.changes > 0;
  },

  buildPromptContext(guildId, query = '', { maxAccessLevel = PERMISSION_LEVELS.MEMBER } = {}) {
    const topics = this.listTopics(guildId, { maxAccessLevel });
    const terms = String(query || '').toLowerCase().split(/\s+/).filter((t) => t.length >= 3);

    const scored = topics.map((t) => {
      const hay = `${t.topic_key} ${t.title} ${t.category} ${t.department_code || ''} ${t.content}`.toLowerCase();
      let score = 0;
      for (const term of terms) {
        if (hay.includes(term)) score += 1;
      }
      return { ...t, score };
    });

    scored.sort((a, b) => b.score - a.score);
    const selected = scored.slice(0, 6);
    return selected.map((t) => `### ${t.title} [${t.topic_key}${t.access_level >= PERMISSION_LEVELS.MANAGEMENT ? ' • MGMT' : ''}]\n${t.content}`).join('\n\n');
  },
};
