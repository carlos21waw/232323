import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { initializeDatabase, resetDbForTesting } from '../../bot/database/index.js';
import { ticketRepo } from '../../bot/database/repositories/ticketRepo.js';
import { applicationRepo } from '../../bot/database/repositories/applicationRepo.js';
import { staffRepo } from '../../bot/database/repositories/staffRepo.js';
import { economyRepo } from '../../bot/database/repositories/economyRepo.js';
import { watchdogRepo } from '../../bot/database/repositories/watchdogRepo.js';
import { communityRepo } from '../../bot/database/repositories/communityRepo.js';
import { transcriptService } from '../../bot/services/tickets/transcriptService.js';
import { APPLICATION_DECISIONS, WATCHDOG_STATUSES } from '../../shared/constants/index.js';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wvrp-db-test-'));
const dbFile = path.join(tmpDir, 'test.db');

test('SQLite database initializes, runs migrations, and persists across restarts', () => {
  resetDbForTesting();
  const init1 = initializeDatabase(dbFile);
  assert.equal(init1.appliedNow, 4);

  const ticket = ticketRepo.create({
    ticketCode: 'WVRP-TEST01',
    guildId: '11111111111111111',
    channelId: '22222222222222222',
    openerId: '33333333333333333',
    category: 'general',
    subject: 'Unit test ticket',
  });
  ticketRepo.recordMessage({
    ticketId: ticket.id,
    messageId: '44444444444444444',
    authorId: '33333333333333333',
    authorTag: 'tester#0001',
    content: 'Hello WVRP support!',
  });

  // Simulate bot restart
  resetDbForTesting();
  const init2 = initializeDatabase(dbFile);
  assert.equal(init2.appliedNow, 0);

  const reloaded = ticketRepo.getByCode('WVRP-TEST01');
  assert.ok(reloaded);
  assert.equal(reloaded.opener_id, '33333333333333333');

  const closed = ticketRepo.close(reloaded.id, '99999999999999999', 'Test resolved');
  const msgs = ticketRepo.getMessages(closed.id);
  const parts = ticketRepo.listParticipants(closed.id);
  const transcript = transcriptService.generateHtml({ ticket: closed, messages: msgs, participants: parts });
  assert.ok(fs.existsSync(transcript.filePath));
  ticketRepo.updateTranscriptUrl(closed.id, 'https://api.cookie-api.com/transcripts/WVRP-TEST01', 'cookieapi');
  const savedTranscript = ticketRepo.getTranscriptByCode('WVRP-TEST01');
  assert.equal(savedTranscript.transcript_url, 'https://api.cookie-api.com/transcripts/WVRP-TEST01');
  assert.equal(savedTranscript.provider, 'cookieapi');
  fs.unlinkSync(transcript.filePath);
});

test('Application decisions are transactional and reject conflicting duplicate reviews', () => {
  const app = applicationRepo.createSubmission({
    applicationCode: 'APP-TEST99',
    guildId: '11111111111111111',
    applicantDiscordId: '55555555555555555',
    applicantDiscordTag: 'applicant#0001',
    applicantRobloxId: '123456',
    applicantRobloxUsername: 'WVRPTester',
    source: 'oauth_portal',
    answers: [{ key: 'why_wvrp', prompt: 'Why WVRP?', answer: 'Committed to realistic Appalachia RP.' }],
    activity: { trackingSupported: true, durationMs: 45000, pageExits: 0, pageReturns: 0, typedChars: 40, pastedChars: 0, pasteEvents: 0 },
  });

  const first = applicationRepo.recordDecisionTransactional({
    applicationId: app.id,
    reviewerDiscordId: '77777777777777777',
    decision: APPLICATION_DECISIONS.ACCEPTED,
    reason: 'Strong experience.',
  });
  assert.equal(first.ok, true);

  const second = applicationRepo.recordDecisionTransactional({
    applicationId: app.id,
    reviewerDiscordId: '88888888888888888',
    decision: APPLICATION_DECISIONS.DENIED,
    reason: 'Conflicting decision',
  });
  assert.equal(second.ok, false);
  assert.equal(second.conflict, true);
});

test('Staff infractions, economy transfers, AI config/KB, and Watchdog reviews persist cleanly', async () => {
  const { knowledgeBaseService } = await import('../../bot/services/groq/knowledgeBase.js');
  const { auditRepo } = await import('../../bot/database/repositories/auditRepo.js');

  const inf = staffRepo.createInfraction({
    caseCode: 'INF-TEST01',
    guildId: '11111111111111111',
    targetUserId: '55555555555555555',
    issuerUserId: '77777777777777777',
    type: 'warning',
    reason: 'Test warning',
  });
  assert.equal(inf.case_code, 'INF-TEST01');

  economyRepo.adjustCash('11111111111111111', 'userA', 500, 'test', 'Seed');
  const transfer = economyRepo.transferCash('11111111111111111', 'userA', 'userB', 200);
  assert.equal(transfer.ok, true);
  assert.equal(transfer.sender.cash, 300);
  assert.equal(transfer.receiver.cash, 200);

  const inc = watchdogRepo.createIncident({
    incidentCode: 'WD-TEST01',
    guildId: '11111111111111111',
    playerUsername: 'TestPlayer',
    category: 'Potential RDM',
    summary: '3 rapid kills',
    evidence: [{ type: 'kill_log' }],
  });
  const updatedInc = watchdogRepo.updateStatus(inc.id, WATCHDOG_STATUSES.REVIEWED, '77777777777777777', 'Reviewed');
  assert.equal(updatedInc.status, 'reviewed');

  const vCode = communityRepo.createVerificationCode({
    discordId: '66666666666666666',
    robloxId: '987654',
    robloxUsername: 'WVRPVet',
    code: 'WVRP-ABCD',
  });
  assert.equal(vCode.code, 'WVRP-ABCD');

  const loa = staffRepo.createLoa({
    loaCode: 'LOA-TEST01',
    guildId: '11111111111111111',
    userId: '66666666666666666',
    fromDate: 'November 22, 2026',
    untilDate: 'November 25, 2026',
    days: 4,
    reason: 'Family holiday',
  });
  const approvedLoa = staffRepo.updateLoaStatus(loa.id, 'accepted', '77777777777777777');
  assert.equal(approvedLoa.status, 'accepted');

  const panel = communityRepo.upsertSessionStatusPanel({
    guildId: '11111111111111111',
    channelId: '22222222222222222',
    messageId: '33333333333333333',
  });
  assert.equal(panel.message_id, '33333333333333333');

  const shiftStart = staffRepo.startShift('11111111111111111', '66666666666666666', 'WVSP', true);
  assert.equal(shiftStart.ok, true);
  const paused = staffRepo.pauseShift(shiftStart.shift.id);
  assert.equal(paused.paused, 1);
  const resumed = staffRepo.resumeShift(shiftStart.shift.id);
  assert.equal(resumed.paused, 0);
  const ended = staffRepo.endShift('11111111111111111', '66666666666666666', 'Done');
  assert.equal(ended.ok, true);

  // Migration 003 AI Knowledge Base + Config + DM persistence
  const aiCfg = communityRepo.updateAiConfig('11111111111111111', {
    personality: 'strict',
    escalation_rules_json: JSON.stringify(['corrupt']),
    staff_min_level: 3,
    allow_staff_assistant: true,
  });
  assert.equal(aiCfg.personality, 'strict');
  assert.equal(aiCfg.staff_min_level, 3);

  const topics = knowledgeBaseService.listTopics('11111111111111111');
  assert.ok(topics.length >= 8);
  const customTopic = knowledgeBaseService.upsertTopic({
    guildId: '11111111111111111',
    topicKey: 'chase_policy',
    title: 'Pursuit Policy',
    category: 'rules',
    content: 'PIT maneuvers require supervisor approval.',
    updatedBy: '77777777777777777',
  });
  assert.equal(customTopic.ok, true);
  assert.ok(knowledgeBaseService.buildPromptContext('11111111111111111', 'pursuit').includes('PIT maneuvers'));
  assert.equal(knowledgeBaseService.deleteTopic('11111111111111111', 'chase_policy'), true);

  const dmRow = auditRepo.upsertDmNotification({
    dedupeKey: 'test:dm:1',
    guildId: '11111111111111111',
    recipientId: '55555555555555555',
    actorId: '77777777777777777',
    eventType: 'infraction_warning',
    referenceCode: 'INF-TEST01',
    status: 'sent',
  });
  assert.equal(dmRow.status, 'sent');
  assert.equal(auditRepo.listDmNotifications('11111111111111111').length, 1);

  // Migration 004 Enterprise V2 Persistence
  const { getDb } = await import('../../bot/database/connection.js');
  const { engagementRepo } = await import('../../bot/database/repositories/engagementRepo.js');
  const db = getDb();

  // Ticket events & V2 columns
  const t2 = ticketRepo.create({
    ticketCode: 'WVRP-V2TST',
    guildId: '11111111111111111',
    channelId: '22222222222222299',
    openerId: '33333333333333333',
    category: 'high_rank',
  });
  ticketRepo.assignManagement(t2.id, '88888888888888888');
  ticketRepo.setPendingStatus(t2.id, { pending: true, infoRequested: true });
  ticketRepo.logEvent({ ticketId: t2.id, eventType: 'assigned_management', actorId: '88888888888888888', summary: 'Assigned mgmt' });
  assert.ok(ticketRepo.listEvents(t2.id).length >= 2);
  assert.equal(ticketRepo.getById(t2.id).pending_info, 1);

  // Staff V2 notes, recognitions, attendance
  const note = staffRepo.addStaffNote({ guildId: '11111111111111111', targetUserId: '55555555555555555', authorId: '88888888888888888', note: 'Mgmt confidential note' });
  assert.ok(note.id);
  const recog = staffRepo.createRecognition({ recognitionCode: 'REC-001', guildId: '11111111111111111', targetUserId: '55555555555555555', issuerId: '88888888888888888', category: 'commendation', message: 'Great work', pointsAwarded: 15 });
  assert.equal(recog.points_awarded, 15);
  const att = staffRepo.recordAttendance({ guildId: '11111111111111111', userId: '55555555555555555', status: 'present', recordedBy: '88888888888888888' });
  assert.equal(att.status, 'present');

  // Application V2 interviews & notes
  const app2 = applicationRepo.createSubmission({
    applicationCode: 'APP-V2TST1',
    guildId: '11111111111111111',
    applicantDiscordId: '44444444444444441',
    applicantDiscordTag: 'v2app#0001',
    appType: 'staff',
    answers: [{ key: 'why_wvrp', prompt: 'Why?', answer: 'Committed.' }],
  });
  applicationRepo.addApplicationNote({ applicationId: app2.id, authorId: '77777777777777777', note: 'Strong interview candidate' });
  assert.equal(applicationRepo.listApplicationNotes(app2.id).length, 1);
  const iv = applicationRepo.scheduleInterview({ applicationId: app2.id, schedulerId: '77777777777777777', scheduledAt: Date.now() + 3600000, location: 'Interview VC' });
  assert.ok(iv.interview.id);

  // Community Engagement V2
  const commCfg = engagementRepo.updateConfig('11111111111111111', { goodbye_enabled: true });
  assert.equal(commCfg.goodbye_enabled, 1);
  const poll = engagementRepo.createPoll({ pollCode: 'POL-V201', guildId: '11111111111111111', channelId: '100', creatorId: '777', question: 'Best shift?', options: ['Day', 'Night'] });
  engagementRepo.votePoll(poll.id, 'u1', 0);
  assert.equal(engagementRepo.getPollResults(poll.id).total, 1);
  const sug = engagementRepo.createSuggestion({ suggestionCode: 'SUG-V201', guildId: '11111111111111111', channelId: '101', authorId: 'u1', title: 'More patrols', content: 'Add county events' });
  engagementRepo.voteSuggestion(sug.id, 'u2', 1);
  assert.equal(engagementRepo.getSuggestionCounts(sug.id).up, 1);
  assert.equal(engagementRepo.recordMilestoneIfNew('11111111111111111', 'members', 100), true);
  assert.equal(engagementRepo.recordMilestoneIfNew('11111111111111111', 'members', 100), false);
  const schedAnn = engagementRepo.scheduleAnnouncement({ guildId: '11111111111111111', channelId: '102', authorId: '777', title: 'Update', content: 'Details', scheduledFor: Date.now() - 1000 });
  assert.equal(engagementRepo.listDueAnnouncements().length, 1);
  engagementRepo.markAnnouncementSent(schedAnn.id);
  const rem = engagementRepo.createReminder({ guildId: '11111111111111111', channelId: '102', authorId: '777', message: 'Check in', intervalMinutes: 30 });
  assert.ok(rem.id);

  // ER:LC Session V2 attendance
  const sess = communityRepo.createSession({ guildId: '11111111111111111', hostId: '777', status: 'startup', peakPlayers: 20 });
  communityRepo.syncSessionStaffAttendance(sess.id, '11111111111111111', [{ username: 'OfficerBob', robloxId: '999', permission: 'Moderator' }], new Map([['999', '777']]));
  assert.equal(communityRepo.listSessionAttendance(sess.id).length, 1);

  // Health, Security & Command Telemetry tables exist and persist
  db.prepare('INSERT INTO security_incidents (incident_code, guild_id, category, severity, summary, created_at) VALUES (?, ?, ?, ?, ?, ?)').run('SEC-DB1', '11111111111111111', 'test', 'low', 'Test incident', Date.now());
  db.prepare('INSERT INTO system_health_events (component, status, message, created_at) VALUES (?, ?, ?, ?)').run('test', 'healthy', 'OK', Date.now());
  db.prepare('INSERT INTO job_heartbeats (job_name, interval_ms, last_status, updated_at) VALUES (?, ?, ?, ?)').run('test_job', 30000, 'ok', Date.now());
  db.prepare('INSERT INTO command_telemetry (guild_id, command_name, source, success, latency_ms, created_at) VALUES (?, ?, ?, 1, 10, ?)').run('11111111111111111', 'ping', 'slash', Date.now());
  assert.equal(db.prepare('SELECT COUNT(*) AS c FROM security_incidents').get().c, 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS c FROM system_health_events').get().c, 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS c FROM job_heartbeats').get().c, 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS c FROM command_telemetry').get().c, 1);

  resetDbForTesting();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
