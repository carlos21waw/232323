import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { applicationRepo } from '../../database/repositories/applicationRepo.js';
import { applicationService } from '../../services/applications/applicationService.js';
import {
  buildApplicationAnalyticsPayload,
  buildApplicationListPayload,
  buildApplicationNotesPayload,
  buildApplicationReviewPayload,
} from '../../embeds/panels/applicationPanels.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { hasPermissionLevel } from '../../utils/permissions.js';
import { parseDurationMs, discordTimestamp } from '../../utils/formatters.js';

export default {
  name: 'applications',
  aliases: ['apps', 'appadmin'],
  description: 'Manage WVRP recruitment queue, assignments, interviews, questions, schedules, and analytics.',
  category: COMMAND_CATEGORIES.APPLICATIONS,
  usage: '/applications <list|assign|clarify|interview|note|analytics|config|question>',
  minLevel: PERMISSION_LEVELS.REVIEWER,
  cooldown: 3,
  slash: new SlashCommandBuilder()
    .setName('applications')
    .setDescription('WVRP Recruitment & Application Management V2.')
    .addSubcommand((s) =>
      s.setName('list')
        .setDescription('List submitted applications by status or track.')
        .addStringOption((o) =>
          o.setName('status')
            .setDescription('Filter by status')
            .setRequired(false)
            .addChoices(
              { name: 'Pending', value: 'pending' },
              { name: 'Info Requested', value: 'info_requested' },
              { name: 'Accepted', value: 'accepted' },
              { name: 'Denied', value: 'denied' },
            )
        )
        .addStringOption((o) =>
          o.setName('type')
            .setDescription('Filter by track')
            .setRequired(false)
            .addChoices(
              { name: 'Staff', value: 'staff' },
              { name: 'Media', value: 'media' },
              { name: 'CET', value: 'cet' },
            )
        )
    )
    .addSubcommand((s) =>
      s.setName('assign')
        .setDescription('Assign an Application Reviewer to an application.')
        .addStringOption((o) => o.setName('code').setDescription('Application code (e.g. APP-A1B2C3)').setRequired(true))
        .addUserOption((o) => o.setName('reviewer').setDescription('Reviewer to assign (defaults to you)').setRequired(false))
    )
    .addSubcommand((s) =>
      s.setName('clarify')
        .setDescription('Request additional information from an applicant via DM.')
        .addStringOption((o) => o.setName('code').setDescription('Application code').setRequired(true))
        .addStringOption((o) => o.setName('message').setDescription('Clarification request sent to applicant').setRequired(true))
    )
    .addSubcommand((s) =>
      s.setName('interview')
        .setDescription('Schedule an applicant interview and notify them via DM.')
        .addStringOption((o) => o.setName('code').setDescription('Application code').setRequired(true))
        .addStringOption((o) => o.setName('in_time').setDescription('Time from now (e.g. 2h, 1d) or ISO date').setRequired(true))
        .addStringOption((o) => o.setName('location').setDescription('Interview VC or instructions').setRequired(false))
        .addStringOption((o) => o.setName('notes').setDescription('Preparation notes for the applicant').setRequired(false))
    )
    .addSubcommand((s) =>
      s.setName('note')
        .setDescription('Add or view internal reviewer notes on an application.')
        .addStringOption((o) => o.setName('action').setDescription('Add or view').setRequired(true).addChoices({ name: 'Add', value: 'add' }, { name: 'View', value: 'view' }))
        .addStringOption((o) => o.setName('code').setDescription('Application code').setRequired(true))
        .addStringOption((o) => o.setName('text').setDescription('Note text (required for Add)').setRequired(false))
    )
    .addSubcommand((s) =>
      s.setName('analytics')
        .setDescription('View recruitment volume, acceptance rate, and reviewer stats.')
        .addIntegerOption((o) => o.setName('days').setDescription('Window in days (7-180)').setMinValue(7).setMaxValue(180).setRequired(false))
    )
    .addSubcommand((s) =>
      s.setName('config')
        .setDescription('Configure recruitment cooldowns, account age, tracks, and channels (Management+).')
        .addIntegerOption((o) => o.setName('cooldown_hours').setDescription('Reapply cooldown hours (0-720)').setMinValue(0).setMaxValue(720).setRequired(false))
        .addIntegerOption((o) => o.setName('min_account_age_days').setDescription('Min Discord account age in days (0-365)').setMinValue(0).setMaxValue(365).setRequired(false))
        .addStringOption((o) => o.setName('allowed_types').setDescription('Comma-separated tracks (e.g. staff,media,cet)').setRequired(false))
        .addStringOption((o) => o.setName('close_in').setDescription('Auto-close window (e.g. 48h, 7d, or "clear")').setRequired(false))
        .addChannelOption((o) => o.setName('discussion_channel').setDescription('Channel for application discussions').setRequired(false))
        .addChannelOption((o) => o.setName('review_channel').setDescription('Channel for application review cards').setRequired(false))
    )
    .addSubcommand((s) =>
      s.setName('question')
        .setDescription('List, add, or delete application questions (Management+).')
        .addStringOption((o) => o.setName('action').setDescription('Question action').setRequired(true).addChoices({ name: 'List', value: 'list' }, { name: 'Add', value: 'add' }, { name: 'Delete', value: 'delete' }))
        .addStringOption((o) => o.setName('prompt').setDescription('Question text (when adding)').setRequired(false))
        .addIntegerOption((o) => o.setName('id').setDescription('Question numeric ID (when deleting)').setRequired(false))
    ),
  async execute(ctx) {
    if (!ctx.guild) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Guild Only', message: 'This command must be run inside a server.', ephemeral: true }));
    }
    const sub = ctx.subcommand || (ctx.args[0]?.toLowerCase() || 'list');

    if (sub === 'list') {
      const status = ctx.isSlash ? ctx.getString('status') : (ctx.args[1] || null);
      const appType = ctx.isSlash ? ctx.getString('type') : null;
      const apps = applicationRepo.listApplications(ctx.guild.id, { status, appType, limit: 20 });
      const label = [status ? `Status: ${status.toUpperCase()}` : 'All Statuses', appType ? `Track: ${appType.toUpperCase()}` : 'All Tracks'].join(' • ');
      return ctx.reply(buildApplicationListPayload(apps, label));
    }

    if (sub === 'analytics') {
      const daysRaw = ctx.isSlash ? ctx.getInteger('days') : Number.parseInt(ctx.args[1], 10);
      const days = Number.isFinite(daysRaw) && daysRaw >= 7 && daysRaw <= 180 ? daysRaw : 30;
      const stats = applicationRepo.getAnalytics(ctx.guild.id, days);
      return ctx.reply(buildApplicationAnalyticsPayload(stats));
    }

    if (sub === 'assign') {
      const code = (ctx.isSlash ? ctx.getString('code') : ctx.args[1])?.toUpperCase();
      const reviewer = (await ctx.getUser(2, 'reviewer')) || ctx.user;
      if (!code) return ctx.reply(statusPayload({ type: 'error', title: 'Missing Code', message: 'Provide an application code.', ephemeral: true }));
      const app = applicationRepo.getByCode(code);
      if (!app) return ctx.reply(statusPayload({ type: 'error', title: 'Not Found', message: `Application \`${code}\` not found.`, ephemeral: true }));
      const res = await applicationService.assignReviewer({
        client: ctx.client,
        applicationId: app.id,
        actorUser: ctx.user,
        reviewerUserId: reviewer.id,
      });
      if (!res.ok) return ctx.reply(statusPayload({ type: 'error', title: 'Assign Failed', message: res.error, ephemeral: true }));
      return ctx.reply(statusPayload({
        type: 'success',
        title: 'Reviewer Assigned',
        message: `Application \`${code}\` assigned to <@${reviewer.id}>.`,
        ephemeral: true,
      }));
    }

    if (sub === 'clarify') {
      const code = (ctx.isSlash ? ctx.getString('code') : ctx.args[1])?.toUpperCase();
      const message = ctx.isSlash ? ctx.getString('message') : ctx.getRestText(2);
      if (!code || !message) return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Arguments', message: 'Provide `code` and `message`.', ephemeral: true }));
      const app = applicationRepo.getByCode(code);
      if (!app) return ctx.reply(statusPayload({ type: 'error', title: 'Not Found', message: `Application \`${code}\` not found.`, ephemeral: true }));
      await ctx.defer({ ephemeral: true });
      const res = await applicationService.requestClarification({
        client: ctx.client,
        guild: ctx.guild,
        applicationId: app.id,
        reviewerUser: ctx.user,
        message,
      });
      if (!res.ok) return ctx.reply(statusPayload({ type: 'error', title: 'Clarify Failed', message: res.error, ephemeral: true }));
      return ctx.reply(statusPayload({
        type: 'success',
        title: 'Clarification Sent',
        message: `Application \`${code}\` updated to \`INFO_REQUESTED\`. ${res.dmDelivered ? 'Applicant notified via DM.' : `DM failed (${res.dmError}).`}`,
        ephemeral: true,
      }));
    }

    if (sub === 'interview') {
      const code = (ctx.isSlash ? ctx.getString('code') : ctx.args[1])?.toUpperCase();
      const timeStr = ctx.isSlash ? ctx.getString('in_time') : ctx.args[2];
      const location = (ctx.isSlash ? ctx.getString('location') : null) || 'WVRP Interview Waiting VC';
      const notes = ctx.isSlash ? ctx.getString('notes') : ctx.getRestText(3);
      if (!code || !timeStr) {
        return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Arguments', message: 'Provide `code` and `in_time` (e.g. `2h`, `1d`, or ISO timestamp).', ephemeral: true }));
      }
      const app = applicationRepo.getByCode(code);
      if (!app) return ctx.reply(statusPayload({ type: 'error', title: 'Not Found', message: `Application \`${code}\` not found.`, ephemeral: true }));

      const durMs = parseDurationMs(timeStr);
      const parsedIso = Date.parse(timeStr);
      const scheduledAt = durMs ? Date.now() + durMs : (Number.isFinite(parsedIso) ? parsedIso : null);
      if (!scheduledAt || scheduledAt <= Date.now()) {
        return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Time', message: 'Provide a valid future duration (`2h`, `1d`) or ISO date.', ephemeral: true }));
      }

      await ctx.defer({ ephemeral: true });
      const res = await applicationService.scheduleInterview({
        client: ctx.client,
        guild: ctx.guild,
        applicationId: app.id,
        reviewerUser: ctx.user,
        scheduledAt,
        location,
        notes,
      });
      if (!res.ok) return ctx.reply(statusPayload({ type: 'error', title: 'Schedule Failed', message: res.error, ephemeral: true }));
      return ctx.reply(statusPayload({
        type: 'success',
        title: 'Interview Scheduled',
        message: `Interview for \`${code}\` scheduled ${discordTimestamp(scheduledAt, 'F')}. ${res.dmDelivered ? 'Applicant notified via DM.' : `DM failed (${res.dmError}).`}`,
        ephemeral: true,
      }));
    }

    if (sub === 'note') {
      const action = (ctx.isSlash ? ctx.getString('action') : ctx.args[1])?.toLowerCase() || 'view';
      const code = (ctx.isSlash ? ctx.getString('code') : ctx.args[2])?.toUpperCase();
      const text = ctx.isSlash ? ctx.getString('text') : ctx.getRestText(3);
      if (!code) return ctx.reply(statusPayload({ type: 'error', title: 'Missing Code', message: 'Provide an application code.', ephemeral: true }));
      const app = applicationRepo.getByCode(code);
      if (!app) return ctx.reply(statusPayload({ type: 'error', title: 'Not Found', message: `Application \`${code}\` not found.`, ephemeral: true }));

      if (action === 'add') {
        if (!text) return ctx.reply(statusPayload({ type: 'error', title: 'Missing Text', message: 'Provide note text.', ephemeral: true }));
        applicationRepo.addApplicationNote({ applicationId: app.id, authorId: ctx.user.id, note: text });
      }
      const notes = applicationRepo.listApplicationNotes(app.id);
      return ctx.reply(buildApplicationNotesPayload(app, notes));
    }

    // Management+ Configuration Subcommands
    if (!hasPermissionLevel(ctx.member, PERMISSION_LEVELS.MANAGEMENT)) {
      return ctx.reply(statusPayload({
        type: 'error',
        title: 'Management Required',
        message: 'Only Management+ can modify application configuration or questions.',
        ephemeral: true,
      }));
    }

    if (sub === 'config') {
      const patch = {};
      const cooldownHours = ctx.isSlash ? ctx.getInteger('cooldown_hours') : null;
      const minAge = ctx.isSlash ? ctx.getInteger('min_account_age_days') : null;
      const allowedRaw = ctx.isSlash ? ctx.getString('allowed_types') : null;
      const closeIn = ctx.isSlash ? ctx.getString('close_in') : null;
      const discCh = ctx.isSlash ? ctx.getChannel('discussion_channel') : null;
      const revCh = ctx.isSlash ? ctx.getChannel('review_channel') : null;

      if (cooldownHours !== null) patch.cooldown_hours = cooldownHours;
      if (minAge !== null) patch.min_account_age_days = minAge;
      if (allowedRaw) {
        const list = allowedRaw.split(',').map((t) => t.trim().toLowerCase()).filter((t) => ['staff', 'media', 'cet'].includes(t));
        if (list.length === 0) {
          return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Tracks', message: 'Allowed tracks must include at least one of: `staff`, `media`, `cet`.', ephemeral: true }));
        }
        patch.allowed_types_json = JSON.stringify([...new Set(list)]);
      }
      if (closeIn) {
        if (closeIn.toLowerCase() === 'clear') {
          patch.close_at = null;
        } else {
          const ms = parseDurationMs(closeIn);
          if (!ms) return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Duration', message: 'Use a duration like `48h` or `7d`, or `clear`.', ephemeral: true }));
          patch.close_at = Date.now() + ms;
        }
      }
      if (discCh) patch.discussion_channel_id = discCh.id;
      if (revCh) patch.review_channel_id = revCh.id;

      const updated = applicationRepo.updateConfig(ctx.guild.id, patch);
      return ctx.reply(statusPayload({
        type: 'success',
        title: 'Recruitment Configuration Updated',
        message: [
          `**Enabled:** ${updated.enabled ? 'Yes' : 'No'}`,
          `**Allowed Tracks:** \`${updated.allowed_types_json}\``,
          `**Cooldown Hours:** \`${updated.cooldown_hours}h\``,
          `**Min Account Age:** \`${updated.min_account_age_days}d\``,
          `**Close Window:** ${updated.close_at ? discordTimestamp(updated.close_at, 'F') : '*No scheduled close*'}`,
          `**Discussion Channel:** ${updated.discussion_channel_id ? `<#${updated.discussion_channel_id}>` : '*Default env*'}`,
          `**Review Channel:** ${updated.review_channel_id ? `<#${updated.review_channel_id}>` : '*Default env*'}`,
        ].join('\n'),
        ephemeral: true,
      }));
    }

    if (sub === 'question') {
      const action = (ctx.isSlash ? ctx.getString('action') : ctx.args[1])?.toLowerCase() || 'list';
      if (action === 'add') {
        const prompt = ctx.isSlash ? ctx.getString('prompt') : ctx.getRestText(2);
        if (!prompt) return ctx.reply(statusPayload({ type: 'error', title: 'Missing Prompt', message: 'Provide `prompt` text.', ephemeral: true }));
        const q = applicationRepo.addQuestion({
          guildId: ctx.guild.id,
          key: `custom_${Date.now()}`,
          prompt,
        });
        return ctx.reply(statusPayload({ type: 'success', title: 'Question Added', message: `Added question \`#${q.id}\`: ${q.prompt}`, ephemeral: true }));
      }
      if (action === 'delete') {
        const id = ctx.isSlash ? ctx.getInteger('id') : Number.parseInt(ctx.args[2], 10);
        if (!Number.isFinite(id)) return ctx.reply(statusPayload({ type: 'error', title: 'Invalid ID', message: 'Provide numeric question ID.', ephemeral: true }));
        const ok = applicationRepo.deleteQuestion(ctx.guild.id, id);
        return ctx.reply(statusPayload({ type: ok ? 'success' : 'warning', title: ok ? 'Question Deleted' : 'Not Found', message: ok ? `Deleted question #${id}.` : `Question #${id} not found.`, ephemeral: true }));
      }
      const list = applicationRepo.getQuestions(ctx.guild.id);
      const body = list.map((q) => `• **#${q.id}** (\`${q.question_key}\`, max ${q.max_length}) — ${q.prompt}`).join('\n') || 'No questions configured.';
      return ctx.reply(statusPayload({ type: 'info', title: `Application Questions (${list.length})`, message: body, ephemeral: true }));
    }

    // Fallback: inspect specific code if reviewer passed it
    return ctx.reply(statusPayload({ type: 'error', title: 'Unknown Subcommand', message: 'Use `/applications <list|assign|clarify|interview|note|analytics|config|question>`.', ephemeral: true }));
  },
};
