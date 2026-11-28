import { communityRepo } from '../database/repositories/communityRepo.js';
import { engagementRepo } from '../database/repositories/engagementRepo.js';
import { giveawayService } from '../services/giveaways/giveawayService.js';
import { engagementService } from '../services/community/engagementService.js';
import { backupService } from '../services/database/backupService.js';
import { systemHealthService } from '../services/monitoring/systemHealthService.js';
import { buildGiveawayPayload, buildPollPayload } from '../embeds/panels/communityPanels.js';
import { statusPayload } from '../embeds/builders/v2Builder.js';
import { getConfig } from '../config/index.js';
import { logger } from '../utils/logger.js';

let handle = null;
let lastBackupAt = 0;

export async function runScheduledTasks(client) {
  systemHealthService.recordJobStart('scheduled_tasks', 15000);
  try {
    const now = Date.now();

    // 1. Due Giveaways
    const dueGiveaways = communityRepo.listDueGiveaways(now);
    for (const gw of dueGiveaways) {
      const res = giveawayService.endGiveaway(gw);
      const updated = communityRepo.getGiveawayById(gw.id);
      const ch = await client.channels.fetch(gw.channel_id).catch(() => null);
      if (!ch?.isTextBased()) continue;

      if (gw.message_id) {
        const msg = await ch.messages.fetch(gw.message_id).catch(() => null);
        if (msg) await msg.edit(buildGiveawayPayload(updated, res.entryCount)).catch(() => null);
      }
      const winnerMentions = res.winners.length ? res.winners.map((id) => `<@${id}>`).join(', ') : 'No valid entries';
      await ch.send(statusPayload({
        type: 'success',
        title: `Giveaway Ended — ${gw.prize}`,
        message: `**Code:** \`${gw.giveaway_code}\`\n**Winners:** ${winnerMentions}`,
      })).catch(() => null);
    }

    // 2. Due Polls
    const duePolls = engagementRepo.listDuePolls(now);
    for (const poll of duePolls) {
      const closed = engagementRepo.closePoll(poll.id);
      const results = engagementRepo.getPollResults(poll.id);
      const ch = await client.channels.fetch(poll.channel_id).catch(() => null);
      if (ch?.isTextBased() && poll.message_id) {
        const msg = await ch.messages.fetch(poll.message_id).catch(() => null);
        if (msg) await msg.edit(buildPollPayload(closed, results)).catch(() => null);
      }
    }

    // 3. Due Scheduled Announcements
    const dueAnn = engagementRepo.listDueAnnouncements(now);
    for (const ann of dueAnn) {
      await engagementService.publishAnnouncement({
        client,
        guildId: ann.guild_id,
        channelId: ann.channel_id,
        authorId: ann.author_id,
        title: ann.title,
        content: ann.content,
        pingRoleId: ann.ping_role_id,
      }).catch(() => null);
      engagementRepo.markAnnouncementSent(ann.id);
    }

    // 4. Recurring Community Reminders
    const dueRem = engagementRepo.listDueReminders(now);
    for (const rem of dueRem) {
      const ch = await client.channels.fetch(rem.channel_id).catch(() => null);
      if (ch?.isTextBased()) {
        await ch.send(statusPayload({
          type: 'info',
          title: 'WVRP Community Reminder',
          message: rem.message,
        })).catch(() => null);
      }
      engagementRepo.advanceReminderNextRun(rem.id, rem.interval_minutes);
    }

    // 5. Periodic Verified SQLite Backup (WAL-safe)
    const backupIntervalMs = (getConfig().database.backupIntervalMinutes || 360) * 60 * 1000;
    if (now - lastBackupAt >= backupIntervalMs) {
      lastBackupAt = now;
      await backupService.createBackup({ label: 'scheduled' }).catch((err) => {
        logger.warn('ScheduledTasks', `Scheduled backup warning: ${err.message}`);
      });
    }

    await systemHealthService.recordJobFinish(client, 'scheduled_tasks', true);
  } catch (err) {
    logger.warn('ScheduledTasks', `Scheduled task tick error: ${err.message}`);
    await systemHealthService.recordJobFinish(client, 'scheduled_tasks', false, err.message);
  }
}

export function startScheduledTasks(client) {
  stopScheduledTasks();
  handle = setInterval(() => {
    runScheduledTasks(client).catch(() => null);
  }, 15000);
  logger.info('ScheduledTasks', 'Started scheduled tasks loop (15s interval).');
}

export function stopScheduledTasks() {
  if (handle) {
    clearInterval(handle);
    handle = null;
  }
}
