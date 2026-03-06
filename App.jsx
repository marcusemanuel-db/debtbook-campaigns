import { useState, useCallback, useRef } from "react";

// ─── Constants ────────────────────────────────────────────────────────────────
const COMPANY = "DebtBook";
const STEPS = ["brief", "generate", "review", "publish"];
const STEP_LABELS = { brief: "Brief", generate: "Generate", review: "Review", publish: "Publish" };
const ACTIVITY_TYPES = ["Demo at Booth", "Raffle / Giveaway", "Survey / Formfill", "Happy Hour", "Dinner", "Speaking Session", "Custom"];

const SF_COLUMNS = ["Contact ID","First Name","Last Name","Title","Account Name","Account Owner","Account Manager","Segment","Phone","Mobile","Email"];

const WEBINAR_TASKS = [
  { label: "Create Webinar Copy – Landing Page, Emails", owner: "content", offset: -21 },
  { label: "[OPS] Hold Time on Calendars", owner: "ops", offset: -21 },
  { label: "[OPS] Create Webinar in Zoom", owner: "ops", offset: -18 },
  { label: "[WEB] Build Landing Page", owner: "ops", offset: -18 },
  { label: "[WEB] Create Form", owner: "ops", offset: -18 },
  { label: "[OPS] Create Salesforce Campaign", owner: "ops", offset: -14 },
  { label: "[OPS] Create HubSpot to Salesforce Campaign Workflows", owner: "ops", offset: -14 },
  { label: "[OPS] Create HubSpot Segment", owner: "ops", offset: -14 },
  { label: "[OPS] Export Salesforce List & Upload to Review Sheet", owner: "ops", offset: -14, cond: "salesloft" },
  { label: "[OPS] Send List for Sales Review (Slack)", owner: "ops", offset: -14, cond: "salesloft" },
  { label: "[OPS] Sales Review Deadline", owner: "sales", offset: -12, cond: "salesloft" },
  { label: "[OPS] Final List → Salesloft", owner: "ops", offset: -12, cond: "salesloft" },
  { label: "[EMAIL] Invite #1", owner: "content", offset: -14, cond: "emails" },
  { label: "[EMAIL] Invite #2", owner: "content", offset: -7, cond: "emails" },
  { label: "[EMAIL] Invite #3", owner: "content", offset: -2, cond: "emails" },
  { label: "[LINKEDIN] Create LinkedIn Posts", owner: "content", offset: -14, cond: "linkedin" },
  { label: "[OPS] Create SF Report of Registrants", owner: "ops", offset: -7 },
  { label: "[WEB] Add Link to Client Resource Center", owner: "ops", offset: -3 },
  { label: "[WEBINAR] Placeholder", owner: "ops", offset: 0 },
  { label: "[WEB] Remove Link from Client Resource Center", owner: "ops", offset: 7 },
];

const EVENT_TASKS = [
  { label: "Create Event Copy – Emails & Cadences", owner: "content", offset: -21 },
  { label: "[OPS] Export Salesforce List & Upload to Review Sheet", owner: "ops", offset: -14, cond: "salesloft" },
  { label: "[OPS] Send List for Sales Review (Slack)", owner: "ops", offset: -14, cond: "salesloft" },
  { label: "[OPS] Sales Review Deadline", owner: "sales", offset: -12, cond: "salesloft" },
  { label: "[OPS] Final List → Salesloft", owner: "ops", offset: -12, cond: "salesloft" },
  { label: "[EMAIL] Marketing Blast #1", owner: "content", offset: -14, cond: "emails" },
  { label: "[EMAIL] Marketing Blast #2", owner: "content", offset: -7, cond: "emails" },
  { label: "[EMAIL] Marketing Blast #3", owner: "content", offset: -2, cond: "emails" },
  { label: "[LINKEDIN] Create LinkedIn Posts", owner: "content", offset: -14, cond: "linkedin" },
  { label: "[OPS] Rep Coordination & Briefing", owner: "ops", offset: -10 },
];

const DEFAULT_BRIEF = {
  campaignType: "webinar", eventName: "", eventDate: "", eventLocation: "",
  eventFormat: "virtual", productName: "", speakers: "", valueProps: "", cta: "",
  targetAudience: ["Prospects", "Customers"], listCriteria: "", reps: "",
  asanaTaskUrl: "", buildEmails: true, buildSalesloft: true, buildLinkedin: true, activities: [],
};

// ─── Helpers ──────────────────────────────────────────────────────────────────
function addDays(dateStr, days) {
  const d = new Date(dateStr); d.setDate(d.getDate() + days);
  return d.toISOString().split("T")[0];
}
function filterTasks(tasks, brief) {
  return tasks.filter(t => {
    if (!t.cond) return true;
    if (t.cond === "emails") return brief.buildEmails;
    if (t.cond === "salesloft") return brief.buildSalesloft;
    if (t.cond === "linkedin") return brief.buildLinkedin;
    return true;
  }).map(t => ({ ...t, dueDate: brief.eventDate ? addDays(brief.eventDate, t.offset) : null, notes: t.label.includes("Export Salesforce") ? `LIST CRITERIA:\n${brief.listCriteria}` : "" }));
}
function activitiesSummary(activities) {
  if (!activities.length) return "";
  return "Event Activities:\n" + activities.map(a => `- ${a.type}${a.detail ? `: ${a.detail}` : ""}`).join("\n");
}
function buildBrief(b) {
  return [
    `Company: ${COMPANY}`, `Campaign Type: ${b.campaignType}`, `Name: ${b.eventName}`,
    `Date: ${b.eventDate}`, `Location: ${b.eventLocation} (${b.eventFormat})`,
    b.productName && `Product: ${b.productName}`,
    `Audience: ${b.targetAudience.join(", ")}`,
    b.speakers && `Speakers: ${b.speakers}`,
    b.campaignType === "event" && b.activities.length && activitiesSummary(b.activities),
    `Value Props:\n${b.valueProps}`, `CTA: ${b.cta}`,
    b.listCriteria && `List Criteria: ${b.listCriteria}`,
    b.reps && `Reps:\n${b.reps}`,
    `Building: ${[b.buildEmails && "Marketing Emails", b.buildSalesloft && "Salesloft Cadences", b.buildLinkedin && "LinkedIn Posts"].filter(Boolean).join(", ")}`,
  ].filter(Boolean).join("\n");
}
async function callClaude(prompt, sys) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: "claude-sonnet-4-20250514", max_tokens: 1000, system: sys, messages: [{ role: "user", content: prompt }] }),
  });
  return (await res.json()).content?.[0]?.text || "";
}
function safeJson(raw) { return JSON.parse(raw.replace(/```json|```/g, "").trim()); }

function parseCSV(text) {
  const lines = text.trim().split("\n");
  const headers = lines[0].split(",").map(h => h.trim().replace(/^"|"$/g, ""));
  return lines.slice(1).filter(l => l.trim()).map(line => {
    const vals = [];
    let cur = "", inQ = false;
    for (const ch of line) {
      if (ch === '"') inQ = !inQ;
      else if (ch === "," && !inQ) { vals.push(cur.trim()); cur = ""; }
      else cur += ch;
    }
    vals.push(cur.trim());
    const row = {};
    headers.forEach((h, i) => row[h] = vals[i] || "");
    return row;
  });
}

function generateSheetUrl(sheetId) {
  return `https://docs.google.com/spreadsheets/d/${sheetId}/edit`;
}

// ─── UI Primitives ────────────────────────────────────────────────────────────
function Badge({ children, color = "gray" }) {
  const c = { blue: "bg-blue-100 text-blue-700", green: "bg-green-100 text-green-700", purple: "bg-purple-100 text-purple-700", orange: "bg-orange-100 text-orange-700", gray: "bg-gray-100 text-gray-500", red: "bg-red-100 text-red-600", indigo: "bg-indigo-100 text-indigo-700" };
  return <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${c[color] || c.gray}`}>{children}</span>;
}
function Toggle({ label, hint, value, onChange, icon }) {
  return (
    <div className={`flex items-center justify-between p-3 rounded-xl border transition-all ${value ? "border-indigo-200 bg-indigo-50" : "border-gray-200 bg-gray-50"}`}>
      <div className="flex items-center gap-2">
        <span className="text-lg">{icon}</span>
        <div><p className="text-sm font-medium text-gray-800">{label}</p>{hint && <p className="text-xs text-gray-500">{hint}</p>}</div>
      </div>
      <button onClick={() => onChange(!value)} className={`relative w-10 h-5 rounded-full transition-all ${value ? "bg-indigo-600" : "bg-gray-300"}`}>
        <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all ${value ? "left-5" : "left-0.5"}`} />
      </button>
    </div>
  );
}
function Input({ label, value, onChange, placeholder, type = "text", hint }) {
  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
      {hint && <p className="text-xs text-gray-500 mb-1">{hint}</p>}
      <input type={type} className="w-full border border-gray-200 rounded-lg p-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300" value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} />
    </div>
  );
}
function TextArea({ label, value, onChange, rows = 3, placeholder, hint }) {
  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
      {hint && <p className="text-xs text-gray-500 mb-1">{hint}</p>}
      <textarea className="w-full border border-gray-200 rounded-lg p-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300 resize-none" rows={rows} value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} />
    </div>
  );
}
function Stepper({ current }) {
  const ci = STEPS.indexOf(current);
  return (
    <div className="flex items-center gap-0 mb-8">
      {STEPS.map((s, i) => (
        <div key={s} className="flex items-center">
          <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium transition-all ${s === current ? "bg-indigo-600 text-white" : ci > i ? "bg-indigo-100 text-indigo-600" : "bg-gray-100 text-gray-400"}`}>
            <span className={`w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold ${s === current ? "bg-white text-indigo-600" : ci > i ? "bg-indigo-600 text-white" : "bg-gray-300 text-gray-500"}`}>{ci > i ? "✓" : i + 1}</span>
            {STEP_LABELS[s]}
          </div>
          {i < STEPS.length - 1 && <div className={`w-6 h-0.5 ${ci > i ? "bg-indigo-300" : "bg-gray-200"}`} />}
        </div>
      ))}
    </div>
  );
}
function Card({ title, badges = [], defaultOpen = false, children }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border border-gray-200 rounded-xl overflow-hidden">
      <button onClick={() => setOpen(o => !o)} className="w-full flex items-center justify-between p-3.5 bg-gray-50 hover:bg-gray-100 transition-all text-left">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-medium text-gray-800 text-sm">{title}</span>
          {badges.map((b, i) => <Badge key={i} color={b.color}>{b.label}</Badge>)}
        </div>
        <span className="text-gray-400 text-xs ml-2">{open ? "▲" : "▼"}</span>
      </button>
      {open && <div className="p-4">{children}</div>}
    </div>
  );
}
function EditableField({ label, value, onChange, multiline = false, rows = 5 }) {
  return (
    <div className="space-y-1">
      {label && <label className="text-xs font-medium text-gray-500 uppercase tracking-wide">{label}</label>}
      {multiline
        ? <textarea className="w-full border border-gray-200 rounded-lg p-2.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-300 resize-y" rows={rows} value={value} onChange={e => onChange(e.target.value)} />
        : <input className="w-full border border-gray-200 rounded-lg p-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300" value={value} onChange={e => onChange(e.target.value)} />}
    </div>
  );
}
function ActivitiesEditor({ activities, onChange }) {
  const add = () => onChange([...activities, { type: ACTIVITY_TYPES[0], detail: "" }]);
  const remove = i => onChange(activities.filter((_, idx) => idx !== i));
  const update = (i, f, v) => onChange(activities.map((a, idx) => idx === i ? { ...a, [f]: v } : a));
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="block text-sm font-medium text-gray-700">Event Activities</label>
        <button onClick={add} className="text-xs text-indigo-600 font-medium hover:text-indigo-800 flex items-center gap-1"><span className="text-base leading-none">+</span> Add activity</button>
      </div>
      <p className="text-xs text-gray-500">Demos, raffles, surveys, etc. Woven into copy as hooks and CTAs.</p>
      {!activities.length && <div className="border border-dashed border-gray-200 rounded-lg p-4 text-center text-sm text-gray-400">No activities added yet</div>}
      {activities.map((a, i) => (
        <div key={i} className="flex gap-2 items-start">
          <select className="border border-gray-200 rounded-lg p-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300 bg-white" value={a.type} onChange={e => update(i, "type", e.target.value)}>
            {ACTIVITY_TYPES.map(t => <option key={t}>{t}</option>)}
          </select>
          <input className="flex-1 border border-gray-200 rounded-lg p-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
            placeholder={a.type === "Demo at Booth" ? "e.g. Thursday 2pm, booth #412" : a.type === "Raffle / Giveaway" ? "e.g. Win a $500 Amazon gift card" : a.type === "Survey / Formfill" ? "e.g. 3-question survey on debt mgmt workflow" : "Details (optional)"}
            value={a.detail} onChange={e => update(i, "detail", e.target.value)} />
          <button onClick={() => remove(i)} className="text-gray-300 hover:text-red-400 text-lg leading-none pt-1.5">×</button>
        </div>
      ))}
    </div>
  );
}

// ─── Step 1: Brief ────────────────────────────────────────────────────────────
function BriefStep({ brief, setBrief, onNext }) {
  const set = f => v => setBrief(b => ({ ...b, [f]: v }));
  const toggleAud = v => setBrief(b => ({ ...b, targetAudience: b.targetAudience.includes(v) ? b.targetAudience.filter(x => x !== v) : [...b.targetAudience, v] }));
  const setType = t => setBrief(b => ({ ...b, campaignType: t, targetAudience: t === "webinar" ? ["Prospects", "Customers"] : ["Prospects"], eventFormat: t === "webinar" ? "virtual" : "in-person" }));
  const isWebinar = brief.campaignType === "webinar";
  const valid = brief.eventName && brief.eventDate && brief.valueProps && brief.cta && (!brief.buildSalesloft || brief.listCriteria);
  return (
    <div className="space-y-5">
      <div>
        <div className="flex items-center gap-2 mb-1"><h2 className="text-xl font-semibold text-gray-800">Campaign Brief</h2><Badge color="indigo">{COMPANY}</Badge></div>
        <p className="text-sm text-gray-500">Source of truth for all content and Asana tasks.</p>
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">Campaign Type</label>
        <div className="flex gap-3">
          {["webinar", "event"].map(t => (
            <button key={t} onClick={() => setType(t)} className={`flex-1 py-2.5 rounded-xl text-sm font-semibold border transition-all ${brief.campaignType === t ? "bg-indigo-600 text-white border-indigo-600" : "bg-white text-gray-600 border-gray-200 hover:border-indigo-300"}`}>
              {t === "webinar" ? "🎙 Webinar" : "🎪 Event"}
            </button>
          ))}
        </div>
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">What needs to be built?</label>
        <div className="space-y-2">
          <Toggle icon="✉️" label="Marketing Emails" hint={isWebinar ? "3 HubSpot invite blasts" : "3 HubSpot marketing blasts"} value={brief.buildEmails} onChange={set("buildEmails")} />
          <Toggle icon="📋" label="Salesloft Cadence" hint="5-email sequence per rep/segment + list-building tasks" value={brief.buildSalesloft} onChange={set("buildSalesloft")} />
          <Toggle icon="💼" label="LinkedIn Posts" hint="3 posts — speaker, value, urgency angles" value={brief.buildLinkedin} onChange={set("buildLinkedin")} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <Input label={`${isWebinar ? "Webinar" : "Event"} Name *`} value={brief.eventName} onChange={set("eventName")} placeholder={isWebinar ? "Q2 Finance Leaders Webinar" : "NCGFOA Annual Conference"} />
        <Input label="Date *" value={brief.eventDate} onChange={set("eventDate")} type="date" />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <Input label="Location / Platform" value={brief.eventLocation} onChange={set("eventLocation")} placeholder={isWebinar ? "Zoom" : "Raleigh, NC"} />
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Format</label>
          <select className="w-full border border-gray-200 rounded-lg p-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300" value={brief.eventFormat} onChange={e => set("eventFormat")(e.target.value)}>
            {["virtual", "in-person", "hybrid"].map(f => <option key={f} value={f}>{f.charAt(0).toUpperCase() + f.slice(1)}</option>)}
          </select>
        </div>
      </div>
      <Input label="Product / Solution Name" value={brief.productName} onChange={set("productName")} placeholder="e.g. DebtBook Debt Management" hint="Leave blank for a general DebtBook campaign" />
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-2">Target Audience</label>
        <div className="flex gap-3">
          {["Prospects", "Customers"].map(a => (
            <button key={a} onClick={() => toggleAud(a)} className={`px-4 py-2 rounded-lg text-sm font-medium border transition-all ${brief.targetAudience.includes(a) ? "bg-indigo-600 text-white border-indigo-600" : "bg-white text-gray-600 border-gray-200 hover:border-indigo-300"}`}>{a}</button>
          ))}
        </div>
      </div>
      {isWebinar
        ? <TextArea label="Speakers & Titles" value={brief.speakers} onChange={set("speakers")} placeholder={"Jane Doe, VP Finance at City of Austin\nJohn Smith, CFO at DebtBook"} hint="One per line" />
        : <TextArea label="Speakers & Titles (optional)" value={brief.speakers} onChange={set("speakers")} placeholder="Leave blank if no speakers" hint="One per line" rows={2} />}
      {!isWebinar && <ActivitiesEditor activities={brief.activities} onChange={set("activities")} />}
      <TextArea label="Key Value Props / Talking Points *" value={brief.valueProps} onChange={set("valueProps")} rows={4}
        placeholder={isWebinar ? "- How to streamline your debt management workflow\n- Live demo of new reporting features\n- Q&A with industry experts" : "- See how DebtBook eliminates manual spreadsheets\n- Meet the team building the future of public finance\n- Get a personalized demo for your organization"}
        hint="Bullet points or sentences — Claude will shape these into copy" />
      <Input label="Primary CTA *" value={brief.cta} onChange={set("cta")} placeholder={isWebinar ? "Register Now" : "Schedule a Meeting at Our Booth"}
        hint={isWebinar ? "Registration link will be inserted as {{registration_link}} once created" : ""} />
      {brief.buildSalesloft && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 space-y-3">
          <div className="flex items-center gap-2"><p className="text-sm font-medium text-gray-800">List-Building Criteria</p><Badge color="red">Required</Badge></div>
          <TextArea label="" value={brief.listCriteria} onChange={set("listCriteria")} rows={3}
            placeholder="e.g. Government finance employees (CFOs, Finance Directors, Controllers) in North Carolina. Target municipalities, counties, state agencies. Exclude current customers and active deals."
            hint="Becomes the Salesforce report spec and is attached to the Ops Asana task." />
        </div>
      )}
      {brief.buildSalesloft && (
        <TextArea label="Sales Reps Attending / Sending" value={brief.reps} onChange={set("reps")} rows={3}
          placeholder={"Alex Johnson, alex@debtbook.com\nMaria Chen, maria@debtbook.com"} hint="One per line — generates a personalized cadence per rep" />
      )}
      <Input label="Asana Brief URL (optional)" value={brief.asanaTaskUrl} onChange={set("asanaTaskUrl")} placeholder="https://app.asana.com/..." hint="Linked in the Slack notification" />
      <button onClick={onNext} disabled={!valid} className={`w-full py-3 rounded-xl font-semibold text-sm transition-all ${valid ? "bg-indigo-600 text-white hover:bg-indigo-700" : "bg-gray-100 text-gray-400 cursor-not-allowed"}`}>
        Generate Content & Asana Tasks →
      </button>
    </div>
  );
}

// ─── Step 2: Generate ─────────────────────────────────────────────────────────
function GenerateStep({ brief, onGenerated, onBack }) {
  const [log, setLog] = useState([]);
  const [running, setRunning] = useState(false);
  const addLog = (msg, done = false) => setLog(s => [...s, { msg, done }]);
  const isWebinar = brief.campaignType === "webinar";
  const sys = `You are an expert B2B lifecycle marketer for ${COMPANY}, a public finance software company. Write compelling, professional marketing copy. Be specific, use the event details provided. Never use placeholder text except {{registration_link}} and {{first_name}} where instructed.`;

  const generate = useCallback(async () => {
    setRunning(true); setLog([]);
    const b = buildBrief(brief);
    const results = { emails: [], linkedin: [], cadences: [], asanaTasks: [], sfReportSpec: "" };
    try {
      addLog("Building Asana task list...");
      results.asanaTasks = filterTasks(isWebinar ? WEBINAR_TASKS : EVENT_TASKS, brief);
      addLog(`${results.asanaTasks.length} Asana tasks mapped ✓`, true);

      if (brief.buildSalesloft && brief.listCriteria) {
        addLog("Generating Salesforce report spec...");
        const raw = await callClaude(`Generate a structured Salesforce report spec for the Ops team to build the contact list for this campaign.
List criteria: ${brief.listCriteria}
Event: ${brief.eventName}, Date: ${brief.eventDate}
Audience: ${brief.targetAudience.join(", ")}
Format it as clear filter instructions: Object, Filter fields, Sort order, Exclusions. Be specific about field names a Salesforce admin would recognize.
Respond ONLY with valid JSON, no markdown:
{"object":"...","filters":[{"field":"...","operator":"...","value":"..."}],"sort":"...","exclusions":["..."],"notes":"..."}`, sys);
        results.sfReportSpec = safeJson(raw);
        addLog("Salesforce report spec ✓", true);
      }

      if (brief.buildEmails) {
        addLog(`Generating 3 ${isWebinar ? "invite" : "marketing"} emails...`);
        const raw = await callClaude(`Write 3 ${isWebinar ? "webinar invite" : "event marketing"} email blasts for ${COMPANY}.
Email 1 (Day -14): Announcement — build excitement
Email 2 (Day -7): Value-focused — highlight ${isWebinar ? "speakers and key takeaways" : "what attendees will experience"}
Email 3 (Day -2): Last chance — urgency, final push
${isWebinar ? "Use {{registration_link}} as the registration URL." : ""}
${!isWebinar && brief.activities.length ? `Weave in event activities naturally: ${activitiesSummary(brief.activities)}` : ""}
Brief:\n${b}
Respond ONLY with valid JSON, no markdown:
{"emails":[{"subject":"...","preview":"...","body":"..."}]}`, sys);
        results.emails = safeJson(raw).emails;
        addLog("3 emails ✓", true);
      }

      if (brief.buildLinkedin) {
        addLog("Generating LinkedIn posts...");
        const raw = await callClaude(`Write 3 LinkedIn posts promoting this ${brief.campaignType} for ${COMPANY}.
Post 1: ${isWebinar ? "Speaker spotlight" : brief.activities.length ? `Highlight a key activity (${brief.activities[0].type})` : "Value angle"}
Post 2: "What you'll get out of this" / value angle
Post 3: Last chance / urgency
${!isWebinar && brief.activities.length ? `Incorporate activities naturally: ${activitiesSummary(brief.activities)}` : ""}
Brief:\n${b}
150-250 words each. Include hashtags.
Respond ONLY with valid JSON, no markdown:
{"posts":[{"angle":"...","body":"...","hashtags":"..."}]}`, sys);
        results.linkedin = safeJson(raw).posts;
        addLog("3 LinkedIn posts ✓", true);
      }

      if (brief.buildSalesloft) {
        const reps = brief.reps.split("\n").filter(Boolean).map(r => { const [name, email] = r.split(",").map(s => s.trim()); return { name: name || "Rep", email: email || "" }; });
        const audiences = brief.targetAudience.length ? brief.targetAudience : ["Prospects"];
        const repList = reps.length ? reps : [{ name: "Your Name", email: "" }];
        addLog(`Generating ${repList.length * audiences.length} cadence(s)...`);
        for (const audience of audiences) {
          for (const rep of repList) {
            const raw = await callClaude(`Write a Salesloft email cadence from ${rep.name} to ${audience.toLowerCase()}s about this ${brief.campaignType}.
5 emails: Day -12 pre (intro/invite), Day -7 pre (value prop follow-up), Day -2 pre (final urgency), Day +1 post (thank you/missed you), Day +5 post (resources/next steps).
${!isWebinar && brief.activities.length ? `Use activities as hooks: ${activitiesSummary(brief.activities)}` : ""}
${isWebinar ? "Use {{registration_link}} for registration URL." : ""}
Tone: Personal, conversational, first-person, short paragraphs. Use {{first_name}} for recipient.
Brief:\n${b}
Respond ONLY with valid JSON, no markdown:
{"cadence":[{"day":"...","timing":"pre or post","subject":"...","body":"..."}]}`, sys);
            results.cadences.push({ rep, audience, emails: safeJson(raw).cadence });
          }
        }
        addLog(`${results.cadences.length} cadence(s) ✓`, true);
      }

      addLog("All done!", true);
      onGenerated(results);
    } catch (err) {
      addLog(`Error: ${err.message}`);
      setRunning(false);
    }
  }, [brief, onGenerated, isWebinar]);

  const taskCount = filterTasks(isWebinar ? WEBINAR_TASKS : EVENT_TASKS, brief).length;
  const summary = [
    `${taskCount} Asana tasks`,
    brief.buildSalesloft && "Salesforce report spec",
    brief.buildEmails && "3 marketing emails",
    brief.buildLinkedin && "3 LinkedIn posts",
    brief.buildSalesloft && `${Math.max(brief.reps.split("\n").filter(Boolean).length,1)} × ${Math.max(brief.targetAudience.length,1)} Salesloft cadence(s)`,
  ].filter(Boolean);

  return (
    <div className="space-y-6">
      <div><h2 className="text-xl font-semibold text-gray-800">Generate Content</h2><p className="text-sm text-gray-500 mt-1">Claude generates everything from your brief in one shot.</p></div>
      <div className="bg-gray-50 rounded-xl p-4 space-y-1.5">
        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">What will be generated</p>
        {summary.map(s => <div key={s} className="flex items-center gap-2 text-sm text-gray-600"><span className="text-indigo-400">◆</span>{s}</div>)}
      </div>
      {log.length > 0 && (
        <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-2">
          {log.map((l, i) => <div key={i} className={`flex items-center gap-2 text-sm ${l.done ? "text-green-600" : "text-indigo-500"}`}><span>{l.done ? "✓" : "⟳"}</span>{l.msg}</div>)}
        </div>
      )}
      <div className="flex gap-3">
        <button onClick={onBack} className="px-4 py-2.5 rounded-xl text-sm font-medium border border-gray-200 text-gray-600 hover:bg-gray-50">← Back</button>
        <button onClick={generate} disabled={running} className={`flex-1 py-2.5 rounded-xl font-semibold text-sm transition-all ${running ? "bg-indigo-300 text-white cursor-wait" : "bg-indigo-600 text-white hover:bg-indigo-700"}`}>
          {running ? "Generating..." : "Generate All Content"}
        </button>
      </div>
    </div>
  );
}

// ─── Step 3: Review ───────────────────────────────────────────────────────────
function ReviewStep({ content, setContent, brief, onNext, onBack }) {
  const setEmail = (i, f) => v => setContent(c => { const a = [...c.emails]; a[i] = { ...a[i], [f]: v }; return { ...c, emails: a }; });
  const setPost = (i, f) => v => setContent(c => { const a = [...c.linkedin]; a[i] = { ...a[i], [f]: v }; return { ...c, linkedin: a }; });
  const setCad = (ci, ei, f) => v => setContent(c => { const cads = [...c.cadences]; const em = [...cads[ci].emails]; em[ei] = { ...em[ei], [f]: v }; cads[ci] = { ...cads[ci], emails: em }; return { ...c, cadences: cads }; });
  const ownerColor = { content: "blue", ops: "orange", sales: "green" };
  const copyAll = cad => navigator.clipboard.writeText(cad.emails.map(e => `--- ${e.day} (${e.timing}) ---\nSubject: ${e.subject}\n\n${e.body}`).join("\n\n"));

  return (
    <div className="space-y-5">
      <div><h2 className="text-xl font-semibold text-gray-800">Review & Edit</h2><p className="text-sm text-gray-500 mt-1">All fields editable before publishing.</p></div>

      {/* Asana tasks */}
      <div className="space-y-2">
        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Asana Tasks</p>
        <Card title={`${content.asanaTasks.length} tasks — ${brief.campaignType} workflow`} badges={[{ label: "Asana", color: "orange" }]} defaultOpen>
          <div className="space-y-1.5">
            {content.asanaTasks.map((t, i) => (
              <div key={i} className="flex items-center justify-between text-sm py-1.5 border-b border-gray-100 last:border-0">
                <div className="flex items-center gap-2"><Badge color={ownerColor[t.owner] || "gray"}>{t.owner}</Badge><span className="text-gray-700">{t.label}</span></div>
                <span className="text-gray-400 text-xs whitespace-nowrap ml-2">{t.dueDate || "—"}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* SF report spec */}
      {content.sfReportSpec && (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Salesforce Report Spec</p>
          <Card title="List-building spec for Ops" badges={[{ label: "Salesforce", color: "blue" }]} defaultOpen>
            <div className="space-y-3 text-sm">
              <div><span className="font-medium text-gray-600">Object:</span> <span className="text-gray-800">{content.sfReportSpec.object}</span></div>
              <div>
                <span className="font-medium text-gray-600 block mb-1">Filters:</span>
                <div className="space-y-1">
                  {content.sfReportSpec.filters?.map((f, i) => (
                    <div key={i} className="bg-gray-50 rounded px-3 py-1.5 font-mono text-xs text-gray-700">{f.field} {f.operator} "{f.value}"</div>
                  ))}
                </div>
              </div>
              {content.sfReportSpec.exclusions?.length > 0 && (
                <div>
                  <span className="font-medium text-gray-600 block mb-1">Exclusions:</span>
                  <div className="space-y-1">
                    {content.sfReportSpec.exclusions.map((e, i) => <div key={i} className="bg-red-50 rounded px-3 py-1.5 text-xs text-red-700">✗ {e}</div>)}
                  </div>
                </div>
              )}
              <div><span className="font-medium text-gray-600">Sort:</span> <span className="text-gray-800">{content.sfReportSpec.sort}</span></div>
              {content.sfReportSpec.notes && <div className="bg-yellow-50 rounded px-3 py-2 text-xs text-yellow-800">📝 {content.sfReportSpec.notes}</div>}
              <button onClick={() => navigator.clipboard.writeText(JSON.stringify(content.sfReportSpec, null, 2))} className="text-xs text-indigo-600 hover:text-indigo-800 font-medium">📋 Copy spec as JSON</button>
            </div>
          </Card>
        </div>
      )}

      {/* Emails */}
      {content.emails.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Marketing Emails</p>
          {content.emails.map((email, i) => (
            <Card key={i} title={`Email ${i + 1} — ${["Day -14 · Announcement","Day -7 · Value","Day -2 · Last Chance"][i]}`} badges={[{ label: "HubSpot", color: "orange" }]} defaultOpen={i === 0}>
              <div className="space-y-3">
                <EditableField label="Subject" value={email.subject} onChange={setEmail(i, "subject")} />
                <EditableField label="Preview Text" value={email.preview} onChange={setEmail(i, "preview")} />
                <EditableField label="Body" value={email.body} onChange={setEmail(i, "body")} multiline rows={8} />
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* LinkedIn */}
      {content.linkedin.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">LinkedIn Posts</p>
          {content.linkedin.map((post, i) => (
            <Card key={i} title={`Post ${i + 1} — ${post.angle}`} badges={[{ label: "LinkedIn", color: "blue" }]}>
              <div className="space-y-3">
                <EditableField label="Body" value={post.body} onChange={setPost(i, "body")} multiline rows={6} />
                <EditableField label="Hashtags" value={post.hashtags} onChange={setPost(i, "hashtags")} />
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Cadences */}
      {content.cadences.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Salesloft Cadences</p>
          {content.cadences.map((cad, ci) => (
            <Card key={ci} title={`${cad.rep.name} → ${cad.audience}`} badges={[{ label: "Salesloft", color: "purple" }, { label: `${cad.emails.length} emails`, color: "gray" }]}>
              <div className="space-y-4">
                <button onClick={() => copyAll(cad)} className="w-full py-2 rounded-lg border border-purple-200 text-purple-700 text-xs font-medium hover:bg-purple-50 transition-all">📋 Copy all {cad.emails.length} emails to clipboard</button>
                {cad.emails.map((email, ei) => (
                  <div key={ei} className="border border-gray-100 rounded-lg p-3 space-y-2">
                    <div className="flex items-center gap-2">
                      <Badge color={email.timing === "pre" ? "blue" : "green"}>{email.day}</Badge>
                      <span className="text-xs text-gray-500">{email.timing === "pre" ? "Pre-event" : "Post-event"}</span>
                    </div>
                    <EditableField label="Subject" value={email.subject} onChange={setCad(ci, ei, "subject")} />
                    <EditableField label="Body" value={email.body} onChange={setCad(ci, ei, "body")} multiline rows={6} />
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}

      <div className="flex gap-3">
        <button onClick={onBack} className="px-4 py-2.5 rounded-xl text-sm font-medium border border-gray-200 text-gray-600 hover:bg-gray-50">← Back</button>
        <button onClick={onNext} className="flex-1 py-2.5 rounded-xl font-semibold text-sm bg-indigo-600 text-white hover:bg-indigo-700 transition-all">Approve & Publish →</button>
      </div>
    </div>
  );
}

// ─── Step 4: Publish ──────────────────────────────────────────────────────────
function ListReviewSection({ brief, content }) {
  const [csvData, setCsvData] = useState(null);
  const [csvRows, setCsvRows] = useState([]);
  const [sheetsToken, setSheetsToken] = useState("");
  const [salesSlackWebhook, setSalesSlackWebhook] = useState("");
  const [salesChannel, setSalesChannel] = useState("#sales-team");
  const [sheetUrl, setSheetUrl] = useState("");
  const [status, setStatus] = useState({});
  const [working, setWorking] = useState(false);
  const fileRef = useRef();

  const reviewDeadline = brief.eventDate ? addDays(brief.eventDate, -12) : "TBD";

  const handleCSV = e => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      const rows = parseCSV(ev.target.result);
      setCsvRows(rows);
      setCsvData(ev.target.result);
    };
    reader.readAsText(file);
  };

  const createSheet = async () => {
    if (!sheetsToken || !csvRows.length) return;
    setWorking(true);
    setStatus(s => ({ ...s, sheet: "loading" }));
    try {
      // Create spreadsheet
      const createRes = await fetch("https://sheets.googleapis.com/v4/spreadsheets", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${sheetsToken}` },
        body: JSON.stringify({
          properties: { title: `[REVIEW] ${brief.eventName} — Sales List Review` },
          sheets: [{ properties: { title: "Contact List" } }],
        }),
      });
      const sheet = await createRes.json();
      const sheetId = sheet.spreadsheetId;

      // Build header row + data
      const headers = [...SF_COLUMNS, "Remove? (Y/N)", "Notes for Ops"];
      const rows = [headers, ...csvRows.map(row => SF_COLUMNS.map(col => row[col] || "").concat(["", ""]))];

      // Write data
      await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/A1?valueInputOption=RAW`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${sheetsToken}` },
        body: JSON.stringify({ values: rows }),
      });

      // Format header row bold
      await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}:batchUpdate`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${sheetsToken}` },
        body: JSON.stringify({
          requests: [
            { repeatCell: { range: { sheetId: 0, startRowIndex: 0, endRowIndex: 1 }, cell: { userEnteredFormat: { textFormat: { bold: true }, backgroundColor: { red: 0.24, green: 0.25, blue: 0.84 } } }, fields: "userEnteredFormat" } },
            { updateSheetProperties: { properties: { sheetId: 0, gridProperties: { frozenRowCount: 1 } }, fields: "gridProperties.frozenRowCount" } },
          ],
        }),
      });

      const url = generateSheetUrl(sheetId);
      setSheetUrl(url);
      setStatus(s => ({ ...s, sheet: "success" }));
    } catch (err) {
      setStatus(s => ({ ...s, sheet: "error" }));
    }
    setWorking(false);
  };

  const sendSlack = async () => {
    if (!salesSlackWebhook) return;
    setWorking(true);
    setStatus(s => ({ ...s, slack: "loading" }));
    try {
      const sfSpec = content.sfReportSpec;
      const specText = sfSpec ? `\n*Salesforce filters used:*\n${sfSpec.filters?.map(f => `• ${f.field} ${f.operator} "${f.value}"`).join("\n")}` : "";
      await fetch(salesSlackWebhook, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          blocks: [
            { type: "header", text: { type: "plain_text", text: `📋 List Review Needed — ${brief.eventName}` } },
            { type: "section", text: { type: "mrkdwn", text: `Hey team — we're reaching out to prospects for *${brief.eventName}* on ${brief.eventDate} and need your help reviewing the contact list before we send.` } },
            { type: "section", text: { type: "mrkdwn", text: `*What to do:*\n1. Open the Google Sheet below\n2. Mark "Y" in the *Remove?* column for anyone you don't want contacted\n3. Add context in the *Notes* column if helpful\n4. You're done — no need to reply here` } },
            sheetUrl ? { type: "section", text: { type: "mrkdwn", text: `📊 <${sheetUrl}|Open Review Sheet> — *${csvRows.length} contacts*` } } : { type: "section", text: { type: "mrkdwn", text: `📊 *${csvRows.length} contacts to review* (sheet link coming once created)` } },
            { type: "section", text: { type: "mrkdwn", text: `⏰ *Response deadline: ${reviewDeadline}*\nIf we don't hear from you by then, we'll assume the list is approved.${specText}` } },
            brief.asanaTaskUrl ? { type: "section", text: { type: "mrkdwn", text: `<${brief.asanaTaskUrl}|View Campaign Brief in Asana>` } } : null,
          ].filter(Boolean),
        }),
      });
      setStatus(s => ({ ...s, slack: "success" }));
    } catch {
      setStatus(s => ({ ...s, slack: "error" }));
    }
    setWorking(false);
  };

  const statusIcon = k => {
    const v = status[k];
    if (!v) return null;
    if (v === "loading") return <span className="text-indigo-400 text-xs animate-pulse">Working...</span>;
    if (v === "success") return <span className="text-green-600 text-xs font-medium">✓ Done</span>;
    if (v === "error") return <span className="text-red-500 text-xs">✗ Error — check credentials</span>;
  };

  return (
    <div className="border border-green-200 bg-green-50 rounded-xl p-4 space-y-4">
      <div className="flex items-center gap-2">
        <span className="text-lg">📊</span>
        <span className="font-medium text-gray-800">List Review</span>
        <Badge color="green">Google Sheets + Slack</Badge>
      </div>
      <p className="text-xs text-gray-600">Upload the Salesforce CSV export → app creates a pre-formatted Google Sheet → sends review request to your sales Slack channel with a deadline.</p>

      {/* Step 1: Upload CSV */}
      <div className="bg-white rounded-lg p-3 space-y-2 border border-green-100">
        <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Step 1 — Upload Salesforce Export</p>
        <div className="flex items-center gap-3">
          <button onClick={() => fileRef.current?.click()} className="px-3 py-2 rounded-lg border border-gray-200 text-sm text-gray-600 hover:bg-gray-50 font-medium">
            📁 Choose CSV file
          </button>
          <input ref={fileRef} type="file" accept=".csv" className="hidden" onChange={handleCSV} />
          {csvRows.length > 0
            ? <span className="text-green-600 text-sm font-medium">✓ {csvRows.length} contacts loaded</span>
            : <span className="text-gray-400 text-sm">No file selected</span>}
        </div>
        {csvRows.length > 0 && (
          <div className="overflow-x-auto rounded border border-gray-100 mt-2">
            <table className="text-xs w-full">
              <thead className="bg-gray-50">
                <tr>{["First Name","Last Name","Title","Account Name","Account Owner","Segment"].map(h => <th key={h} className="text-left px-2 py-1.5 text-gray-500 font-medium whitespace-nowrap">{h}</th>)}<th className="px-2 py-1.5 text-gray-400">+{SF_COLUMNS.length - 6} more cols</th></tr>
              </thead>
              <tbody>
                {csvRows.slice(0, 3).map((row, i) => (
                  <tr key={i} className="border-t border-gray-100">
                    {["First Name","Last Name","Title","Account Name","Account Owner","Segment"].map(h => <td key={h} className="px-2 py-1.5 text-gray-700 whitespace-nowrap">{row[h] || "—"}</td>)}
                    <td className="px-2 py-1.5 text-gray-400">...</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {csvRows.length > 3 && <p className="text-xs text-gray-400 px-2 py-1">...and {csvRows.length - 3} more rows</p>}
          </div>
        )}
      </div>

      {/* Step 2: Create Sheet */}
      <div className="bg-white rounded-lg p-3 space-y-2 border border-green-100">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Step 2 — Create Google Sheet</p>
          {statusIcon("sheet")}
        </div>
        <input className="w-full border border-gray-200 rounded-lg p-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-300"
          placeholder="Google OAuth Access Token" value={sheetsToken} onChange={e => setSheetsToken(e.target.value)} />
        <p className="text-xs text-gray-500">Creates a formatted sheet with all {SF_COLUMNS.length} columns + "Remove? (Y/N)" + "Notes" columns. Header row frozen and bolded. Get token via Google OAuth (Sheets scope).</p>
        <button onClick={createSheet} disabled={working || !sheetsToken || !csvRows.length}
          className={`w-full py-2 rounded-lg text-sm font-medium transition-all ${working || !sheetsToken || !csvRows.length ? "bg-gray-100 text-gray-400 cursor-not-allowed" : "bg-green-600 text-white hover:bg-green-700"}`}>
          {status.sheet === "success" ? "✓ Sheet Created" : "Create Review Sheet"}
        </button>
        {sheetUrl && <a href={sheetUrl} target="_blank" rel="noopener noreferrer" className="block text-xs text-indigo-600 hover:underline">🔗 Open sheet: {sheetUrl}</a>}
      </div>

      {/* Step 3: Slack notification */}
      <div className="bg-white rounded-lg p-3 space-y-2 border border-green-100">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide">Step 3 — Notify Sales Team in Slack</p>
          {statusIcon("slack")}
        </div>
        <input className="w-full border border-gray-200 rounded-lg p-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-300"
          placeholder="Sales channel Slack Webhook URL" value={salesSlackWebhook} onChange={e => setSalesSlackWebhook(e.target.value)} />
        <input className="w-full border border-gray-200 rounded-lg p-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-300"
          placeholder="Channel name (e.g. #sales-team)" value={salesChannel} onChange={e => setSalesChannel(e.target.value)} />
        <div className="bg-gray-50 rounded-lg p-3 text-xs text-gray-600 space-y-1 border border-gray-100">
          <p className="font-medium text-gray-700">Preview of Slack message:</p>
          <p>📋 <strong>List Review Needed — {brief.eventName || "Event Name"}</strong></p>
          <p>Hey team — we're reaching out to prospects for <strong>{brief.eventName || "this event"}</strong> and need your help reviewing the contact list.</p>
          <p>📊 {csvRows.length > 0 ? `${csvRows.length} contacts` : "X contacts"} · ⏰ Response deadline: <strong>{reviewDeadline}</strong></p>
          <p className="text-gray-400">If we don't hear from you by then, we'll assume the list is approved.</p>
        </div>
        <button onClick={sendSlack} disabled={working || !salesSlackWebhook}
          className={`w-full py-2 rounded-lg text-sm font-medium transition-all ${working || !salesSlackWebhook ? "bg-gray-100 text-gray-400 cursor-not-allowed" : "bg-green-600 text-white hover:bg-green-700"}`}>
          {status.slack === "success" ? "✓ Notification Sent" : "Send Slack Notification"}
        </button>
      </div>
    </div>
  );
}

function PublishStep({ brief, content, onBack }) {
  const [creds, setCreds] = useState({ asanaToken: "", asanaProject: "", asanaContentGid: "", asanaOpsGid: "", hubspotKey: "", slackWebhook: "" });
  const [statuses, setStatuses] = useState({});
  const [publishing, setPublishing] = useState(false);
  const set = f => v => setCreds(c => ({ ...c, [f]: v }));
  const setSt = (k, v) => setStatuses(s => ({ ...s, [k]: v }));

  const publish = async () => {
    setPublishing(true);
    if (creds.asanaToken && creds.asanaProject) {
      setSt("asana", "loading");
      try {
        let ok = 0;
        for (const t of content.asanaTasks) {
          const assignee = t.owner === "ops" ? creds.asanaOpsGid : t.owner === "content" ? creds.asanaContentGid : null;
          const res = await fetch("https://app.asana.com/api/1.0/tasks", {
            method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${creds.asanaToken}` },
            body: JSON.stringify({ data: { name: t.label, projects: [creds.asanaProject], due_on: t.dueDate || undefined, assignee: assignee || undefined, notes: t.notes || undefined } }),
          });
          if (res.ok) ok++;
        }
        setSt("asana", ok > 0 ? "success" : "error");
      } catch { setSt("asana", "error"); }
    }
    if (creds.hubspotKey && content.emails.length) {
      setSt("hubspot", "loading");
      try {
        let ok = 0;
        for (const e of content.emails) {
          const res = await fetch("https://api.hubapi.com/marketing/v3/emails", {
            method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${creds.hubspotKey}` },
            body: JSON.stringify({ name: `[DRAFT] ${brief.eventName} — ${e.subject}`, subject: e.subject, previewText: e.preview }),
          });
          if (res.ok) ok++;
        }
        setSt("hubspot", ok === content.emails.length ? "success" : "partial");
      } catch { setSt("hubspot", "error"); }
    }
    if (creds.slackWebhook) {
      setSt("slack", "loading");
      try {
        const parts = [brief.buildEmails && `• ${content.emails.length} HubSpot email drafts pushed`, brief.buildLinkedin && `• ${content.linkedin.length} LinkedIn posts ready`, brief.buildSalesloft && `• ${content.cadences.length} Salesloft cadence(s) ready`, `• ${content.asanaTasks.length} Asana tasks created`].filter(Boolean).join("\n");
        await fetch(creds.slackWebhook, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ blocks: [{ type: "header", text: { type: "plain_text", text: `🎉 ${brief.eventName} — Campaign Kicked Off` } }, { type: "section", text: { type: "mrkdwn", text: `*Type:* ${brief.campaignType} | *Date:* ${brief.eventDate} | *Location:* ${brief.eventLocation}` } }, { type: "section", text: { type: "mrkdwn", text: `*Deliverables:*\n${parts}` } }, brief.asanaTaskUrl ? { type: "section", text: { type: "mrkdwn", text: `<${brief.asanaTaskUrl}|View Asana Brief>` } } : null].filter(Boolean) }),
        });
        setSt("slack", "success");
      } catch { setSt("slack", "error"); }
    }
    setPublishing(false);
  };

  const statusIcon = k => {
    const v = statuses[k];
    if (!v) return null;
    if (v === "loading") return <span className="text-indigo-400 text-xs animate-pulse">Sending...</span>;
    if (v === "success") return <span className="text-green-600 text-xs font-medium">✓ Done</span>;
    if (v === "partial") return <span className="text-yellow-600 text-xs">⚠ Partial</span>;
    if (v === "error") return <span className="text-red-500 text-xs">✗ Error</span>;
  };

  return (
    <div className="space-y-5">
      <div><h2 className="text-xl font-semibold text-gray-800">Publish</h2><p className="text-sm text-gray-500 mt-1">Push to your tools. Leave any section blank to skip it.</p></div>

      {/* Asana */}
      <div className="border border-orange-200 bg-orange-50 rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2"><span className="text-lg">📋</span><span className="font-medium text-gray-800">Asana</span><Badge color="orange">{content.asanaTasks.length} tasks</Badge></div>
          {statusIcon("asana")}
        </div>
        {[["asanaToken","Personal Access Token"],["asanaProject","Project GID (from project URL)"],["asanaContentGid","Content owner user GID"],["asanaOpsGid","Ops owner user GID"]].map(([f,p]) => (
          <input key={f} className="w-full border border-orange-200 rounded-lg p-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-300" placeholder={p} value={creds[f]} onChange={e => set(f)(e.target.value)} />
        ))}
        <p className="text-xs text-gray-500">Token: app.asana.com → My Settings → Apps → Personal Access Tokens.</p>
      </div>

      {/* HubSpot */}
      {content.emails.length > 0 && (
        <div className="border border-gray-200 bg-gray-50 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2"><span className="text-lg">✉️</span><span className="font-medium text-gray-800">HubSpot</span><Badge color="orange">3 email drafts</Badge></div>
            {statusIcon("hubspot")}
          </div>
          <input className="w-full border border-gray-200 rounded-lg p-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-300" placeholder="Private App Token (pat-...)" value={creds.hubspotKey} onChange={e => set("hubspotKey")(e.target.value)} />
          <p className="text-xs text-gray-500">Settings → Private Apps → create with content write scope.</p>
        </div>
      )}

      {/* Marketing team Slack */}
      <div className="border border-gray-200 bg-gray-50 rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2"><span className="text-lg">💬</span><span className="font-medium text-gray-800">Slack — Marketing Team</span><Badge color="gray">#event-marketing-launches</Badge></div>
          {statusIcon("slack")}
        </div>
        <input className="w-full border border-gray-200 rounded-lg p-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-300" placeholder="Marketing channel Webhook URL" value={creds.slackWebhook} onChange={e => set("slackWebhook")(e.target.value)} />
        <p className="text-xs text-gray-500">Sends campaign launch summary to #event-marketing-launches.</p>
      </div>

      {/* List review */}
      {brief.buildSalesloft && <ListReviewSection brief={brief} content={content} />}

      {/* Manual */}
      <div className="border border-purple-200 bg-purple-50 rounded-xl p-4 space-y-1">
        <div className="flex items-center gap-2"><span className="text-lg">📋</span><span className="font-medium text-gray-800">Salesloft & LinkedIn</span></div>
        <p className="text-xs text-gray-500">Go back to Review to copy cadence emails and LinkedIn posts. Salesloft doesn't support cadence creation via API; LinkedIn requires verified partner access.</p>
      </div>

      <div className="flex gap-3">
        <button onClick={onBack} className="px-4 py-2.5 rounded-xl text-sm font-medium border border-gray-200 text-gray-600 hover:bg-gray-50">← Back</button>
        <button onClick={publish} disabled={publishing || (!creds.asanaToken && !creds.hubspotKey && !creds.slackWebhook)}
          className={`flex-1 py-2.5 rounded-xl font-semibold text-sm transition-all ${!publishing && (creds.asanaToken || creds.hubspotKey || creds.slackWebhook) ? "bg-indigo-600 text-white hover:bg-indigo-700" : "bg-gray-100 text-gray-400 cursor-not-allowed"}`}>
          {publishing ? "Publishing..." : "Publish to Connected Tools"}
        </button>
      </div>
    </div>
  );
}

// ─── Root ─────────────────────────────────────────────────────────────────────
export default function App() {
  const [step, setStep] = useState("brief");
  const [brief, setBrief] = useState(DEFAULT_BRIEF);
  const [content, setContent] = useState(null);
  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-indigo-50 p-6">
      <div className="max-w-2xl mx-auto">
        <div className="mb-6"><h1 className="text-2xl font-bold text-gray-900">DebtBook Campaign Automation</h1><p className="text-sm text-gray-500 mt-1">Webinar or event — from brief to full campaign in minutes.</p></div>
        <Stepper current={step} />
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6">
          {step === "brief" && <BriefStep brief={brief} setBrief={setBrief} onNext={() => setStep("generate")} />}
          {step === "generate" && <GenerateStep brief={brief} onGenerated={c => { setContent(c); setStep("review"); }} onBack={() => setStep("brief")} />}
          {step === "review" && content && <ReviewStep content={content} setContent={setContent} brief={brief} onNext={() => setStep("publish")} onBack={() => setStep("generate")} />}
          {step === "publish" && content && <PublishStep brief={brief} content={content} onBack={() => setStep("review")} />}
        </div>
      </div>
    </div>
  );
}