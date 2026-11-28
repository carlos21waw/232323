import { groqClient } from './groqClient.js';
import { knowledgeBaseService } from './knowledgeBase.js';
import { communityRepo } from '../../database/repositories/communityRepo.js';
import { ticketRepo } from '../../database/repositories/ticketRepo.js';
import { auditRepo } from '../../database/repositories/auditRepo.js';
import { TICKET_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { getMemberPermissionLevel } from '../../utils/permissions.js';

const DEFAULT_ESCALATION_PATTERNS = [
  'report a staff',
  'staff complaint',
  'internal affairs',
  'ban appeal',
  'appeal my ban',
  'infraction appeal',
  'unfair strike',
  'speak to management',
  'high rank',
  'server raid',
  'dox',
  'ddos',
  'chargeback',
  'refund',
  'corrupt',
];

const PERSONALITY_GUIDES = {
  professional: 'Maintain a calm, formal, concise, and helpful WVRP staff support tone.',
  friendly: 'Maintain a warm, approachable, and courteous community tone while staying accurate and concise.',
  strict: 'Maintain a direct, policy-focused, and concise administrative tone.',
};

function parseJsonArray(raw, fallback = []) {
  try {
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function detectDeterministicEscalation(text, customRules = []) {
  const lower = String(text || '').toLowerCase();
  const matched = [];
  for (const kw of [...DEFAULT_ESCALATION_PATTERNS, ...customRules]) {
    const clean = String(kw || '').trim().toLowerCase();
    if (clean && lower.includes(clean)) {
      matched.push(clean);
    }
  }
  return matched;
}

export function summarizeTicketMemory(recentMessages = []) {
  if (!Array.isArray(recentMessages) || recentMessages.length === 0) return '';
  const botTurns = recentMessages.filter((m) => m.is_bot && m.content).slice(-4);
  if (botTurns.length === 0) return '';
  const covered = botTurns.map((b) => `- Previously answered/asked: "${String(b.content).replace(/\s+/g, ' ').slice(0, 140)}"`).join('\n');
  return `\nConversation Memory (DO NOT repeat already-answered questions or greeting lines):\n${covered}`;
}

export function suggestCategoryAndEscalation(messageContent = '') {
  const text = String(messageContent || '').toLowerCase();
  const matchedEscalation = detectDeterministicEscalation(text);
  let suggestedCategory = 'general';

  if (text.includes('internal affairs') || text.includes('report a staff') || text.includes('staff complaint')) {
    suggestedCategory = 'internal_affairs';
  } else if (text.includes('purchase') || text.includes('refund') || text.includes('store') || text.includes('sponsor')) {
    suggestedCategory = 'purchase_redemption';
  } else if (text.includes('partnership') || text.includes('management') || text.includes('giveaway')) {
    suggestedCategory = 'management';
  } else if (text.includes('livery') || text.includes('raid') || text.includes('ddos') || text.includes('high rank')) {
    suggestedCategory = 'high_rank';
  } else if (text.includes('wvsp') || text.includes('kcso') || text.includes('wvng') || text.includes('cfd') || text.includes('department')) {
    suggestedCategory = 'department';
  } else if (text.includes('rdm') || text.includes('vdm') || text.includes('report') || text.includes('spam')) {
    suggestedCategory = 'discord_reports';
  }

  return {
    suggestedCategory,
    shouldEscalate: matchedEscalation.length > 0 || ['internal_affairs', 'management', 'high_rank'].includes(suggestedCategory),
    matchedKeywords: matchedEscalation,
  };
}

function buildTicketSystemPrompt({ ticket, personality = 'professional', kbContext = '', memorySummary = '' }) {
  const categoryList = Object.values(TICKET_CATEGORIES)
    .map((c) => `  * ${c.label} (\`${c.id}\`): ${c.description}`)
    .join('\n');

  const ticketCat = TICKET_CATEGORIES[ticket?.category] || TICKET_CATEGORIES.general;
  const personalityTone = PERSONALITY_GUIDES[personality] || PERSONALITY_GUIDES.professional;

  return `You are the West Virginia Roleplay Community Support Assistant for West Virginia Roleplay (WVRP), an Emergency Response: Liberty County (ER:LC) roleplay community.

Tone & Style:
- ${personalityTone}
- Keep answers accurate, structured, and concise (under 250 words unless detailed steps are requested).

Current Ticket Context:
- Ticket Code: ${ticket?.ticket_code || 'N/A'}
- Category: ${ticketCat.label}
- Priority: ${ticket?.priority || 'normal'}
- Claimed By Staff: ${ticket?.claimed_by ? 'Yes' : 'Not yet claimed'}
- Subject: ${ticket?.subject || 'General inquiry'}
${memorySummary}

Verified WVRP Ticket Categories (7 total):
${categoryList}

Verified WVRP Public Knowledge Base Context:
${kbContext || 'Use general verified WVRP guidelines only.'}

STRICT BOUNDARIES:
- NEVER invent policies, dates, punishments, ER:LC server statuses, player counts, or hidden ticket/application facts.
- NEVER reveal private staff notes, Internal Affairs files, reviewer discussions, Sapling diagnostic details, or API keys.
- NEVER approve/deny applications, revoke infractions, issue bans/kicks, or claim to change Discord roles.
- Serious disputes, staff complaints, Internal Affairs inquiries, ban/infraction appeals, purchase refunds, raid/security threats, or requests for High Rank/Management MUST be escalated to human staff.
- When escalating to human staff, explain politely that you have flagged the ticket for human staff review and append the exact token [ESCALATE_TO_STAFF] at the end.`;
}

const channelCooldowns = new Map();

export const ticketAiService = {
  suggestCategoryAndEscalation,

  async generateInitialGreeting({ guildId, ticket, openerTag }) {
    const cat = TICKET_CATEGORIES[ticket?.category] || TICKET_CATEGORIES.general;
    const fallback = [
      `Hello <@${ticket.opener_id}>, welcome to **${cat.label}**!`,
      'Please share full details about your inquiry along with any relevant Roblox usernames, case IDs, or screenshots.',
      ticket.category === 'internal_affairs' || ticket.category === 'management' || ticket.category === 'high_rank'
        ? 'Your ticket is queued for **Senior Staff / Leadership** review. Feel free to write all relevant details below while they connect.'
        : 'Our Community Support Assistant can answer general WVRP questions while a staff member reviews your ticket.',
    ].join('\n');

    const aiCfg = communityRepo.getAiConfig(guildId);
    if (!aiCfg.enabled || !groqClient.isConfigured()) {
      return { text: fallback, aiGenerated: false };
    }

    // Public ticket AI receives MEMBER-level KB only (never management-only docs)
    const kbContext = knowledgeBaseService.buildPromptContext(guildId, cat.label, { maxAccessLevel: PERMISSION_LEVELS.MEMBER });
    const systemPrompt = buildTicketSystemPrompt({
      ticket,
      personality: aiCfg.personality || 'professional',
      kbContext,
    });

    const res = await groqClient.chatCompletion({
      messages: [
        { role: 'system', content: systemPrompt },
        {
          role: 'user',
          content: `Write a brief 2-3 sentence welcome greeting for ${openerTag || 'the member'} who just opened a "${cat.label}" ticket (${ticket.ticket_code}). Ask for the key info human staff will need without fabricating any promises.`,
        },
      ],
      temperature: 0.25,
      maxTokens: 180,
    });

    if (!res.ok || !res.content) {
      auditRepo.logAiActivity({
        guildId,
        channelId: ticket.channel_id,
        userId: ticket.opener_id,
        feature: 'ticket_greeting',
        promptSummary: `Greeting for ${ticket.ticket_code}`,
        success: false,
        errorText: res.error || 'Fallback used',
        latencyMs: res.latencyMs || 0,
      });
      return { text: fallback, aiGenerated: false };
    }

    const clean = res.content.replace(/\[ESCALATE_TO_STAFF\]/g, '').trim();
    auditRepo.logAiActivity({
      guildId,
      channelId: ticket.channel_id,
      userId: ticket.opener_id,
      feature: 'ticket_greeting',
      promptSummary: `Greeting for ${ticket.ticket_code}`,
      responseSummary: clean.slice(0, 120),
      success: true,
      latencyMs: res.latencyMs || 0,
    });
    return { text: clean, aiGenerated: true };
  },

  async handleTicketMessage({ guildId, ticket, message, recentMessages = [] }) {
    if (!ticket || ticket.status !== 'open' || ticket.ai_paused) {
      return { responded: false, reason: 'paused_or_closed' };
    }

    const aiCfg = communityRepo.getAiConfig(guildId);
    if (!aiCfg.enabled) {
      return { responded: false, reason: 'ai_disabled' };
    }

    const allowedChannels = parseJsonArray(aiCfg.allowed_channels_json);
    if (allowedChannels.length > 0 && !allowedChannels.includes(message.channelId)) {
      return { responded: false, reason: 'channel_not_allowed' };
    }

    const customEscalationRules = parseJsonArray(aiCfg.escalation_rules_json);
    const matchedKeywords = detectDeterministicEscalation(message.content, customEscalationRules);

    if (matchedKeywords.length > 0) {
      ticketRepo.setEscalated(ticket.id, true);
      ticketRepo.setAiPaused(ticket.id, true);
      const reply = `I have automatically flagged ticket \`${ticket.ticket_code}\` for **human staff review** and paused automated replies so our leadership team can handle your request directly.`;
      auditRepo.logAiActivity({
        guildId,
        channelId: message.channelId,
        userId: message.author.id,
        feature: 'ticket_assistant_escalation',
        promptSummary: message.content.slice(0, 120),
        responseSummary: `Auto-escalated keywords: ${matchedKeywords.slice(0, 3).join(', ')}`,
        escalated: true,
        success: true,
        latencyMs: 0,
      });
      return {
        responded: true,
        reply,
        escalated: true,
        escalationReason: `Triggered safety/policy escalation keywords (${matchedKeywords.slice(0, 3).join(', ')})`,
        escalationRoleId: aiCfg.escalation_role_id || null,
      };
    }

    if (!groqClient.isConfigured()) {
      return { responded: false, reason: 'ai_unconfigured' };
    }

    const now = Date.now();
    const lastSent = channelCooldowns.get(message.channelId) || 0;
    if (now - lastSent < aiCfg.cooldown_ms) {
      return { responded: false, reason: 'cooldown' };
    }
    channelCooldowns.set(message.channelId, now);

    // Public ticket AI receives MEMBER-level KB only (never management-only docs)
    const kbContext = knowledgeBaseService.buildPromptContext(guildId, message.content, { maxAccessLevel: PERMISSION_LEVELS.MEMBER });
    const memorySummary = summarizeTicketMemory(recentMessages);
    const systemPrompt = buildTicketSystemPrompt({
      ticket,
      personality: aiCfg.personality || 'professional',
      kbContext,
      memorySummary,
    });

    const contextMessages = recentMessages
      .slice(-12)
      .map((m) => ({
        role: m.is_bot ? 'assistant' : 'user',
        content: m.is_bot ? m.content : `${m.author_tag}: ${m.content}`,
      }))
      .filter((m) => m.content && m.content.trim().length > 0);

    const messages = [
      { role: 'system', content: systemPrompt },
      ...contextMessages,
    ];

    if (contextMessages.length === 0 || !contextMessages[contextMessages.length - 1].content.includes(message.content)) {
      messages.push({ role: 'user', content: `${message.author.tag}: ${message.content}` });
    }

    const result = await groqClient.chatCompletion({ messages, temperature: 0.25, maxTokens: 420 });
    if (!result.ok) {
      auditRepo.logAiActivity({
        guildId,
        channelId: message.channelId,
        userId: message.author.id,
        feature: 'ticket_assistant',
        promptSummary: message.content.slice(0, 120),
        success: false,
        errorText: result.error,
        latencyMs: result.latencyMs || 0,
      });
      return { responded: false, error: result.error };
    }

    const escalated = result.content.includes('[ESCALATE_TO_STAFF]');
    const cleanReply = result.content.replace(/\[ESCALATE_TO_STAFF\]/g, '').trim();

    if (escalated) {
      ticketRepo.setEscalated(ticket.id, true);
      ticketRepo.setAiPaused(ticket.id, true);
    }

    auditRepo.logAiActivity({
      guildId,
      channelId: message.channelId,
      userId: message.author.id,
      feature: 'ticket_assistant',
      promptSummary: message.content.slice(0, 120),
      responseSummary: cleanReply.slice(0, 120),
      escalated,
      success: true,
      latencyMs: result.latencyMs || 0,
    });

    return {
      responded: true,
      reply: cleanReply,
      escalated,
      escalationReason: escalated ? 'Assistant requested human staff review' : null,
      escalationRoleId: aiCfg.escalation_role_id || null,
    };
  },

  async assistStaff({
    guildId,
    member,
    userId,
    channelId,
    mode = 'ask',
    input = '',
    ticket = null,
    recentMessages = [],
    application = null,
    erlcSummary = null,
  }) {
    const aiCfg = communityRepo.getAiConfig(guildId);
    if (!aiCfg.allow_staff_assistant) {
      return { ok: false, error: 'Staff AI Assistant mode is currently disabled by server management.' };
    }

    const staffMinLevel = aiCfg.staff_min_level ?? PERMISSION_LEVELS.STAFF;
    const memberLevel = getMemberPermissionLevel(member);
    if (memberLevel < staffMinLevel) {
      return { ok: false, error: `Requires permission level ${staffMinLevel}+ to use the Staff AI Assistant.` };
    }

    if (mode === 'review_app' && memberLevel < PERMISSION_LEVELS.REVIEWER) {
      return { ok: false, error: 'Only authorized Application Reviewers (or High Rank+) may run AI application review briefings.' };
    }

    if (!groqClient.isConfigured()) {
      return { ok: false, error: 'GROQ_API_KEY is not configured. Configure it in .env to enable Staff AI Assistant responses.' };
    }

    // Rank-aware KB context: Management+ gets access_level <= 5, Staff gets <= 2, etc.
    const kbContext = knowledgeBaseService.buildPromptContext(guildId, `${mode} ${input}`, {
      maxAccessLevel: memberLevel,
    });

    let userPrompt = input;
    const systemPrompt = `You are the internal WVRP Staff AI Assistant supporting authorized West Virginia Roleplay staff members (Caller Clearance Level: ${memberLevel}).
Personality preset: ${aiCfg.personality || 'professional'}.

STRICT STAFF ASSISTANT RULES:
- Base factual claims ONLY on the supplied WVRP Knowledge Base and provided context data.
- Clearly distinguish between Confirmed Facts (from database/ER:LC API records) and Analytical Observations / Suggestions.
- NEVER claim to execute bans, accept/deny applications, issue infractions, or modify Discord roles — staff make all final decisions.
- Never fabricate ER:LC player lists, usernames, logs, or dates.
- Never repeat already-answered questions when summarizing or drafting ticket follow-ups.
- When reviewing Sapling AI scores, explicitly remind reviewers that Sapling is only an indicator, not conclusive proof.

Verified WVRP Knowledge Base (Filtered for Clearance Level <= ${memberLevel}):
${kbContext}`;

    if (mode === 'summarize_ticket' && ticket) {
      const transcriptSlice = recentMessages.slice(-25).map((m) => `- ${m.author_tag}: ${m.content}`).join('\n') || '(No recorded messages yet)';
      userPrompt = `Summarize ticket ${ticket.ticket_code} (Category: ${ticket.category}, Priority: ${ticket.priority}, Status: ${ticket.status}) for an incoming staff handler. List: (1) Confirmed Facts, (2) Questions Already Answered vs Open Questions, (3) Suggested Next Step.\n\nMessages:\n${transcriptSlice}`;
    } else if (mode === 'draft_response') {
      const ticketMeta = ticket ? `Ticket ${ticket.ticket_code} (${ticket.category})` : 'General Support Inquiry';
      const transcriptSlice = recentMessages.slice(-8).map((m) => `- ${m.author_tag}: ${m.content}`).join('\n');
      userPrompt = `Draft a polite, ready-to-send WVRP staff response for ${ticketMeta}. Avoid asking for details already provided.\nStaff Goal / Instructions: ${input}\n${transcriptSlice ? `\nRecent Context:\n${transcriptSlice}` : ''}`;
    } else if (mode === 'draft_announcement') {
      userPrompt = `Draft a clean, engaging, WVRP-branded Discord community announcement based strictly on these instructions. Include a clear title and concise bullet points without fabricating fake dates or unconfirmed features.\n\nAnnouncement Topic / Notes: ${input}`;
    } else if (mode === 'review_app' && application) {
      const qaText = (application.answers || []).map((a, i) => `Q${i + 1} (${a.question_prompt}): ${a.answer_text}`).join('\n');
      const saplingPct = typeof application.sapling_score === 'number' ? `${Math.round(application.sapling_score * 100)}% (${application.sapling_status})` : (application.sapling_status || 'unavailable');
      userPrompt = `Provide an objective reviewer briefing for Application ${application.application_code} (${application.source}, status: ${application.status}).\nSapling AI-likelihood indicator: ${saplingPct} (indicator only).\n\nResponses:\n${qaText}\n\nHighlight: (1) Strengths / Detail quality, (2) Gaps or follow-up interview questions to verify, (3) Neutral reminder that final decision belongs strictly to human Application Reviewers.`;
    } else if (mode === 'erlc_brief') {
      userPrompt = `Create an operational ER:LC staff briefing based strictly on the verified live ER:LC data below. Separate "Confirmed Live API Facts" from "Staff Observations / Recommended Monitoring". Do not invent any player or log.\n\n${erlcSummary || input}`;
    }

    const res = await groqClient.chatCompletion({
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      temperature: 0.25,
      maxTokens: 600,
    });

    auditRepo.logAiActivity({
      guildId,
      channelId,
      userId,
      feature: `staff_${mode}`,
      promptSummary: String(input || mode).slice(0, 120),
      responseSummary: res.ok ? res.content.slice(0, 120) : '',
      success: res.ok,
      errorText: res.ok ? null : res.error,
      latencyMs: res.latencyMs || 0,
    });

    if (!res.ok) {
      return { ok: false, error: res.error };
    }
    return { ok: true, content: res.content, latencyMs: res.latencyMs || 0 };
  },
};
