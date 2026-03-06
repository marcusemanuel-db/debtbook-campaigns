const TOKEN = import.meta.env.VITE_ASANA_TOKEN
const PROJECT = import.meta.env.VITE_ASANA_PROJECT
const CONTENT_GID = import.meta.env.VITE_ASANA_CONTENT_GID
const OPS_GID = import.meta.env.VITE_ASANA_OPS_GID

export async function createAsanaTasks(tasks) {
  const results = []
  for (const t of tasks) {
    const assignee = t.owner === 'ops' ? OPS_GID : t.owner === 'content' ? CONTENT_GID : null
    const res = await fetch('https://app.asana.com/api/1.0/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` },
      body: JSON.stringify({
        data: {
          name: t.label,
          projects: [PROJECT],
          due_on: t.dueDate || undefined,
          assignee: assignee || undefined,
          notes: t.notes || undefined,
        },
      }),
    })
    results.push(res.ok)
  }
  return results.filter(Boolean).length
}