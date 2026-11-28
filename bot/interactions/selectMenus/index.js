import { ticketService } from '../../services/tickets/ticketService.js';
import { ticketRepo } from '../../database/repositories/ticketRepo.js';
import { ticketAiService } from '../../services/groq/ticketAI.js';
import { buildTicketChannelPayload, buildTicketGreetingPayload, buildTicketOpenedPayload } from '../../embeds/panels/ticketPanels.js';
import { buildCommandDirectoryPayload } from '../../embeds/panels/commandDirectoryPanel.js';
import { buildDiscordRegulationsPayload, buildGameRegulationsPayload } from '../../embeds/panels/communityPanels.js';
import { economyRepo } from '../../database/repositories/economyRepo.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { getConfig } from '../../config/index.js';

const TICKET_FAQS = {
  response_time: {
    title: 'FAQ — Ticket Response Times',
    message: 'Most General Support tickets are claimed within a few minutes during active hours. Internal Affairs, Management, and High Rank inquiries may take slightly longer due to senior review.',
  },
  appeals: {
    title: 'FAQ — Ban & Infraction Appeals',
    message: 'To appeal a server ban or staff infraction, use the **Ban Appeals** link on the Dashboard or open a **High Rank / LT Support** ticket with your Roblox username and case ID.',
  },
  applications: {
    title: 'FAQ — Staff & Department Applications',
    message: 'Visit the **Applications** hub channel to apply for **Staff**, **Media**, or **CET**. Make sure to review all SPaG and anti-AI rules before submitting.',
  },
  purchases: {
    title: 'FAQ — Purchase Redemption',
    message: 'Open a **Purchase Redemption** ticket via **Get Support** and include your transaction receipt or Roblox username so Management can verify and apply your perks.',
  },
  staff_report: {
    title: 'FAQ — Reporting a Staff Member',
    message: 'Select **Internal Affairs / Reports** (or **Management Tickets** if reporting an IA+ member). Provide clear screenshots or clips so our team can investigate confidentially.',
  },
};

export async function routeSelectMenuInteraction(client, interaction) {
  const [namespace, action] = interaction.customId.split(':');
  const selected = interaction.values?.[0];

  if (namespace === 'ticket' && action === 'open_select') {
    const categoryKey = selected || 'general';
    await interaction.deferReply({ flags: 64 });

    const res = await ticketService.createTicket({
      guild: interaction.guild,
      opener: interaction.user,
      categoryKey,
    });

    if (!res.ok) {
      return interaction.editReply(statusPayload({ type: 'error', title: 'Cannot Open Ticket', message: res.error }));
    }

    await res.channel.send(buildTicketChannelPayload(res.ticket, interaction.user));
    await ticketService.mirrorEventToTicketLogs(client, buildTicketOpenedPayload(res.ticket, interaction.user));
    const greeting = await ticketAiService.generateInitialGreeting({
      guildId: interaction.guildId,
      ticket: res.ticket,
      openerTag: interaction.user.tag || interaction.user.username,
    });
    const greetMsg = await res.channel.send(buildTicketGreetingPayload(res.ticket, interaction.user, greeting.text)).catch(() => null);
    if (greetMsg) {
      ticketRepo.recordMessage({
        ticketId: res.ticket.id,
        messageId: greetMsg.id,
        authorId: client.user.id,
        authorTag: client.user.tag,
        isBot: true,
        content: greeting.text,
      });
    }

    return interaction.editReply(statusPayload({
      type: 'success',
      title: 'Ticket Created',
      message: `Your **${res.category.label}** ticket has been created: <#${res.channel.id}> (\`${res.ticket.ticket_code}\`).`,
    }));
  }

  if (namespace === 'ticket' && action === 'faq_select') {
    const faq = TICKET_FAQS[selected];
    if (!faq) {
      return interaction.reply(statusPayload({ type: 'info', title: 'Support FAQ', message: 'Click **Get Support** to open a ticket with our team.', ephemeral: true }));
    }
    return interaction.reply(statusPayload({ type: 'info', title: faq.title, message: faq.message, ephemeral: true }));
  }

  if (namespace === 'dash' && action === 'regulations') {
    if (selected === 'game') {
      return interaction.reply(buildGameRegulationsPayload({ ephemeral: true }));
    }
    return interaction.reply(buildDiscordRegulationsPayload({ ephemeral: true }));
  }

  if (namespace === 'mkt' && action === 'explore') {
    if (selected === 'shop_items') {
      const items = economyRepo.getShopItems(interaction.guildId);
      const lines = items.map((it) => `• **${it.name}** (\`${it.item_key}\`) — \`$${it.price.toLocaleString()}\` — ${it.description}`).join('\n');
      return interaction.reply(statusPayload({
        type: 'info',
        title: 'WVRP In-Server Collector Shop',
        message: `${lines}\n\nUse \`/buy <item_key>\` to purchase with your WVRP cash balance.`,
        ephemeral: true,
      }));
    }
    const categoryDescriptions = {
      ads: '**Paid Advertisements:** Promote your community or brand in designated WVRP advertisement channels. Open a **Purchase Redemption** or **Management** ticket to request a slot.',
      sponsorships: '**Giveaway Sponsorships:** Sponsor official community giveaways with prize packages and shoutouts. Open a **Management** ticket to coordinate.',
      donations: '**Community Donations:** Support hosting, development, and events. Note: donations do not grant in-game ER:LC content.',
      memberships: '**Exclusive Memberships:** Support WVRP and unlock Discord supporter perks. Open a **Purchase Redemption** ticket after checkout.',
    };
    return interaction.reply(statusPayload({
      type: 'info',
      title: 'WVRP Marketplace Category',
      message: categoryDescriptions[selected] || 'Open a **Purchase Redemption** ticket for assistance.',
      ephemeral: true,
    }));
  }

  if (namespace === 'cmd_dir' && action === 'category') {
    const selectedCategory = selected || 'all';
    const prefix = getConfig().discord.prefix;
    return interaction.update(buildCommandDirectoryPayload({ client, prefix, selectedCategory, page: 1 }));
  }
}
