import { applicationRepo } from '../../database/repositories/applicationRepo.js';
import { applicationService } from '../../services/applications/applicationService.js';
import { verificationService } from '../../services/roblox/verificationService.js';
import { buildApplicationReviewPayload } from '../../embeds/panels/applicationPanels.js';
import { buildVerificationCodePromptPayload } from '../../embeds/panels/communityPanels.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { isReviewer } from '../../utils/permissions.js';

export async function routeModalInteraction(client, interaction) {
  const parts = interaction.customId.split(':');
  const [namespace, action, arg1, arg2] = parts;

  if (namespace === 'app' && action === 'submit_modal') {
    await interaction.deferReply({ flags: 64 });
    const appType = ['staff', 'media', 'cet'].includes(arg1) ? arg1 : 'staff';
    const sourceTag = appType === 'staff' ? 'discord_modal' : `discord_modal_${appType}`;
    const questions = applicationRepo.getQuestions(interaction.guildId).slice(0, 5);
    const answers = questions.map((q) => ({
      key: q.question_key,
      prompt: q.prompt,
      answer: interaction.fields.getTextInputValue(`q_${q.id}`),
    }));

    const res = await applicationService.submitApplication({
      client,
      guildId: interaction.guildId,
      discordUser: interaction.user,
      answers,
      source: sourceTag,
      activity: {
        trackingSupported: false,
        notes: 'Submitted via Discord Modal (browser page exits and keystroke/paste telemetry are only available through the WVRP OAuth Portal).',
      },
    });

    if (!res.ok) {
      return interaction.editReply(statusPayload({ type: 'error', title: 'Submission Failed', message: res.error }));
    }

    return interaction.editReply(statusPayload({
      type: 'success',
      title: 'Application Submitted',
      message: `Your application (\`${res.application.application_code}\`) has been submitted for review! Check your DMs for confirmation.`,
    }));
  }

  if (namespace === 'app' && action === 'decision_modal') {
    if (!isReviewer(interaction.member)) {
      return interaction.reply(statusPayload({ type: 'error', title: 'Access Denied', message: 'Reviewer permissions required.', ephemeral: true }));
    }
    const decision = arg1;
    const appId = Number.parseInt(arg2, 10);
    const reason = interaction.fields.getTextInputValue('decision_reason').trim();

    await interaction.deferReply({ flags: 64 });
    const res = await applicationService.decideApplication({
      client,
      guild: interaction.guild,
      applicationId: appId,
      reviewerUser: interaction.user,
      decision,
      reason,
    });

    if (!res.ok) {
      return interaction.editReply(statusPayload({ type: 'error', title: 'Decision Failed', message: res.error }));
    }

    if (res.application.review_channel_id && res.application.review_message_id) {
      const ch = await client.channels.fetch(res.application.review_channel_id).catch(() => null);
      const msg = ch ? await ch.messages.fetch(res.application.review_message_id).catch(() => null) : null;
      if (msg) {
        await msg.edit(buildApplicationReviewPayload(res.application)).catch(() => null);
      }
    }

    const dmNote = res.dmDelivered ? 'Applicant notified via DM.' : `DM could not be delivered (${res.dmError}).`;
    return interaction.editReply(statusPayload({
      type: 'success',
      title: `Application ${decision.toUpperCase()}`,
      message: `Recorded decision for \`${res.application.application_code}\`. ${dmNote}`,
    }));
  }

  if (namespace === 'app' && action === 'info_modal') {
    if (!isReviewer(interaction.member)) {
      return interaction.reply(statusPayload({ type: 'error', title: 'Access Denied', message: 'Reviewer permissions required.', ephemeral: true }));
    }
    const appId = Number.parseInt(arg1, 10);
    const promptText = interaction.fields.getTextInputValue('clarification_prompt').trim();
    await interaction.deferReply({ flags: 64 });
    const res = await applicationService.requestClarification({
      client,
      guild: interaction.guild,
      applicationId: appId,
      reviewerUser: interaction.user,
      message: promptText,
    });
    if (!res.ok) {
      return interaction.editReply(statusPayload({ type: 'error', title: 'Request Failed', message: res.error }));
    }
    return interaction.editReply(statusPayload({
      type: 'success',
      title: 'Clarification Requested',
      message: `Marked \`${res.application.application_code}\` as \`INFO_REQUESTED\`. ${res.dmDelivered ? 'Applicant notified via DM.' : `DM failed (${res.dmError}).`}`,
    }));
  }

  if (namespace === 'verify' && action === 'submit_username') {
    await interaction.deferReply({ flags: 64 });
    const username = interaction.fields.getTextInputValue('roblox_username').trim();
    const res = await verificationService.initiateVerification({
      discordUser: interaction.user,
      robloxUsername: username,
    });
    if (!res.ok) {
      return interaction.editReply(statusPayload({ type: 'error', title: 'Lookup Failed', message: res.error }));
    }
    return interaction.editReply(buildVerificationCodePromptPayload({
      code: res.code,
      robloxUser: res.robloxUser,
    }));
  }
}
