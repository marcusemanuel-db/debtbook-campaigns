const MARKETING_WEBHOOK = import.meta.env.VITE_SLACK_MARKETING_WEBHOOK
const SALES_WEBHOOK = import.meta.env.VITE_SLACK_SALES_WEBHOOK

export async function notifyMarketingTeam(brief, content) {
  const parts = [
    content.emails.length && `• ${content.emails.length} HubSpot email drafts pushed`,
    content.linkedin.length && `• ${content.linkedin.length} LinkedIn posts ready`,
    content.cadences.length && `• ${content.cadences.length} Salesloft cadence(s) ready`,
    `• ${content.asanaTasks.length} Asana tasks created`,
  ].filter(Boolean).join('\n')

  return fetch(MARKETING_WEBHOOK, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      blocks: [
        { type: 'header', text: { type: 'plain_text', text: `🎉 ${brief.eventName} — Campaign Kicked Off` } },
        { type: 'section', text: { type: 'mrkdwn', text: `*Type:* ${brief.campaignType} | *Date:* ${brief.eventDate} | *Location:* ${brief.eventLocation}` } },
        { type: 'section', text: { type: 'mrkdwn', text: `*Deliverables:*\n${parts}` } },
        brief.asanaTaskUrl ? { type: 'section', text: { type: 'mrkdwn', text: `<${brief.asanaTaskUrl}|View Asana Brief>` } } : null,
      ].filter(Boolean),
    }),
  })
}

export async function notifySalesTeam({ brief, contactCount, sheetUrl, reviewDeadline, sfSpec }) {
  const specText = sfSpec?.filters
    ? '\n*Salesforce filters used:*\n' + sfSpec.filters.map(f => `• ${f.field} ${f.operator} "${f.value}"`).join('\n')
    : ''

  return fetch(SALES_WEBHOOK, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      blocks: [
        { type: 'header', text: { type: 'plain_text', text: `📋 List Review Needed — ${brief.eventName}` } },
        { type: 'section', text: { type: 'mrkdwn', text: `Hey team — we're reaching out for *${brief.eventName}* on ${brief.eventDate} and need your help reviewing the contact list before we send.` } },
        { type: 'section', text: { type: 'mrkdwn', text: `*What to do:*\n1. Open the Google Sheet below\n2. Mark "Y" in the *Remove?* column for anyone you don't want contacted\n3. Add context in the *Notes* column if helpful\n4. No need to reply here — just update the sheet` } },
        { type: 'section', text: { type: 'mrkdwn', text: `📊 <${sheetUrl}|Open Review Sheet> — *${contactCount} contacts*` } },
        { type: 'section', text: { type: 'mrkdwn', text: `⏰ *Response deadline: ${reviewDeadline}*\nNo response by then = list approved.${specText}` } },
        brief.asanaTaskUrl ? { type: 'section', text: { type: 'mrkdwn', text: `<${brief.asanaTaskUrl}|View Campaign Brief in Asana>` } } : null,
      ].filter(Boolean),
    }),
  })
}