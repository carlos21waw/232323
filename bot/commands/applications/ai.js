import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS, PERMISSION_LABELS } from '../../../shared/constants/index.js';
import { communityRepo } from '../../database/repositories/communityRepo.js';
import { auditRepo } from '../../database/repositories/auditRepo.js';
import { ticketRepo } from '../../database/repositories/ticketRepo.js';
import { applicationRepo } from '../../database/repositories/applicationRepo.js';
import { groqClient } from '../../services/groq/groqClient.js';
import { knowledgeBaseService } from '../../services/groq/knowledgeBase.js';
import { ticketAiService } from '../../services/groq/ticketAI.js';
import { erlcServerService } from '../../services/erlc/serverService.js';
import { erlcPlayerService } from '../../services/erlc/playerService.js';
import { erlcLogService } from '../../services/erlc/logService.js';
import { statusPayload, createWvrpContainer, buildV2Payload } from '../../embeds/builders/v2Builder.js';
import { getBrandingConfig, emojiPrefix } from '../../config/branding.js';
import { hasPermissionLevel, getMemberPermissionLevel } from '../../utils/permissions.js';
import { truncate } from '../../utils/formatters.js';

function requireManagement(ctx) {
  if (!hasPermissionLevel(ctx.member, PERMISSION_LEVELS.MANAGEMENT)) {
    return ctx.reply(statusPayload({
      type: 'error',
      title: 'Management Access Required',
      message: 'Only **Management / Directive** staff can modify WVRP AI settings or inspect full AI logs.',
      ephemeral: true,
    }));
  }
  return null;
}

export default {
  name: 'ai',
  description: 'WVRP Groq Staff AI Assistant, Knowledge Base, and AI Configuration.',
  category: COMMAND_CATEGORIES.APPLICATIONS,
  usage: '/ai <ask|summarize|draft|review-app|erlc-brief|status|kb-list|...>',
  minLevel: PERMISSION_LEVELS.STAFF,
  cooldown: 3,
  slash: new SlashCommandBuilder()
    .setName('ai')
    .setDescription('Use the WVRP Staff AI Assistant or configure WVRP Groq AI systems.')
    .addSubcommand((s) => s.setName('ask').setDescription('Ask the WVRP Staff AI Assistant about policies, procedures, or workflows.').addStringOption((o) => o.setName('question').setDescription('Your staff question').setRequired(true)))
    .addSubcommand((s) => s.setName('summarize').setDescription('Summarize the current ticket (or specified ticket code) for staff handoff.').addStringOption((o) => o.setName('ticket_code').setDescription('Optional ticket code (defaults to current channel)').setRequired(false)))
    .addSubcommand((s) => s.setName('draft').setDescription('Draft a professional staff response for a ticket or member inquiry.').addStringOption((o) => o.setName('instructions').setDescription('What you want the response to communicate').setRequired(true)))
    .addSubcommand((s) => s.setName('draft-announcement').setDescription('Draft a WVRP community announcement from your notes.').addStringOption((o) => o.setName('topic').setDescription('Announcement details or key points').setRequired(true)))
    .addSubcommand((s) => s.setName('review-app').setDescription('Generate an objective Reviewer+ briefing for an application code.').addStringOption((o) => o.setName('application_code').setDescription('Application code (e.g. APP-A1B2C3)').setRequired(true)))
    .addSubcommand((s) => s.setName('erlc-brief').setDescription('Generate an operational briefing from live ER:LC API data.'))
    .addSubcommand((s) => s.setName('status').setDescription('View AI configuration, personality, and provider status.'))
    .addSubcommand((s) => s.setName('kb-list').setDescription('List WVRP AI Knowledge Base topics matching your clearance level.'))
    .addSubcommand((s) => s.setName('kb-set').setDescription('Add or update a WVRP Knowledge Base topic (Management+).').addStringOption((o) => o.setName('topic_key').setDescription('Unique key (e.g. chase_policy)').setRequired(true)).addStringOption((o) => o.setName('title').setDescription('Topic title').setRequired(true)).addStringOption((o) => o.setName('content').setDescription('Policy or guidance text').setRequired(true)).addStringOption((o) => o.setName('category').setDescription('Category tag').setRequired(false)).addIntegerOption((o) => o.setName('access_level').setDescription('Required clearance (0=All, 2=Staff, 4=High Rank, 5=Management Only)').setMinValue(0).setMaxValue(6).setRequired(false)).addStringOption((o) => o.setName('department').setDescription('Optional department code (e.g. WVSP, KCSO)').setRequired(false)))
    .addSubcommand((s) => s.setName('kb-delete').setDescription('Delete a WVRP Knowledge Base topic (Management+).').addStringOption((o) => o.setName('topic_key').setDescription('Topic key to delete').setRequired(true)))
    .addSubcommand((s) => s.setName('enable').setDescription('Enable AI support responses inside tickets (Management+).'))
    .addSubcommand((s) => s.setName('disable').setDescription('Disable ticket AI responses globally (Management+).'))
    .addSubcommand((s) => s.setName('cooldown').setDescription('Set ticket AI cooldown in seconds (Management+).').addIntegerOption((o) => o.setName('seconds').setDescription('Cooldown seconds (1-120)').setRequired(true).setMinValue(1).setMaxValue(120)))
    .addSubcommand((s) => s.setName('personality').setDescription('Set WVRP AI tone preset (Management+).').addStringOption((o) => o.setName('preset').setDescription('Tone preset').setRequired(true).addChoices(
      { name: 'Professional (Recommended)', value: 'professional' },
      { name: 'Friendly', value: 'friendly' },
      { name: 'Strict Administrative', value: 'strict' },
    )))
    .addSubcommand((s) => s.setName('allowchannel').setDescription('Restrict or unrestrict ticket AI to specific channels (Management+).').addStringOption((o) => o.setName('action').setDescription('Add, remove, or clear restriction').setRequired(true).addChoices(
      { name: 'Add Channel', value: 'add' },
      { name: 'Remove Channel', value: 'remove' },
      { name: 'Clear (Allow All Ticket Channels)', value: 'clear' },
    )).addChannelOption((o) => o.setName('channel').setDescription('Target channel').setRequired(false)))
    .addSubcommand((s) => s.setName('escalation').setDescription('Configure AI escalation role and extra keywords (Management+).').addRoleOption((o) => o.setName('role').setDescription('Role to alert on AI escalation').setRequired(false)).addStringOption((o) => o.setName('keywords').setDescription('Comma-separated custom escalation keywords (or "clear")').setRequired(false)))
    .addSubcommand((s) => s.setName('access').setDescription('Configure Staff AI Assistant access & minimum level (Management+).').addBooleanOption((o) => o.setName('staff_assistant_enabled').setDescription('Allow Staff Assistant commands').setRequired(false)).addIntegerOption((o) => o.setName('min_level').setDescription('Minimum permission level (1=Trial, 2=Staff, 3=Reviewer, 4=HR, 5=Mgmt)').setRequired(false).setMinValue(1).setMaxValue(6)))
    .addSubcommand((s) => s.setName('logs').setDescription('View recent AI activity logs (Management+).'))
    .addSubcommand((s) => s.setName('failed').setDescription('Inspect failed AI calls or errors (Management+).')),
  async execute(ctx) {
    const sub = ctx.subcommand || 'status';

    // Staff Assistant Modes
    if (sub === 'ask') {
      const question = ctx.isSlash ? ctx.getString('question') : ctx.getRestText(1);
      if (!question) {
        return ctx.reply(statusPayload({ type: 'error', title: 'Missing Question', message: 'Usage: `/ai ask <question>`', ephemeral: true }));
      }
      await ctx.defer({ ephemeral: true });
      const res = await ticketAiService.assistStaff({
        guildId: ctx.guild.id,
        member: ctx.member,
        userId: ctx.user.id,
        channelId: ctx.channel.id,
        mode: 'ask',
        input: question,
      });
      if (!res.ok) return ctx.reply(statusPayload({ type: 'error', title: 'Staff AI Unavailable', message: res.error, ephemeral: true }));
      const container = createWvrpContainer({
        title: `${emojiPrefix('ai', '🤖')}WVRP Staff AI Assistant`,
        subtitle: `Prompted by ${ctx.user.tag} (${res.latencyMs}ms)`,
        body: truncate(res.content, 3800),
        color: getBrandingConfig().colors.primary,
      });
      return ctx.reply(buildV2Payload({ containers: [container], ephemeral: true }));
    }

    if (sub === 'summarize') {
      const code = ctx.isSlash ? ctx.getString('ticket_code') : ctx.args[1];
      const ticket = code ? ticketRepo.getByCode(code.toUpperCase()) : ticketRepo.getByChannelId(ctx.channel.id);
      if (!ticket) {
        return ctx.reply(statusPayload({ type: 'error', title: 'Ticket Not Found', message: 'Run this inside a ticket channel or pass a valid `ticket_code`.', ephemeral: true }));
      }
      await ctx.defer({ ephemeral: true });
      const recentMessages = ticketRepo.getMessages(ticket.id, 30);
      const res = await ticketAiService.assistStaff({
        guildId: ctx.guild.id,
        member: ctx.member,
        userId: ctx.user.id,
        channelId: ctx.channel.id,
        mode: 'summarize_ticket',
        input: ticket.ticket_code,
        ticket,
        recentMessages,
      });
      if (!res.ok) return ctx.reply(statusPayload({ type: 'error', title: 'Summary Failed', message: res.error, ephemeral: true }));
      const container = createWvrpContainer({
        title: `${emojiPrefix('ai', '🤖')}Ticket Summary — ${ticket.ticket_code}`,
        subtitle: `Category: ${ticket.category} • Messages: ${recentMessages.length}`,
        body: truncate(res.content, 3800),
        color: getBrandingConfig().colors.primary,
      });
      return ctx.reply(buildV2Payload({ containers: [container], ephemeral: true }));
    }

    if (sub === 'draft') {
      const instructions = ctx.isSlash ? ctx.getString('instructions') : ctx.getRestText(1);
      if (!instructions) {
        return ctx.reply(statusPayload({ type: 'error', title: 'Missing Instructions', message: 'Usage: `/ai draft <instructions>`', ephemeral: true }));
      }
      await ctx.defer({ ephemeral: true });
      const ticket = ticketRepo.getByChannelId(ctx.channel.id);
      const recentMessages = ticket ? ticketRepo.getMessages(ticket.id, 10) : [];
      const res = await ticketAiService.assistStaff({
        guildId: ctx.guild.id,
        member: ctx.member,
        userId: ctx.user.id,
        channelId: ctx.channel.id,
        mode: 'draft_response',
        input: instructions,
        ticket,
        recentMessages,
      });
      if (!res.ok) return ctx.reply(statusPayload({ type: 'error', title: 'Draft Failed', message: res.error, ephemeral: true }));
      const container = createWvrpContainer({
        title: `${emojiPrefix('ai', '🤖')}Suggested Staff Draft`,
        subtitle: 'Review & edit before sending to members',
        body: truncate(res.content, 3800),
        color: getBrandingConfig().colors.secondary,
      });
      return ctx.reply(buildV2Payload({ containers: [container], ephemeral: true }));
    }

    if (sub === 'draft-announcement') {
      const topic = ctx.isSlash ? ctx.getString('topic') : ctx.getRestText(1);
      if (!topic) {
        return ctx.reply(statusPayload({ type: 'error', title: 'Missing Topic', message: 'Usage: `/ai draft-announcement <topic>`', ephemeral: true }));
      }
      await ctx.defer({ ephemeral: true });
      const res = await ticketAiService.assistStaff({
        guildId: ctx.guild.id,
        member: ctx.member,
        userId: ctx.user.id,
        channelId: ctx.channel.id,
        mode: 'draft_announcement',
        input: topic,
      });
      if (!res.ok) return ctx.reply(statusPayload({ type: 'error', title: 'Draft Failed', message: res.error, ephemeral: true }));
      const container = createWvrpContainer({
        title: `${emojiPrefix('ai', '📢')}Draft Community Announcement`,
        subtitle: 'Verify details before posting with /announce',
        body: truncate(res.content, 3800),
        color: getBrandingConfig().colors.secondary,
      });
      return ctx.reply(buildV2Payload({ containers: [container], ephemeral: true }));
    }

    if (sub === 'review-app') {
      if (!hasPermissionLevel(ctx.member, PERMISSION_LEVELS.REVIEWER)) {
        return ctx.reply(statusPayload({ type: 'error', title: 'Reviewer Access Required', message: 'Only Application Reviewers or High Rank+ can run AI application briefings.', ephemeral: true }));
      }
      const code = (ctx.isSlash ? ctx.getString('application_code') : ctx.args[1])?.toUpperCase();
      if (!code) return ctx.reply(statusPayload({ type: 'error', title: 'Missing Code', message: 'Provide an `application_code` (e.g. `APP-A1B2C3`).', ephemeral: true }));
      const app = applicationRepo.getByCode(code);
      if (!app) return ctx.reply(statusPayload({ type: 'error', title: 'Not Found', message: `Application \`${code}\` not found.`, ephemeral: true }));
      const fullApp = applicationRepo.getFullById(app.id);

      await ctx.defer({ ephemeral: true });
      const res = await ticketAiService.assistStaff({
        guildId: ctx.guild.id,
        member: ctx.member,
        userId: ctx.user.id,
        channelId: ctx.channel.id,
        mode: 'review_app',
        input: code,
        application: fullApp,
      });
      if (!res.ok) return ctx.reply(statusPayload({ type: 'error', title: 'Review Briefing Failed', message: res.error, ephemeral: true }));
      const container = createWvrpContainer({
        title: `${emojiPrefix('ai', '🤖')}Reviewer AI Briefing — ${code}`,
        subtitle: 'Decision belongs strictly to human Application Reviewers',
        body: truncate(res.content, 3800),
        color: getBrandingConfig().colors.primary,
      });
      return ctx.reply(buildV2Payload({ containers: [container], ephemeral: true }));
    }

    if (sub === 'erlc-brief') {
      await ctx.defer({ ephemeral: true });
      const [srvRes, playersRes, logRes] = await Promise.all([
        erlcServerService.getServerInfo().catch((e) => ({ ok: false, error: e.message })),
        erlcPlayerService.getPlayers().catch((e) => ({ ok: false, error: e.message })),
        erlcLogService.fetchAndStoreAll().catch(() => null),
      ]);

      const erlcLines = [
        `Server Info: ${srvRes.ok ? `${srvRes.server.name} | ${srvRes.server.currentPlayers}/${srvRes.server.maxPlayers} players | Queue: ${srvRes.server.queueCount}` : `Unavailable (${srvRes.error})`}`,
        `Online Players Snapshot: ${playersRes.ok ? `${playersRes.players.length} total (${playersRes.players.filter((p) => p.permission !== 'Normal').length} in-game staff)` : `Unavailable (${playersRes.error})`}`,
        `Recent Kill Logs Count: ${logRes?.kills?.ok ? logRes.kills.items.length : 'Unavailable'}`,
        `Recent Command Logs Count: ${logRes?.commands?.ok ? logRes.commands.items.length : 'Unavailable'}`,
        `Recent Mod Calls Count: ${logRes?.calls?.ok ? logRes.calls.items.length : 'Unavailable'}`,
      ].join('\n');

      const res = await ticketAiService.assistStaff({
        guildId: ctx.guild.id,
        member: ctx.member,
        userId: ctx.user.id,
        channelId: ctx.channel.id,
        mode: 'erlc_brief',
        input: 'Live ER:LC Operational Brief',
        erlcSummary: erlcLines,
      });
      if (!res.ok) return ctx.reply(statusPayload({ type: 'error', title: 'ER:LC Brief Failed', message: res.error, ephemeral: true }));
      const container = createWvrpContainer({
        title: `${emojiPrefix('erlc', '🚓')}ER:LC Operational Staff Briefing`,
        subtitle: 'Verified API Facts vs Observations',
        body: truncate(res.content, 3800),
        color: getBrandingConfig().colors.primary,
      });
      return ctx.reply(buildV2Payload({ containers: [container], ephemeral: true }));
    }

    if (sub === 'kb-list') {
      const memberLevel = getMemberPermissionLevel(ctx.member);
      const topics = knowledgeBaseService.listTopics(ctx.guild.id, { maxAccessLevel: memberLevel });
      const lines = topics.map((t) => `• \`${t.topic_key}\` (**${t.category}**${t.access_level >= PERMISSION_LEVELS.MANAGEMENT ? ' • MGMT' : ''}) — **${t.title}**\n  ↳ ${truncate(t.content, 110)}`).join('\n');
      return ctx.reply(statusPayload({
        type: 'info',
        title: `WVRP AI Knowledge Base (${topics.length} Accessible Topics)`,
        message: truncate(lines, 3800),
        ephemeral: true,
      }));
    }

    if (sub === 'status') {
      const cfg = communityRepo.getAiConfig(ctx.guild.id);
      const allowed = JSON.parse(cfg.allowed_channels_json || '[]');
      const customRules = JSON.parse(cfg.escalation_rules_json || '[]');
      const memberLevel = getMemberPermissionLevel(ctx.member);
      const kbTopics = knowledgeBaseService.listTopics(ctx.guild.id, { maxAccessLevel: memberLevel });
      return ctx.reply(statusPayload({
        type: 'info',
        title: 'WVRP Groq AI Status',
        message: [
          `**Ticket AI Enabled:** ${cfg.enabled ? 'Yes' : 'No'}`,
          `**Staff Assistant Enabled:** ${cfg.allow_staff_assistant ? 'Yes' : 'No'} (Min Level: ${PERMISSION_LABELS[cfg.staff_min_level] || cfg.staff_min_level})`,
          `**Groq API Configured:** ${groqClient.isConfigured() ? 'Yes' : 'No'}`,
          `**Personality Preset:** \`${cfg.personality || 'professional'}\``,
          `**Response Cooldown:** \`${Math.round(cfg.cooldown_ms / 1000)}s\``,
          `**Channel Restriction:** ${allowed.length > 0 ? allowed.map((c) => `<#${c}>`).join(', ') : 'All open ticket channels'}`,
          `**Escalation Role:** ${cfg.escalation_role_id ? `<@&${cfg.escalation_role_id}>` : '*None set*'}`,
          `**Custom Escalation Keywords:** ${customRules.length > 0 ? customRules.map((k) => `\`${k}\``).join(', ') : '*Default safety keywords only*'}`,
          `**Accessible Knowledge Base Topics:** \`${kbTopics.length}\``,
          `**Watchdog Enabled:** ${cfg.watchdog_enabled ? 'Yes' : 'No'}`,
        ].join('\n'),
        ephemeral: true,
      }));
    }

    // Management+ Configuration Subcommands
    const denied = requireManagement(ctx);
    if (denied) return denied;

    if (sub === 'enable') {
      communityRepo.updateAiConfig(ctx.guild.id, { enabled: true });
      return ctx.reply(statusPayload({ type: 'success', title: 'AI Assistant Enabled', message: 'WVRP Community Support Assistant is now enabled in tickets.' }));
    }

    if (sub === 'disable') {
      communityRepo.updateAiConfig(ctx.guild.id, { enabled: false });
      return ctx.reply(statusPayload({ type: 'warning', title: 'AI Assistant Disabled', message: 'WVRP Community Support Assistant has been disabled globally.' }));
    }

    if (sub === 'cooldown') {
      const sec = ctx.isSlash ? ctx.getInteger('seconds') : Number.parseInt(ctx.args[1], 10);
      if (!Number.isFinite(sec) || sec < 1 || sec > 120) {
        return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Cooldown', message: 'Provide cooldown seconds between 1 and 120.', ephemeral: true }));
      }
      communityRepo.updateAiConfig(ctx.guild.id, { cooldown_ms: sec * 1000 });
      return ctx.reply(statusPayload({ type: 'success', title: 'AI Cooldown Updated', message: `AI ticket response cooldown set to **${sec}s**.` }));
    }

    if (sub === 'personality') {
      const preset = (ctx.isSlash ? ctx.getString('preset') : ctx.args[1])?.toLowerCase();
      if (!['professional', 'friendly', 'strict'].includes(preset)) {
        return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Preset', message: 'Choose `professional`, `friendly`, or `strict`.', ephemeral: true }));
      }
      communityRepo.updateAiConfig(ctx.guild.id, { personality: preset });
      return ctx.reply(statusPayload({ type: 'success', title: 'AI Personality Updated', message: `WVRP AI tone set to **${preset}**.` }));
    }

    if (sub === 'allowchannel') {
      const action = (ctx.isSlash ? ctx.getString('action') : ctx.args[1])?.toLowerCase() || 'clear';
      const ch = ctx.isSlash ? ctx.getChannel('channel') : ctx.channel;
      const cfg = communityRepo.getAiConfig(ctx.guild.id);
      let list = JSON.parse(cfg.allowed_channels_json || '[]');
      if (action === 'clear') {
        list = [];
      } else if (action === 'add' && ch) {
        list = [...new Set([...list, ch.id])];
      } else if (action === 'remove' && ch) {
        list = list.filter((id) => id !== ch.id);
      } else {
        return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Arguments', message: 'Provide action (`add|remove|clear`) and a channel.', ephemeral: true }));
      }
      communityRepo.updateAiConfig(ctx.guild.id, { allowed_channels_json: JSON.stringify(list) });
      return ctx.reply(statusPayload({
        type: 'success',
        title: 'AI Channel Allowlist Updated',
        message: list.length > 0 ? `Allowed ticket channels: ${list.map((c) => `<#${c}>`).join(', ')}` : 'AI allowed in **all** open ticket channels.',
      }));
    }

    if (sub === 'escalation') {
      const role = ctx.isSlash ? ctx.interaction.options.getRole('role') : null;
      const keywordsRaw = ctx.isSlash ? ctx.getString('keywords') : ctx.getRestText(1);
      const patch = {};
      if (role) patch.escalation_role_id = role.id;
      if (keywordsRaw) {
        if (keywordsRaw.trim().toLowerCase() === 'clear') {
          patch.escalation_rules_json = '[]';
        } else {
          const parsed = keywordsRaw.split(',').map((k) => k.trim().toLowerCase()).filter(Boolean).slice(0, 25);
          patch.escalation_rules_json = JSON.stringify(parsed);
        }
      }
      const updated = communityRepo.updateAiConfig(ctx.guild.id, patch);
      return ctx.reply(statusPayload({
        type: 'success',
        title: 'Escalation Rules Updated',
        message: [
          `**Escalation Role:** ${updated.escalation_role_id ? `<@&${updated.escalation_role_id}>` : '*None*'}`,
          `**Custom Keywords:** ${updated.escalation_rules_json}`,
        ].join('\n'),
      }));
    }

    if (sub === 'access') {
      const enabledOpt = ctx.isSlash ? ctx.interaction.options.getBoolean('staff_assistant_enabled') : null;
      const minLvlOpt = ctx.isSlash ? ctx.getInteger('min_level') : null;
      const patch = {};
      if (enabledOpt !== null) patch.allow_staff_assistant = enabledOpt;
      if (minLvlOpt !== null) patch.staff_min_level = minLvlOpt;
      const updated = communityRepo.updateAiConfig(ctx.guild.id, patch);
      return ctx.reply(statusPayload({
        type: 'success',
        title: 'Staff Assistant Access Updated',
        message: `Staff AI Assistant: **${updated.allow_staff_assistant ? 'Enabled' : 'Disabled'}** • Minimum Level: **${PERMISSION_LABELS[updated.staff_min_level] || updated.staff_min_level}**`,
      }));
    }

    if (sub === 'kb-set') {
      const topicKey = ctx.isSlash ? ctx.getString('topic_key') : ctx.args[1];
      const title = ctx.isSlash ? ctx.getString('title') : ctx.args[2];
      const content = ctx.isSlash ? ctx.getString('content') : ctx.getRestText(3);
      const category = (ctx.isSlash ? ctx.getString('category') : 'custom') || 'custom';
      const accessLevel = ctx.isSlash ? (ctx.getInteger('access_level') ?? 0) : 0;
      const departmentCode = ctx.isSlash ? ctx.getString('department') : null;
      const saved = knowledgeBaseService.upsertTopic({
        guildId: ctx.guild.id,
        topicKey,
        title,
        category,
        content,
        accessLevel,
        departmentCode,
        updatedBy: ctx.user.id,
      });
      if (!saved.ok) return ctx.reply(statusPayload({ type: 'error', title: 'Invalid KB Topic', message: saved.error, ephemeral: true }));
      return ctx.reply(statusPayload({
        type: 'success',
        title: 'Knowledge Base Topic Saved',
        message: `Saved \`${saved.topic.topic_key}\` (**${saved.topic.title}** • Access Level \`${saved.topic.access_level}\`).`,
      }));
    }

    if (sub === 'kb-delete') {
      const topicKey = ctx.isSlash ? ctx.getString('topic_key') : ctx.args[1];
      if (!topicKey) return ctx.reply(statusPayload({ type: 'error', title: 'Missing Key', message: 'Provide a `topic_key`.', ephemeral: true }));
      const removed = knowledgeBaseService.deleteTopic(ctx.guild.id, topicKey);
      return ctx.reply(statusPayload({
        type: removed ? 'success' : 'warning',
        title: removed ? 'Topic Deleted' : 'Topic Not Found',
        message: removed ? `Removed Knowledge Base topic \`${topicKey}\`.` : `No topic found for \`${topicKey}\`.`,
        ephemeral: true,
      }));
    }

    if (sub === 'logs') {
      const logs = auditRepo.recentAiActivity(ctx.guild.id, 15);
      const body = logs.length
        ? logs.map((l) => `• \`${l.feature}\` ${l.success ? '✅' : '❌'}${l.escalated ? ' 🚨' : ''} (${l.latency_ms}ms) — ${truncate(l.prompt_summary || l.error_text || 'N/A', 80)}`).join('\n')
        : 'No AI activity recorded yet.';
      return ctx.reply(statusPayload({ type: 'info', title: 'Recent AI Activity Logs', message: truncate(body, 3800), ephemeral: true }));
    }

    if (sub === 'failed') {
      const logs = auditRepo.recentFailedAiActivity(ctx.guild.id, 15);
      const body = logs.length
        ? logs.map((l) => `• \`${l.feature}\` (${l.latency_ms}ms) — ${truncate(l.error_text || 'Unknown error', 120)}`).join('\n')
        : 'No failed AI calls recorded.';
      return ctx.reply(statusPayload({ type: 'info', title: 'Failed AI Calls & Diagnostics', message: truncate(body, 3800), ephemeral: true }));
    }

    return ctx.reply(statusPayload({ type: 'error', title: 'Unknown Subcommand', message: 'Use `/ai ask`, `/ai status`, or `/ai kb-list`.', ephemeral: true }));
  },
};
