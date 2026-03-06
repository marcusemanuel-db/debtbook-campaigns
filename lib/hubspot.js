const KEY = import.meta.env.VITE_HUBSPOT_KEY

export async function createHubSpotDrafts(emails, eventName) {
  let ok = 0
  for (const e of emails) {
    const res = await fetch('https://api.hubapi.com/marketing/v3/emails', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${KEY}` },
      body: JSON.stringify({
        name: `[DRAFT] ${eventName} — ${e.subject}`,
        subject: e.subject,
        previewText: e.preview,
      }),
    })
    if (res.ok) ok++
  }
  return ok
}