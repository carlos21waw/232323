import test from 'node:test';
import assert from 'node:assert/strict';
import { ErlcApiClient, clearErlcCache } from '../../bot/services/erlc/apiClient.js';
import { GroqClient } from '../../bot/services/groq/groqClient.js';
import { SaplingService } from '../../bot/services/sapling/saplingService.js';
import { buildApplicationReviewPayload } from '../../bot/embeds/panels/applicationPanels.js';
import { buildWatchdogAlertPayload } from '../../bot/embeds/panels/watchdogPanels.js';
import { CookieApiService } from '../../bot/services/tickets/cookieApiService.js';
import { buildInfractionCardPayload, buildStaffFeedbackPayload, buildLoaAcceptedPayload, buildShiftPausedDmPayload } from '../../bot/embeds/panels/staffPanels.js';
import { buildTicketLauncherPayload, buildTicketClosedSummaryPayload } from '../../bot/embeds/panels/ticketPanels.js';
import { buildLiveSessionsPanelPayload } from '../../bot/embeds/panels/sessionPanels.js';
import { buildDashboardPayload, buildDiscordRegulationsPayload, buildVerificationPanelPayload, buildMarketplacePanelPayload, buildDepartmentsPanelPayload, buildServerTagPayload } from '../../bot/embeds/panels/communityPanels.js';
import { MessageFlags } from 'discord.js';

test('ER:LC API v2 client handles 403 fail-fast without repeated retries and reports real error', async () => {
  process.env.ERLC_API_KEY = 'test-key-never-logged';
  process.env.ERLC_ENABLED = 'true';
  clearErlcCache();

  let callCount = 0;
  const mockFetch = async () => {
    callCount += 1;
    return {
      ok: false,
      status: 403,
      headers: new Map(),
      text: async () => JSON.stringify({ message: 'Forbidden endpoint' }),
    };
  };

  const client = new ErlcApiClient(mockFetch);
  const res1 = await client.request('/server/players');
  assert.equal(res1.ok, false);
  assert.equal(res1.status, 403);
  assert.equal(callCount, 1);

  const res2 = await client.request('/server/players');
  assert.equal(res2.ok, false);
  assert.equal(res2.status, 403);
  assert.equal(callCount, 1);

  delete process.env.ERLC_API_KEY;
  clearErlcCache();
});

test('ER:LC, Groq, Sapling, and CookieAPI report unconfigured state honestly without fabricating results', async () => {
  delete process.env.ERLC_API_KEY;
  delete process.env.GROQ_API_KEY;
  delete process.env.SAPLING_API_KEY;
  delete process.env.COOKIE_API_KEY;

  const erlc = new ErlcApiClient();
  const erlcRes = await erlc.request('/server');
  assert.equal(erlcRes.ok, false);
  assert.match(erlcRes.error, /ERLC_API_KEY/i);

  const groq = new GroqClient();
  const groqRes = await groq.chatCompletion({ messages: [{ role: 'user', content: 'Hello' }] });
  assert.equal(groqRes.ok, false);
  assert.match(groqRes.error, /GROQ_API_KEY/i);

  const sapling = new SaplingService();
  const saplingRes = await sapling.analyzeText('This is a sample staff application answer of sufficient length.');
  assert.equal(saplingRes.ok, false);
  assert.equal(saplingRes.status, 'unconfigured');

  const cookieApi = new CookieApiService();
  assert.equal(cookieApi.isConfigured(), false);
  const cookieRes = await cookieApi.uploadTranscript({ ticket: { ticket_code: 'WVRP-123456', channel_id: '123456789012345678' }, botToken: 'bot-token' });
  assert.equal(cookieRes.ok, false);

  process.env.COOKIE_API_KEY = 'cookie-test-key';
  let capturedUrl = null;
  let capturedHeaders = null;
  let capturedBody = null;
  const mockCookie = new CookieApiService(async (url, opts) => {
    capturedUrl = url;
    capturedHeaders = opts.headers;
    capturedBody = JSON.parse(opts.body);
    return {
      ok: true,
      status: 200,
      json: async () => ({ success: true, url: 'https://transcript.cookie-api.com/view/WVRP-123456' }),
    };
  });
  const uploaded = await mockCookie.uploadTranscript({
    ticket: { ticket_code: 'WVRP-123456', channel_id: '123456789012345678' },
    channelId: '123456789012345678',
    botToken: 'test-bot-token',
  });
  assert.equal(uploaded.ok, true);
  assert.equal(uploaded.url, 'https://transcript.cookie-api.com/view/WVRP-123456');
  assert.match(capturedUrl, /\/api\/transcript\?channel_id=123456789012345678$/);
  assert.equal(capturedHeaders.Authorization, 'cookie-test-key');
  assert.equal(capturedBody.bot_token, 'test-bot-token');
  delete process.env.COOKIE_API_KEY;
});

test('Application review and Watchdog Components V2 payloads include all required interactive buttons and 5 Q&As', () => {
  const appPayload = buildApplicationReviewPayload({
    id: 1,
    application_code: 'APP-ABC123',
    applicant_discord_id: '123456789012345678',
    applicant_discord_tag: 'applicant#0001',
    applicant_roblox_id: '999',
    applicant_roblox_username: 'WVRP_User',
    source: 'oauth_portal',
    status: 'pending',
    sapling_status: 'completed',
    sapling_score: 0.12,
    submitted_at: Date.now(),
    answers: [
      { question_prompt: 'Why WVRP?', answer_text: 'Answer 1' },
      { question_prompt: 'Experience?', answer_text: 'Answer 2' },
      { question_prompt: 'RDM?', answer_text: 'Answer 3' },
      { question_prompt: 'Availability?', answer_text: 'Answer 4' },
      { question_prompt: 'Integrity?', answer_text: 'Answer 5' },
    ],
  });
  assert.ok((appPayload.flags & MessageFlags.IsComponentsV2) === MessageFlags.IsComponentsV2);
  const appJson = JSON.stringify(appPayload.components[0].toJSON());
  assert.ok(appJson.includes('12%'));
  assert.ok(appJson.includes('Answer 5'));
  for (const label of ['Accept', 'Accept with Reason', 'Deny', 'Deny with Reason', 'History', 'Open Ticket with User', 'View Submission']) {
    assert.ok(appJson.includes(label), `Missing application review button: ${label}`);
  }

  const wdPayload = buildWatchdogAlertPayload({
    id: 1,
    incident_code: 'WD-ABC123',
    player_username: 'SuspiciousUser',
    player_id: '42',
    category: 'Potential RDM',
    severity: 'high',
    confidence: 0.85,
    status: 'open',
    summary: '4 kills in 30 seconds',
    ai_analysis: 'Flagged from verified kill logs.',
    event_timestamp: Date.now(),
  });
  const wdJson = JSON.stringify(wdPayload.components[0].toJSON());
  for (const label of ['View Incident', 'View Player', 'Mark Reviewed', 'Dismiss', 'Escalate to Staff']) {
    assert.ok(wdJson.includes(label), `Missing Watchdog button: ${label}`);
  }
});

test('Screenshot-recreated Components V2 panels and ticket/DM cards render required content cleanly', async () => {
  const {
    buildInfractionRevokedDmPayload,
    buildPromotionRevokedDmPayload,
    buildLoaDeniedPayload,
  } = await import('../../bot/embeds/panels/staffPanels.js');
  const {
    buildTicketGreetingPayload,
    buildTicketClaimedPayload,
    buildTicketUnclaimedPayload,
    buildTicketEscalatedPayload,
    buildTicketMemberChangePayload,
    buildTicketAiStatePayload,
    buildTicketRenamedPayload,
    buildTicketPriorityPayload,
  } = await import('../../bot/embeds/panels/ticketPanels.js');
  const { buildApplicantDmPayload } = await import('../../bot/embeds/panels/applicationPanels.js');

  const infJson = JSON.stringify(
    buildInfractionCardPayload(
      { case_code: 'I52', target_user_id: '111', issuer_user_id: '222', type: 'strike', reason: 'Test' },
      [],
      { guildId: '333', infractionChannelId: '444' }
    ).components[0].toJSON()
  );
  assert.ok(infJson.includes('Infraction Channel'));
  assert.ok(infJson.includes('https://discord.com/channels/333/444'));

  const regsJson = JSON.stringify(buildDiscordRegulationsPayload().components[0].toJSON());
  for (const ruleTitle of ['Respect', 'Language', 'Spamming', 'NSFW', 'Offensive Profiles', 'Discord Server Raiding', 'Direct & Indirect Threats', 'Staff Disrespect and Orders', 'Systems Abuse and Reactions', 'https://discord.com/terms']) {
    assert.ok(regsJson.includes(ruleTitle), `Missing Discord rule: ${ruleTitle}`);
  }

  const dashJson = JSON.stringify(buildDashboardPayload().components[0].toJSON());
  assert.ok(dashJson.includes('View Regulations'));
  assert.ok(dashJson.includes('Discord Regulations'));
  assert.ok(dashJson.includes('Game Regulations'));

  const ticketLauncherJson = JSON.stringify(buildTicketLauncherPayload().components[0].toJSON());
  assert.ok(ticketLauncherJson.includes('Frequently Asked Questions'));
  assert.ok(ticketLauncherJson.includes('Get Support'));

  const closedTicketJson = JSON.stringify(
    buildTicketClosedSummaryPayload({
      ticket: { ticket_code: 'WVRP-2619', category: 'high_rank', created_at: Date.now() - 60000 },
      closedById: '111',
      handledById: '111',
      openedAt: Date.now() - 60000,
      closedAt: Date.now(),
      durationMs: 60000,
      messagesCount: 12,
      transcriptUrl: 'https://transcript.cookie-api.com/view/WVRP-2619',
    }).components[0].toJSON()
  );
  assert.ok(closedTicketJson.includes('Online Transcript'));

  const liveSessionJson = JSON.stringify(
    buildLiveSessionsPanelPayload({ playerCount: 58, queueCount: 6, staffCount: 6, online: true }).components[0].toJSON()
  );
  assert.ok(liveSessionJson.includes('58 Players'));
  assert.ok(liveSessionJson.includes('6 In Queue'));
  assert.ok(liveSessionJson.includes('6 Staff'));
  assert.ok(liveSessionJson.includes('Session Notification'));

  assert.ok(JSON.stringify(buildVerificationPanelPayload().components[0].toJSON()).includes('Sign in with Roblox'));
  assert.ok(JSON.stringify(buildMarketplacePanelPayload().components[0].toJSON()).includes('Terms Of Service'));
  assert.ok(JSON.stringify(buildDepartmentsPanelPayload().components[0].toJSON()).includes('West Virginia State Police'));
  assert.ok(JSON.stringify(buildStaffFeedbackPayload({ targetStaffId: '1', authorId: '2', rating: 5, comments: 'Great' }).components[0].toJSON()).includes('5/5'));
  assert.ok(JSON.stringify(buildLoaAcceptedPayload({ loa_code: 'LOA-1', from_date: 'Nov 22', until_date: 'Nov 25', days: 4, reason: 'Rest', reviewer_id: '2' }).components[0].toJSON()).includes('Leave of Absence Accepted'));
  assert.ok(JSON.stringify(buildLoaDeniedPayload({ loa_code: 'LOA-2', from_date: 'Nov 22', until_date: 'Nov 25', days: 4, reason: 'Staffing', reviewer_id: '2' }, '2').components[0].toJSON()).includes('Leave of Absence Denied'));
  assert.ok(JSON.stringify(buildInfractionRevokedDmPayload({ case_code: 'INF-1', target_user_id: '1', type: 'warning' }, 'Error', '2').components[0].toJSON()).includes('Infraction Revoked'));
  assert.ok(JSON.stringify(buildPromotionRevokedDmPayload({ promo_code: 'PRO-1', target_user_id: '1', new_rank: 'Mod' }, 'Mistake', '2').components[0].toJSON()).includes('Promotion Record Revoked'));
  assert.ok(JSON.stringify(buildShiftPausedDmPayload().components[0].toJSON()).includes('Your Shift Was Paused'));
  assert.ok(JSON.stringify(buildServerTagPayload({ id: '1' }).components[0].toJSON()).includes('Thank You for Repping Us!'));

  // Applicant DM never leaks internal Sapling diagnostics
  const appAcceptDm = JSON.stringify(buildApplicantDmPayload({ application: { application_code: 'APP-1', sapling_score: 0.99 }, status: 'accepted', reason: 'Welcome aboard' }).components[0].toJSON());
  assert.ok(appAcceptDm.includes('Welcome aboard'));
  assert.equal(appAcceptDm.includes('sapling'), false);

  // Distinct ticket action panels
  const sampleTicket = { id: 1, ticket_code: 'WVRP-9999', category: 'general', opener_id: '100' };
  assert.ok(JSON.stringify(buildTicketGreetingPayload(sampleTicket, { tag: 'user#1' }).components[0].toJSON()).includes('Support Greeting'));
  assert.ok(JSON.stringify(buildTicketClaimedPayload(sampleTicket, '200').components[0].toJSON()).includes('Ticket Claimed'));
  assert.ok(JSON.stringify(buildTicketUnclaimedPayload(sampleTicket, '200').components[0].toJSON()).includes('Ticket Unclaimed'));
  assert.ok(JSON.stringify(buildTicketEscalatedPayload(sampleTicket, '200', 'Urgent').components[0].toJSON()).includes('Ticket Escalated'));
  assert.ok(JSON.stringify(buildTicketMemberChangePayload({ ticket: sampleTicket, targetId: '300', actorId: '200', added: true }).components[0].toJSON()).includes('Member Added to Ticket'));
  assert.ok(JSON.stringify(buildTicketMemberChangePayload({ ticket: sampleTicket, targetId: '300', actorId: '200', added: false }).components[0].toJSON()).includes('Member Removed from Ticket'));
  assert.ok(JSON.stringify(buildTicketAiStatePayload(sampleTicket, '200', true).components[0].toJSON()).includes('Paused'));
  assert.ok(JSON.stringify(buildTicketRenamedPayload(sampleTicket, '200', 'new-slug').components[0].toJSON()).includes('#new-slug'));
  assert.ok(JSON.stringify(buildTicketPriorityPayload(sampleTicket, '200', 'urgent').components[0].toJSON()).includes('URGENT'));
});

test('DM Notification Service handles delivery, deduplication, and failed DMs safely without crashing', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const os = await import('node:os');
  const { initializeDatabase, resetDbForTesting } = await import('../../bot/database/index.js');
  const { dmService } = await import('../../bot/services/notifications/dmService.js');
  const { auditRepo } = await import('../../bot/database/repositories/auditRepo.js');
  const { ticketAiService } = await import('../../bot/services/groq/ticketAI.js');
  const { ticketRepo } = await import('../../bot/database/repositories/ticketRepo.js');
  const { communityRepo } = await import('../../bot/database/repositories/communityRepo.js');
  const { statusPayload } = await import('../../bot/embeds/builders/v2Builder.js');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wvrp-dm-test-'));
  resetDbForTesting();
  initializeDatabase(path.join(tmpDir, 'dm.db'));

  let sendCalls = 0;
  let staffAlertCalls = 0;
  const mockClient = {
    users: {
      fetch: async (uid) => {
        if (uid === 'user-closed-dms') {
          return {
            send: async () => {
              throw new Error('Cannot send messages to this user (50007)');
            },
          };
        }
        return {
          send: async () => {
            sendCalls += 1;
            return { id: 'dm-msg-1' };
          },
        };
      },
    },
    channels: {
      fetch: async () => ({
        isTextBased: () => true,
        send: async () => {
          staffAlertCalls += 1;
        },
      }),
    },
  };

  // 1. Successful DM + Deduplication
  const first = await dmService.sendTrackedDm({
    client: mockClient,
    guildId: 'guild-1',
    userId: 'user-open-dms',
    actorId: 'staff-1',
    eventType: 'staff_promotion',
    referenceCode: 'PRO-100',
    dedupeKey: 'promotion_issued:PRO-100',
    payload: statusPayload({ type: 'success', title: 'Promoted', message: 'Congrats' }),
  });
  assert.equal(first.delivered, true);
  assert.equal(first.deduplicated, false);
  assert.equal(sendCalls, 1);

  const dup = await dmService.sendTrackedDm({
    client: mockClient,
    guildId: 'guild-1',
    userId: 'user-open-dms',
    actorId: 'staff-1',
    eventType: 'staff_promotion',
    referenceCode: 'PRO-100',
    dedupeKey: 'promotion_issued:PRO-100',
    payload: statusPayload({ type: 'success', title: 'Promoted', message: 'Congrats' }),
  });
  assert.equal(dup.delivered, true);
  assert.equal(dup.deduplicated, true);
  assert.equal(sendCalls, 1);

  // 2. Closed DMs fail gracefully and log for authorized staff
  const failed = await dmService.sendTrackedDm({
    client: mockClient,
    guildId: 'guild-1',
    userId: 'user-closed-dms',
    actorId: 'staff-1',
    eventType: 'infraction_strike',
    referenceCode: 'INF-200',
    dedupeKey: 'infraction_issued:INF-200',
    payload: statusPayload({ type: 'error', title: 'Infraction', message: 'Strike' }),
    failLogChannelId: 'staff-log-ch',
  });
  assert.equal(failed.ok, false);
  assert.equal(failed.delivered, false);
  assert.match(failed.error, /50007/);
  assert.equal(staffAlertCalls, 1);
  assert.equal(auditRepo.listDmNotifications('guild-1', { status: 'failed' }).length, 1);

  // 3. Ticket AI auto-escalation on sensitive topics & RBAC enforcement
  communityRepo.updateAiConfig('guild-1', { enabled: true });
  const t = ticketRepo.create({
    ticketCode: 'WVRP-ESC1',
    guildId: 'guild-1',
    channelId: 'ch-esc-1',
    openerId: 'member-1',
    category: 'general',
  });
  const escRes = await ticketAiService.handleTicketMessage({
    guildId: 'guild-1',
    ticket: t,
    message: {
      channelId: 'ch-esc-1',
      author: { id: 'member-1', tag: 'member#0001' },
      content: 'I want to file a staff complaint and appeal my ban',
    },
  });
  assert.equal(escRes.responded, true);
  assert.equal(escRes.escalated, true);
  const refreshedTicket = ticketRepo.getById(t.id);
  assert.equal(refreshedTicket.escalated, 1);
  assert.equal(refreshedTicket.ai_paused, 1);

  const staffDenied = await ticketAiService.assistStaff({
    guildId: 'guild-1',
    member: { permissions: { has: () => false }, roles: { cache: new Map() } },
    userId: 'member-1',
    channelId: 'ch-1',
    mode: 'ask',
    input: 'Test question',
  });
  assert.equal(staffDenied.ok, false);
  assert.match(staffDenied.error, /permission level/i);

  resetDbForTesting();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
