import fs from 'node:fs';
import path from 'node:path';
import { AttachmentBuilder } from 'discord.js';
import { ticketRepo } from '../../database/repositories/ticketRepo.js';
import { escapeHtml } from '../../utils/formatters.js';

const TRANSCRIPT_DIR = path.resolve(process.cwd(), 'data/transcripts');

export const transcriptService = {
  generateHtml({ ticket, messages, participants }) {
    if (!fs.existsSync(TRANSCRIPT_DIR)) {
      fs.mkdirSync(TRANSCRIPT_DIR, { recursive: true });
    }

    const participantRows = participants.map((p) => (
      `<span class="badge">${escapeHtml(p.user_id)} (${escapeHtml(p.role)})</span>`
    )).join(' ');

    const messageRows = messages.map((m) => {
      const time = new Date(m.created_at).toISOString().replace('T', ' ').slice(0, 19);
      let attachmentsHtml = '';
      try {
        const atts = JSON.parse(m.attachments_json || '[]');
        if (atts.length > 0) {
          attachmentsHtml = `<div class="attachments">${atts.map((a) => (
            `<a href="${escapeHtml(a.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(a.name || a.url)}</a>`
          )).join(' • ')}</div>`;
        }
      } catch {
        // ignore invalid attachment JSON
      }
      return `
        <div class="msg ${m.is_bot ? 'bot' : ''}">
          <div class="meta">
            <strong>${escapeHtml(m.author_tag)}</strong>
            <span class="uid">(${escapeHtml(m.author_id)})</span>
            <span class="time">${escapeHtml(time)} UTC</span>
          </div>
          <div class="body">${escapeHtml(m.content || '[No text content]')}</div>
          ${attachmentsHtml}
        </div>
      `;
    }).join('\n');

    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>WVRP Ticket Transcript — ${escapeHtml(ticket.ticket_code)}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #e2e8f0; margin: 0; padding: 24px; }
    .card { max-width: 960px; margin: 0 auto; background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 24px; }
    h1 { margin: 0 0 8px; color: #f8fafc; font-size: 22px; }
    .sub { color: #94a3b8; font-size: 13px; margin-bottom: 16px; }
    .badge { display: inline-block; background: #334155; color: #f1f5f9; padding: 3px 8px; border-radius: 6px; font-size: 12px; margin: 2px; }
    .msg { border-top: 1px solid #334155; padding: 12px 0; }
    .msg.bot { background: rgba(30, 58, 138, 0.18); padding: 12px; border-radius: 8px; margin: 6px 0; }
    .meta { font-size: 13px; margin-bottom: 4px; }
    .uid, .time { color: #94a3b8; margin-left: 6px; font-size: 12px; }
    .body { white-space: pre-wrap; line-height: 1.5; color: #f1f5f9; }
    .attachments { margin-top: 6px; font-size: 12px; }
    .attachments a { color: #60a5fa; }
  </style>
</head>
<body>
  <div class="card">
    <h1>West Virginia Roleplay (WVRP) — Ticket Transcript</h1>
    <div class="sub">
      Ticket Code: <strong>${escapeHtml(ticket.ticket_code)}</strong> |
      Category: <strong>${escapeHtml(ticket.category)}</strong> |
      Opener ID: <strong>${escapeHtml(ticket.opener_id)}</strong> |
      Priority: <strong>${escapeHtml(ticket.priority)}</strong> |
      Closed By: <strong>${escapeHtml(ticket.closed_by || 'System')}</strong>
    </div>
    <div style="margin-bottom: 16px;"><strong>Participants:</strong> ${participantRows || 'None'}</div>
    <div>${messageRows || '<p>No messages recorded.</p>'}</div>
  </div>
</body>
</html>`;

    const filePath = path.join(TRANSCRIPT_DIR, `${ticket.ticket_code}.html`);
    fs.writeFileSync(filePath, html, 'utf8');

    ticketRepo.saveTranscript({
      ticketId: ticket.id,
      ticketCode: ticket.ticket_code,
      openerId: ticket.opener_id,
      filePath,
      messageCount: messages.length,
      participants,
    });

    const attachment = new AttachmentBuilder(Buffer.from(html, 'utf8'), {
      name: `${ticket.ticket_code}-transcript.html`,
    });

    return { filePath, attachment, html };
  },
};
