import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { MessageFlags } from 'discord.js';
import { initializeDatabase, resetDbForTesting } from '../../bot/database/index.js';
import { systemHealthService } from '../../bot/services/monitoring/systemHealthService.js';
import { securityService } from '../../bot/services/security/securityService.js';
import { backupService } from '../../bot/services/database/backupService.js';
import { ticketRepo } from '../../bot/database/repositories/ticketRepo.js';
import { ticketService } from '../../bot/services/tickets/ticketService.js';
import * as ticketPanels from '../../bot/embeds/panels/ticketPanels.js';
import { staffRepo } from '../../bot/database/repositories/staffRepo.js';
import { staffAnalyticsService } from '../../bot/services/moderation/staffAnalyticsService.js';
import { applicationRepo } from '../../bot/database/repositories/applicationRepo.js';
import { applicationService } from '../../bot/services/applications/applicationService.js';
import { buildApplicationReviewPayload, buildApplicantDmPayload } from '../../bot/embeds/panels/applicationPanels.js';
import { knowledgeBaseService } from '../../bot/services/groq/knowledgeBase.js';
import { summarizeTicketMemory, suggestCategoryAndEscalation } from '../../bot/services/groq/ticketAI.js';
import { engagementRepo } from '../../bot/database/repositories/engagementRepo.js';
import { engagementService } from '../../bot/services/community/engagementService.js';
import { communityRepo } from '../../bot/database/repositories/communityRepo.js';
import { sessionService } from '../../bot/services/sessions/sessionService.js';
import { buildLiveSessionsPanelPayload } from '../../bot/embeds/panels/sessionPanels.js';
import { createWvrpClient } from '../../bot/client.js';
import { loadCommands } from '../../bot/handlers/commandHandler.js';
import { commandRegistryService } from '../../bot/services/registry/commandRegistryService.js';
import { getRolesConfig } from '../../bot/config/roles.js';
import { APPLICATION_DECISIONS, PERMISSION_LEVELS } from '../../shared/constants/index.js';

function makeMemberWithRoles(roleIds = [], isAdmin = false) {
  const map = new Map();
  for (const id of roleIds) {
    if (id) map.set(id, { id });
  }
  return {
    permissions: {
      has: () => isAdmin,
    },
    roles: {
      cache: map,
    },
  };
}

test('System Health Monitoring V2: gateway, missed jobs, honest UNKNOWN integrations, failure tracking, and safe self-healing', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wvrp-v2-health-'));
  const prevEnv = {
    ERLC_API_KEY: process.env.ERLC_API_KEY,
    GROQ_API_KEY: process.env.GROQ_API_KEY,
    SAPLING_API_KEY: process.env.SAPLING_API_KEY,
    COOKIE_API_KEY: process.env.COOKIE_API_KEY,
    BLOXLINK_API_KEY: process.env.BLOXLINK_API_KEY,
    ROBLOX_OPEN_CLOUD_KEY: process.env.ROBLOX_OPEN_CLOUD_KEY,
    ROBLOX_GROUP_ID: process.env.ROBLOX_GROUP_ID,
  };
  delete process.env.ERLC_API_KEY;
  delete process.env.GROQ_API_KEY;
  delete process.env.SAPLING_API_KEY;
  delete process.env.COOKIE_API_KEY;
  delete process.env.BLOXLINK_API_KEY;
  delete process.env.ROBLOX_OPEN_CLOUD_KEY;
  delete process.env.ROBLOX_GROUP_ID;

  try {
    resetDbForTesting();
    initializeDatabase(path.join(tmpDir, 'health.db'));

    systemHealthService.recordGatewayState({ status: 'CONNECTED', pingMs: 38, reconnected: true });
    const dbCheck = systemHealthService.checkDatabaseHealth();
    assert.equal(dbCheck.ok, true);
    assert.equal(dbCheck.status, 'HEALTHY');

    // Integrations without keys MUST report UNKNOWN honestly
    const integrations = systemHealthService.getIntegrationsSnapshot();
    assert.equal(integrations.length, 6);
    for (const item of integrations) {
      assert.equal(item.status, 'UNKNOWN', `Expected UNKNOWN for unconfigured integration ${item.name}`);
    }

    // Missed job detection
    systemHealthService.recordJobStart('erlc_polling', 30000);
    systemHealthService.recordJobFinish('erlc_polling', true);
    const futureNow = Date.now() + 5 * 60 * 1000;
    const missed = systemHealthService.detectMissedJobs(futureNow);
    assert.ok(missed.some((m) => m.jobName === 'erlc_polling'));

    // Repeated command failure detection without alert crash
    for (let i = 0; i < 3; i += 1) {
      await systemHealthService.recordCommandExecution({
        client: null,
        guildId: 'g1',
        commandName: 'testcmd',
        source: 'slash',
        userId: 'u1',
        success: false,
        latencyMs: 12,
        errorMessage: 'Simulated failure Bearer supersecret1234567890abcd',
      });
    }

    const report = systemHealthService.getFullHealthReport(null);
    assert.equal(report.commands.failed24h, 3);
    assert.equal(report.commands.topFailed[0].command_name, 'testcmd');
    assert.ok(report.recentExceptions.length >= 1);
    // Secret redacted in persisted exception message
    assert.equal(report.recentExceptions.some((e) => e.message.includes('supersecret1234567890abcd')), false);

    // Safe self-healing restarts only registered safe restarter hooks and does not touch business records
    let restarted = 0;
    systemHealthService.registerJobRestarter('stalled_poll', () => {
      restarted += 1;
    });
    const heal = await systemHealthService.runSafeSelfHealing({});
    assert.equal(heal.ok, true);
    assert.ok(heal.actions.some((a) => a.includes('WAL checkpoint')));
    assert.equal(restarted, 0); // stalled_poll wasn't in job_heartbeats overdue state yet
  } finally {
    Object.entries(prevEnv).forEach(([k, v]) => {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    });
    resetDbForTesting();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Security & Backup V2: burst detection without auto-punishment, secret redaction, and verified WAL backups', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wvrp-v2-sec-'));
  const backupDir = path.join(tmpDir, 'backups');
  const dbPath = path.join(tmpDir, 'sec.db');
  const prevDbPath = process.env.DATABASE_PATH;
  process.env.DATABASE_PATH = dbPath;

  try {
    resetDbForTesting();
    initializeDatabase(dbPath);

    // Rate limit abuse logs incident without auto-banning/kicking
    for (let i = 0; i < 10; i += 1) {
      await securityService.checkRateLimitAndRecord({
        guildId: 'g1',
        userId: 'spammer-1',
        scope: 'slash_test',
        maxHits: 2,
        windowMs: 60000,
      });
    }

    // Ticket burst detection
    for (let i = 0; i < 4; i += 1) {
      ticketRepo.create({
        ticketCode: `WVRP-B${i}`,
        guildId: 'g1',
        channelId: `ch-${i}`,
        openerId: 'burst-user',
        category: 'general',
      });
    }
    const burst = await securityService.detectTicketBurst({ guildId: 'g1', userId: 'burst-user' });
    assert.equal(burst.suspicious, true);

    // Application spam detection
    for (let i = 0; i < 3; i += 1) {
      applicationRepo.createSubmission({
        applicationCode: `APP-SP${i}`,
        guildId: 'g1',
        applicantDiscordId: 'app-spammer',
        applicantDiscordTag: 'spammer#1',
        answers: [{ key: 'k', prompt: 'Q', answer: 'A' }],
      });
    }
    const appSpam = await securityService.detectApplicationSpam({ guildId: 'g1', userId: 'app-spammer' });
    assert.equal(appSpam.suspicious, true);

    const incidents = securityService.listIncidents('g1');
    assert.ok(incidents.length >= 3);
    const reviewed = securityService.reviewIncident(incidents[0].incident_code, 'mgmt-1', 'reviewed');
    assert.equal(reviewed.status, 'reviewed');

    // Secret redaction & SQLite integrity check
    assert.equal(securityService.verifySecretRedaction().ok, true);
    assert.equal(securityService.checkDatabaseIntegrity().ok, true);

    // Backup create -> verify -> prune (keeps >= 3) -> restore
    const createdBackups = [];
    for (let i = 0; i < 4; i += 1) {
      const b = await backupService.createBackup({ backupDir, prefix: `test-${i}` });
      assert.equal(b.ok, true);
      createdBackups.push(b.path);
    }
    assert.equal(backupService.listBackups(backupDir).length, 4);
    const verifyRes = backupService.verifyBackupFile(createdBackups[0]);
    assert.equal(verifyRes.ok, true);

    // Force mtime old on all backups; pruneOldBackups must always keep minimum 3 newest files
    const ancient = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000);
    for (const p of createdBackups) fs.utimesSync(p, ancient, ancient);
    const pruned = backupService.pruneOldBackups({ backupDir, retentionDays: 1 });
    assert.equal(pruned, 1);
    const remainingBackups = backupService.listBackups(backupDir);
    assert.equal(remainingBackups.length, 3);

    resetDbForTesting();
    const restored = backupService.restoreBackup({ backupPath: remainingBackups[0].path, targetDbPath: path.join(tmpDir, 'restored.db') });
    assert.equal(restored.ok, true);
  } finally {
    if (prevDbPath === undefined) delete process.env.DATABASE_PATH;
    else process.env.DATABASE_PATH = prevDbPath;
    resetDbForTesting();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Tickets V2: RBAC category checks, ownership override, 19 distinct V2 cards, and safe transcript-first closure', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wvrp-v2-tkt-'));
  delete process.env.COOKIE_API_KEY;

  try {
    resetDbForTesting();
    initializeDatabase(path.join(tmpDir, 'tickets.db'));

    const roles = getRolesConfig();
    const trialMember = makeMemberWithRoles([roles.trialStaff[0] || 'trial-role'], false);
    const highRankMember = makeMemberWithRoles([roles.highRank[0] || 'hr-role'], false);

    // Trial staff can handle general if role matched or if admin; let's test explicit HR vs Management categories
    assert.equal(ticketService.canStaffHandleCategory(trialMember, 'management'), false);
    assert.equal(ticketService.canStaffHandleCategory(highRankMember, 'high_rank'), Boolean(roles.highRank[0]));
    assert.equal(ticketService.canOverrideOwnership(trialMember), false);

    const step1 = ticketService.stepPriority('normal', 'up');
    assert.equal(step1.next, 'high');
    const step2 = ticketService.stepPriority('high', 'down');
    assert.equal(step2.next, 'normal');

    // All 19 distinct V2 action payloads
    const sampleTicket = {
      id: 1,
      ticket_code: 'WVRP-V2CARD',
      category: 'general',
      opener_id: '1001',
      priority: 'normal',
      status: 'open',
      created_at: Date.now() - 60000,
    };
    const payloads = [
      ticketPanels.buildTicketOpenedPayload(sampleTicket, { tag: 'user#1' }),
      ticketPanels.buildTicketClaimedPayload(sampleTicket, '2001'),
      ticketPanels.buildTicketUnclaimedPayload(sampleTicket, '2001'),
      ticketPanels.buildTicketEscalatedPayload(sampleTicket, '2001', 'Urgent'),
      ticketPanels.buildTicketAssignedManagementPayload(sampleTicket, '2001', '3001'),
      ticketPanels.buildTicketMemberChangePayload({ ticket: sampleTicket, targetId: '4001', actorId: '2001', added: true }),
      ticketPanels.buildTicketMemberChangePayload({ ticket: sampleTicket, targetId: '4001', actorId: '2001', added: false }),
      ticketPanels.buildTicketPriorityIncreasedPayload(sampleTicket, '2001', 'high', 'normal'),
      ticketPanels.buildTicketPriorityDecreasedPayload(sampleTicket, '2001', 'normal', 'high'),
      ticketPanels.buildTicketRenamedPayload(sampleTicket, '2001', 'new-ticket-name'),
      ticketPanels.buildTicketAiEnabledPayload(sampleTicket, '2001'),
      ticketPanels.buildTicketAiDisabledPayload(sampleTicket, '2001'),
      ticketPanels.buildTicketAiStatePayload(sampleTicket, '2001', true),
      ticketPanels.buildTicketAiStatePayload(sampleTicket, '2001', false),
      ticketPanels.buildTicketInfoRequestedPayload(sampleTicket, '2001', 'Attach clip'),
      ticketPanels.buildTicketMarkedPendingPayload(sampleTicket, '2001', 'Waiting on user'),
      ticketPanels.buildTicketReopenedPayload(sampleTicket, '2001', 'Follow-up'),
      ticketPanels.buildCloseRequestPayload(sampleTicket, '2001'),
      ticketPanels.buildTicketClosedSummaryPayload({
        ticket: sampleTicket,
        closedById: '2001',
        handledById: '2001',
        openedAt: sampleTicket.created_at,
        closedAt: Date.now(),
        durationMs: 60000,
        messagesCount: 5,
      }),
    ];
    assert.equal(payloads.length, 19);
    for (const p of payloads) {
      assert.ok((p.flags & MessageFlags.IsComponentsV2) === MessageFlags.IsComponentsV2);
      assert.ok(p.components[0].toJSON());
    }

    // Safe closure check: CookieAPI unconfigured, local HTML archive succeeds -> safeToDeleteChannel === true
    const createdTicket = ticketRepo.create({
      ticketCode: 'WVRP-CLOSE1',
      guildId: 'g1',
      channelId: 'ch-close-1',
      openerId: 'u1',
      category: 'general',
    });
    const mockGuild = { id: 'g1', client: { channels: { fetch: async () => null } } };
    const closeRes = await ticketService.closeTicket({
      guild: mockGuild,
      channel: null,
      ticket: createdTicket,
      closedByUser: { id: 'staff-1', tag: 'staff#1' },
      reason: 'Resolved cleanly',
    });
    assert.equal(closeRes.ok, true);
    assert.equal(closeRes.safeToDeleteChannel, true);
    if (closeRes.filePath && fs.existsSync(closeRes.filePath)) {
      fs.unlinkSync(closeRes.filePath);
    }
  } finally {
    resetDbForTesting();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Staff Management V2: holistic scoring, leaderboard, guild report, and private Management note isolation', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wvrp-v2-staff-'));
  try {
    resetDbForTesting();
    initializeDatabase(path.join(tmpDir, 'staff.db'));

    staffRepo.upsertStaffRecord('g1', 'staff-1', 'Moderator', 'active');
    const shift = staffRepo.startShift('g1', 'staff-1', 'WVSP', true).shift;
    assert.ok(shift.id);
    staffRepo.endShift('g1', 'staff-1', 'Completed shift');
    staffRepo.createRecognition({
      recognitionCode: 'REC-10',
      guildId: 'g1',
      targetUserId: 'staff-1',
      issuerId: 'mgmt-1',
      category: 'commendation',
      message: 'Exemplary patrol',
      pointsAwarded: 20,
    });
    staffRepo.addStaffNote({
      guildId: 'g1',
      targetUserId: 'staff-1',
      authorId: 'mgmt-1',
      note: 'STRICTLY CONFIDENTIAL MANAGEMENT OBSERVATION',
    });

    const publicProfile = staffAnalyticsService.getStaffProfile('g1', 'staff-1', { includePrivateNotes: false });
    assert.equal(publicProfile.privateNotes, undefined);
    assert.ok(publicProfile.performance.score >= 50);

    const mgmtProfile = staffAnalyticsService.getStaffProfile('g1', 'staff-1', { includePrivateNotes: true });
    assert.equal(mgmtProfile.privateNotes.length, 1);
    assert.match(mgmtProfile.privateNotes[0].note, /CONFIDENTIAL/);

    const lb = staffAnalyticsService.getLeaderboard('g1', 'month', 5);
    assert.equal(lb[0].userId, 'staff-1');

    const report = staffAnalyticsService.generateGuildStaffReport('g1', 30);
    assert.equal(report.rosterCount, 1);
    assert.equal(report.recognitionsCount, 1);
  } finally {
    resetDbForTesting();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Recruitment & Applications V2: eligibility windows, cooldowns, duplicate blocks, reviewer assignment, clarification, interview, and DM privacy', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wvrp-v2-app-'));
  try {
    resetDbForTesting();
    initializeDatabase(path.join(tmpDir, 'apps.db'));

    const oldUser = { id: 'cand-1', tag: 'cand#1', createdTimestamp: Date.now() - 30 * 24 * 60 * 60 * 1000 };
    const brandNewUser = { id: 'cand-new', tag: 'new#1', createdTimestamp: Date.now() - 2 * 60 * 60 * 1000 };

    applicationRepo.updateConfig('g1', { min_account_age_days: 7, cooldown_hours: 48, allowed_types_json: ['staff', 'cet'] });

    // Brand new account rejected
    assert.equal(applicationService.checkEligibility({ guildId: 'g1', discordUser: brandNewUser, appType: 'staff' }).ok, false);
    // Disallowed track rejected
    assert.equal(applicationService.checkEligibility({ guildId: 'g1', discordUser: oldUser, appType: 'media' }).ok, false);

    // Submit valid staff application
    const sub = await applicationService.submitApplication({
      client: null,
      guildId: 'g1',
      discordUser: oldUser,
      appType: 'staff',
      source: 'discord_modal',
      answers: [{ key: 'why_wvrp', prompt: 'Why WVRP?', answer: 'Dedicated realistic roleplay contributor.' }],
    });
    assert.equal(sub.ok, true);

    // Duplicate active submission blocked
    const dup = applicationService.checkEligibility({ guildId: 'g1', discordUser: oldUser, appType: 'staff' });
    assert.equal(dup.ok, false);
    assert.match(dup.error, /already have an active submission/i);

    // Assign reviewer, request clarification, schedule interview, add note
    const assigned = await applicationService.assignReviewer({
      client: null,
      applicationId: sub.application.id,
      actorUser: { id: 'rev-1' },
      reviewerUserId: 'rev-2',
    });
    assert.equal(assigned.application.assigned_reviewer_id, 'rev-2');

    const clarified = await applicationService.requestClarification({
      client: null,
      guild: null,
      applicationId: sub.application.id,
      reviewerUser: { id: 'rev-2' },
      message: 'Please clarify your timezone availability.',
    });
    assert.equal(clarified.application.status, APPLICATION_DECISIONS.INFO_REQUESTED);

    const iv = await applicationService.scheduleInterview({
      client: null,
      guild: null,
      applicationId: sub.application.id,
      reviewerUser: { id: 'rev-2' },
      scheduledAt: Date.now() + 7200000,
      location: 'WVRP Interview VC #1',
    });
    assert.equal(iv.ok, true);

    applicationRepo.addApplicationNote({ applicationId: sub.application.id, authorId: 'rev-2', note: 'Internal reviewer observation' });

    // Review card has all 9 interactive workflow buttons
    const reviewJson = JSON.stringify(buildApplicationReviewPayload(iv.application).components[0].toJSON());
    for (const label of ['Accept', 'Accept with Reason', 'Deny', 'Deny with Reason', 'Request More Info', 'Claim / Reassign', 'View Submission', 'History', 'Open Ticket']) {
      assert.ok(reviewJson.includes(label), `Missing review button: ${label}`);
    }

    // Decide denial -> cooldown kicks in
    const denied = await applicationService.decideApplication({
      client: null,
      guild: null,
      applicationId: sub.application.id,
      reviewerUser: { id: 'rev-2', tag: 'rev2#1' },
      decision: APPLICATION_DECISIONS.DENIED,
      reason: 'Need stronger scenario detail.',
    });
    assert.equal(denied.ok, true);

    const cooldownBlocked = applicationService.checkEligibility({ guildId: 'g1', discordUser: oldUser, appType: 'staff' });
    assert.equal(cooldownBlocked.ok, false);
    assert.match(cooldownBlocked.error, /cooldown/i);

    // Applicant DM payloads never expose Sapling diagnostics or internal reviewer notes
    const dmJson = JSON.stringify(buildApplicantDmPayload({
      application: { ...denied.application, sapling_score: 0.88 },
      status: APPLICATION_DECISIONS.DENIED,
      reason: 'Need stronger scenario detail.',
    }).components[0].toJSON()).toLowerCase();
    assert.equal(dmJson.includes('sapling'), false);
    assert.equal(dmJson.includes('internal reviewer observation'), false);
  } finally {
    resetDbForTesting();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('AI Staff Assistant V2 & Rank-Aware KB: ACL filtering, ticket memory anti-repetition, and triage suggestions', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wvrp-v2-ai-'));
  try {
    resetDbForTesting();
    initializeDatabase(path.join(tmpDir, 'ai.db'));

    const memberTopics = knowledgeBaseService.listTopics('g1', { maxAccessLevel: PERMISSION_LEVELS.MEMBER });
    const staffTopics = knowledgeBaseService.listTopics('g1', { maxAccessLevel: PERMISSION_LEVELS.STAFF });
    const mgmtTopics = knowledgeBaseService.listTopics('g1', { maxAccessLevel: PERMISSION_LEVELS.MANAGEMENT });

    assert.equal(memberTopics.some((t) => t.topic_key === 'mgmt_escalation_protocol'), false);
    assert.equal(staffTopics.some((t) => t.topic_key === 'mgmt_escalation_protocol'), false);
    assert.equal(mgmtTopics.some((t) => t.topic_key === 'mgmt_escalation_protocol'), true);

    const staffCtx = knowledgeBaseService.buildPromptContext('g1', 'management escalation confidential ia', { maxAccessLevel: PERMISSION_LEVELS.STAFF });
    assert.equal(staffCtx.includes('CONFIDENTIAL MANAGEMENT ONLY'), false);
    const mgmtCtx = knowledgeBaseService.buildPromptContext('g1', 'management escalation confidential ia', { maxAccessLevel: PERMISSION_LEVELS.MANAGEMENT });
    assert.ok(mgmtCtx.includes('CONFIDENTIAL MANAGEMENT ONLY'));

    const memory = summarizeTicketMemory([
      { is_bot: 0, content: 'Hello' },
      { is_bot: 1, content: 'Please provide your Roblox username and incident details.' },
    ]);
    assert.match(memory, /DO NOT repeat already-answered/i);

    const triage = suggestCategoryAndEscalation('I want to file an Internal Affairs complaint against a staff member');
    assert.equal(triage.suggestedCategory, 'internal_affairs');
    assert.equal(triage.shouldEscalate, true);
  } finally {
    resetDbForTesting();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Community Engagement V2 & ER:LC Session V2: deduplicated milestones, polls, suggestions, active session peaks & attendance', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wvrp-v2-comm-'));
  try {
    resetDbForTesting();
    initializeDatabase(path.join(tmpDir, 'comm.db'));

    // Milestone deduplication
    let milestoneSentCount = 0;
    const mockGuild = {
      id: 'g1',
      name: 'West Virginia Roleplay',
      client: {
        channels: {
          fetch: async () => ({
            isTextBased: () => true,
            send: async () => {
              milestoneSentCount += 1;
              return { id: 'ms-1' };
            },
          }),
        },
      },
    };
    const m1 = await engagementService.checkAndSendMilestone({ client: mockGuild.client, guild: mockGuild, milestoneType: 'members', currentValue: 500, channelId: 'ch-ms' });
    const m2 = await engagementService.checkAndSendMilestone({ client: mockGuild.client, guild: mockGuild, milestoneType: 'members', currentValue: 500, channelId: 'ch-ms' });
    assert.equal(m1.sent, true);
    assert.equal(m2.sent, false);
    assert.equal(m2.reason, 'already_sent');
    assert.equal(milestoneSentCount, 1);

    // Poll vote switching & removal
    const poll = engagementRepo.createPoll({
      pollCode: 'POL-T1',
      guildId: 'g1',
      channelId: 'ch-poll',
      creatorId: 'staff-1',
      question: 'Preferred patrol time?',
      options: ['Evening', 'Afternoon'],
      endsAt: Date.now() + 60000,
    });
    assert.equal(engagementRepo.votePoll(poll.id, 'u1', 0).action, 'voted');
    assert.equal(engagementRepo.votePoll(poll.id, 'u1', 1).action, 'switched');
    assert.equal(engagementRepo.getPollResults(poll.id).counts[1], 1);
    assert.equal(engagementRepo.votePoll(poll.id, 'u1', 1).action, 'removed');
    assert.equal(engagementRepo.getPollResults(poll.id).total, 0);

    // Suggestion voting & decision
    const sug = engagementRepo.createSuggestion({
      suggestionCode: 'SUG-T1',
      guildId: 'g1',
      channelId: 'ch-sug',
      authorId: 'u1',
      title: 'Add Traffic Unit',
      content: 'Dedicated highway safety division.',
    });
    engagementRepo.voteSuggestion(sug.id, 'u2', 1);
    engagementRepo.voteSuggestion(sug.id, 'u3', -1);
    assert.deepEqual(engagementRepo.getSuggestionCounts(sug.id), { up: 1, down: 1 });
    const sugRev = await engagementService.reviewSuggestion({
      client: null,
      guildId: 'g1',
      code: 'SUG-T1',
      reviewerUser: { id: 'hr-1' },
      status: 'approved',
      reason: 'Scheduled for next department update.',
    });
    assert.equal(sugRev.suggestion.status, 'approved');

    // ER:LC Session V2 peaks, attendance, shutdown duration, and honest offline label
    const startup = sessionService.createSession({ guildId: 'g1', hostId: 'hr-1', status: 'startup', peakPlayers: 12 });
    sessionService.updateSessionMetrics(startup.id, { playerCount: 44, queueCount: 5 });
    assert.equal(sessionService.getActiveSession('g1').peak_players, 44);

    sessionService.syncStaffAttendance(startup.id, 'g1', [{ username: 'WVSP_John', robloxId: '101', permission: 'Administrator' }], new Map([['101', 'u1']]));
    assert.equal(sessionService.listAttendance(startup.id).length, 1);

    sessionService.createSession({ guildId: 'g1', hostId: 'hr-1', status: 'shutdown' });
    assert.equal(sessionService.getActiveSession('g1'), null);
    assert.equal(sessionService.listAttendance(startup.id)[0].left_at !== null, true);
    assert.equal(sessionService.getStats('g1', 30).startups, 1);

    const offlineJson = JSON.stringify(buildLiveSessionsPanelPayload({ online: false, playerCount: 0, queueCount: 0, staffCount: 0 }).components[0].toJSON());
    assert.ok(offlineJson.includes('Status: Offline / Unreachable'));
  } finally {
    resetDbForTesting();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Dynamic Command Registry V2: audits all loaded commands with zero duplicates or Discord schema warnings', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wvrp-v2-reg-'));
  try {
    resetDbForTesting();
    initializeDatabase(path.join(tmpDir, 'reg.db'));

    const client = createWvrpClient();
    const loadReport = await loadCommands(client);
    assert.equal(loadReport.failed.length, 0, `Command load failures: ${JSON.stringify(loadReport.failed)}`);
    assert.equal(loadReport.duplicates.length, 0, `Duplicate commands: ${JSON.stringify(loadReport.duplicates)}`);

    const audit = commandRegistryService.auditRegistry(client);
    assert.equal(audit.ok, true, `Registry audit warnings: ${JSON.stringify(audit.schemaWarnings)}`);
    assert.ok(audit.totalCommands >= 90, `Expected >=90 commands including V2 suite, found ${audit.totalCommands}`);
    assert.equal(audit.duplicateAliases.length, 0, `Duplicate aliases: ${JSON.stringify(audit.duplicateAliases)}`);

    const detail = commandRegistryService.getCommandDetail(client, 'systemhealth');
    assert.ok(detail);
    assert.equal(detail.minLevel, PERMISSION_LEVELS.MANAGEMENT);

    const md = commandRegistryService.formatAuditMarkdown(audit);
    assert.ok(md.includes('WVRP Dynamic Command Registry Audit'));
    assert.ok(md.includes('/commanddirectory'));
  } finally {
    resetDbForTesting();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
