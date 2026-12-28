import "server-only";
import { clientEmails } from "@/lib/client-emails";
import { loadClientWork } from "@/lib/client-work";
import { emailIsConfigured } from "@/lib/email";
import { formatMoney } from "@/lib/format";
import { detailsIn, type MessageDraft, type SystemMessage } from "@/lib/message-format";
import { firstName } from "@/lib/names";
import { answersByField, type Answers } from "@/lib/sales/types";
import { requestOrigin } from "@/lib/proposals/origin";
import { replierOn } from "@/lib/replier-server";
import { addDays, videoLabel } from "@/lib/videos";
import { joinAnd, missingNeeds, type NeedAnswers } from "@/lib/welcome/needs";

/**
 * The message library (0089): finds a message and fills in what the CRM
 * already knows about the client. Read as the person asking, so the
 * database decides what they may see. It never guesses: anything it
 * can't find is left as a gap for the person to fill.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export const MESSAGE_COLUMNS = "id, key, stage_id, position, title, when_to_use, channel, subject, body, who, steps, ticks, many, money, other_person, active";

/** Which messages this person may send. */
export const maySend = (who: SystemMessage["who"], role: string) => (who === "ceo" ? role === "ceo" : role === "videographer" ? who === "videographer" : true);

const TZ = "Europe/London";
const dayOf = (d: Date) => d.toLocaleDateString("en-GB", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" }).replace(",", "");
const timeOf = (d: Date) =>
  d.toLocaleTimeString("en-GB", { timeZone: TZ, hour: "numeric", minute: "2-digit", hour12: true }).replace(":00", "").replace(/\s/g, "").toLowerCase();
const keyDay = (key: string) => dayOf(new Date(`${key}T12:00:00Z`));
const londonDay = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(ms));
const urlIn = (...texts: (string | null | undefined)[]) => texts.map((t) => t?.match(/https?:\/\/[^\s<>"']+/i)?.[0]).find(Boolean) ?? null;

export async function loadMessageDraft(supabase: Db, me: { id: string; role: string; name: string | null }, clientId: string, messageId: string, stepId: string | null): Promise<MessageDraft | string> {
  const [msg, client] = await Promise.all([
    supabase.from("system_messages").select(MESSAGE_COLUMNS).eq("id", messageId).maybeSingle(),
    supabase.from("clients").select("id, name, contact_name, contact_email, contact_phone, social_urls").eq("id", clientId).maybeSingle(),
  ]);
  const m = msg.data as SystemMessage | null;
  const c = client.data as Db;
  if (!m) return "That message isn’t there any more.";
  if (!c) return "You can’t open this client.";
  if (!maySend(m.who, me.role)) return m.who === "ceo" ? "Only the CEO sends this one." : "The client lead sends this one.";

  // Not the right moment for this one (0095)? Say so before they write it. Before that update, there's nothing to ask.
  const { data: no } = await supabase.rpc("message_check", { p_client: clientId, p_message: messageId, p_text: `${m.subject ?? ""} ${m.body}` });
  if (typeof no === "string") return no;

  const now = Date.now();
  const wanted = new Set(detailsIn(`${m.subject ?? ""}\n${m.body}`));
  const wants = (...keys: string[]) => keys.some((k) => wanted.has(k));
  const starts = (p: string) => [...wanted].some((k) => k.startsWith(p));
  const origin = requestOrigin();

  const [sys, settings, past, events, props, videos, report, invoice, work, mail, replier] = await Promise.all([
    supabase.from("client_systems").select("signed_on, referred_by, lead_id, videographer_id").eq("client_id", clientId).maybeSingle(),
    supabase.from("system_settings").select("day_start, day_end, days, review_link").maybeSingle(),
    supabase.from("client_messages").select("step_id, channel, body, sent_at, sent_by").eq("client_id", clientId).eq("message_id", messageId).order("sent_at", { ascending: false }).limit(20),
    starts("call_") || starts("meeting_") || starts("shoot_") || wants("first_video_by", "needed_by", "what_it_unlocks")
      ? supabase.from("schedule_events").select("starts_at, all_day, location, notes, event_categories(name)").eq("client_id", clientId).gte("starts_at", new Date(now - 14 * 86400000).toISOString()).order("starts_at").limit(100)
      : { data: [] },
    wants("proposal_link") ? supabase.from("proposals").select("code, sent_at, client_id, proposal_deals!inner(client_id)").not("sent_at", "is", null).is("superseded_by", null).or(`client_id.eq.${clientId}`).order("sent_at", { ascending: false }).limit(1) : { data: [] },
    wants("video_title", "video_link", "video_date", "post_link") || wants("posted")
      ? supabase.from("content_videos").select("id, title, pillar, publish_on, posted_at, submission_id").eq("client_id", clientId).gte("publish_on", addDays(londonDay(now), -45)).lte("publish_on", addDays(londonDay(now), 60)).order("publish_on").limit(200)
      : { data: [] },
    wants("report_month", "report_link", "win", "lesson") ? supabase.from("performance_reports").select("id, range_from, range_to, sent_at, lines:content->lines").eq("client_id", clientId).order("created_at", { ascending: false }).limit(1) : { data: [] },
    m.money && me.role === "ceo" ? supabase.from("invoices").select("number, amount, due_date, status").eq("client_id", clientId).is("paid_at", null).neq("status", "paid").not("due_date", "is", null).lt("due_date", londonDay(now)).order("due_date").limit(1) : { data: [] },
    wants("ready", "covered_until") ? loadClientWork(supabase, clientId, londonDay(now)).catch(() => null) : null,
    me.role === "videographer" || m.other_person ? { to: [] as string[], hasLogin: false } : clientEmails(clientId, c.contact_email),
    replierOn() ? supabase.rpc("can_use_replier") : { data: false },
  ]);

  const s = (sys.data ?? {}) as { signed_on?: string; referred_by?: string; lead_id?: string; videographer_id?: string };
  const pastRows = (past.data ?? []) as { step_id: string | null; channel: MessageDraft["history"][number]["channel"]; body: string; sent_at: string; sent_by: string | null }[];
  const people = [...new Set([s.lead_id, s.videographer_id, ...pastRows.map((r) => r.sent_by)].filter((x): x is string => Boolean(x)))];
  const { data: named } = people.length ? await supabase.from("profiles").select("id, full_name").in("id", people) : { data: [] };
  const nameOf = new Map(((named ?? []) as { id: string; full_name: string | null }[]).map((p) => [p.id, p.full_name?.trim() || null]));

  const values: Record<string, string> = {};
  const put = (k: string, v: string | null | undefined) => {
    // A value must never bring its own gap with it.
    if (v?.trim() && !/\{\{|\}\}/.test(v)) values[k] = v.trim();
  };
  const first = (id?: string | null) => (id && nameOf.get(id) ? firstName(nameOf.get(id)) : null);
  put("first_name", c.contact_name?.trim() ? firstName(c.contact_name) : null);
  put("business", c.name);
  put("my_name", me.name ? firstName(me.name) : null);
  put("lead_name", first(s.lead_id));
  put("videographer", first(s.videographer_id));
  put("referrer", s.referred_by);
  put("referrer_first", s.referred_by?.trim().split(/\s+/)[0]);

  const rows = (events.data ?? []) as { starts_at: string; all_day: boolean; location: string | null; notes: string | null; event_categories: { name: string } | null }[];
  const kinds: [string, RegExp][] = [["call", /^call/i], ["meeting", /^meeting/i], ["shoot", /shoot/i]];
  for (const [kind, is] of kinds) {
    const mine = rows.filter((e) => is.test(e.event_categories?.name ?? ""));
    const next = mine.find((e) => Date.parse(e.starts_at) > now - 2 * 3600000);
    if (next) {
      const at = new Date(next.starts_at);
      put(`${kind}_day`, dayOf(at));
      if (!next.all_day) put(`${kind}_time`, timeOf(at));
      put(`${kind}_link`, urlIn(next.location, next.notes));
      if (kind === "shoot") {
        if (!/https?:\/\//i.test(next.location ?? "")) put("shoot_place", next.location);
        const by = new Date(at.getTime() - 48 * 3600000);
        if (!next.all_day && by.getTime() > now) put("shoot_change_by", `${dayOf(by)} at ${timeOf(by)}`);
      }
    }
    const last = kind === "shoot" ? [...mine].reverse().find((e) => Date.parse(e.starts_at) <= now) : null;
    if (last) put("first_video_by", dayOf(new Date(Date.parse(last.starts_at) + 3 * 86400000)));
  }
  if (s.signed_on) for (const n of [3, 7, 14]) put(`day_${n}`, keyDay(addDays(s.signed_on, n)));

  if (wants("link_to_the_short_list", "missing_items", "what_it_unlocks", "what_we_need", "needed_by")) {
    // The "what we need" page (0093). Before it's switched on, these stay as gaps.
    const [row, asks] = await Promise.all([supabase.from("client_needs").select("answers").eq("client_id", clientId).maybeSingle(), supabase.rpc("needs_for", { p_client: clientId })]);
    if (!row.error && !asks.error) {
      put("link_to_the_short_list", `${origin}/app/portal/needs`);
      const missing = missingNeeds((asks.data ?? []) as string[], (row.data?.answers ?? {}) as NeedAnswers).map((n) => n.missing);
      put("missing_items", joinAnd(missing));
      // Clients from before the page existed were never asked, so nothing is "missing" for them.
      // Nothing left to send us? Then it's the videos waiting for their OK.
      const owed = row.data ? missing : [];
      const { count: waiting } = owed.length || !wants("what_we_need") ? { count: 0 } : await supabase.from("submissions").select("id", { count: "exact", head: true }).eq("client_id", clientId).eq("visibility", "team_and_client").is("client_decision", null);
      put("what_we_need", owed.length ? joinAnd(owed.slice(0, 3)) : waiting ? `your OK on ${waiting} video${waiting === 1 ? "" : "s"}` : null);
      const shoot = rows.find((e) => /shoot/i.test(e.event_categories?.name ?? "") && Date.parse(e.starts_at) > now);
      put("what_it_unlocks", shoot ? `get everything ready for your shoot on ${dayOf(new Date(shoot.starts_at))}` : "finish your content plan and book your first shoot");
      // Two days before the shoot, or by day 3, or in two days: whichever still makes sense.
      const today = londonDay(now);
      const by = [shoot ? addDays(londonDay(Date.parse(shoot.starts_at)), -2) : null, s.signed_on ? addDays(s.signed_on, 3) : null].filter((d): d is string => Boolean(d) && d! > today).sort()[0];
      put("needed_by", keyDay(by ?? addDays(today, 2)));
    }
  }

  if (wants("goal", "problem", "decision_maker", "idea")) {
    // What they told us on the call, and the first idea in their proposal (0090).
    const [calls, made] = await Promise.all([
      supabase.from("sales_calls").select("answers").eq("client_id", clientId).order("started_at", { ascending: false }).limit(6),
      wants("idea") ? supabase.from("proposals").select("content, proposal_deals!inner(client_id)").eq("proposal_deals.client_id", clientId).neq("status", "draft").order("created_at", { ascending: false }).limit(1) : { data: [] },
    ]);
    const said = answersByField((calls.data ?? []) as { answers: Answers }[]);
    // A long answer would read oddly inside a message, so the person words that one.
    // "You're right about …" is about what went wrong, which only the person sending it can word.
    const sorry = m.key === "m32" || m.key === "m33";
    for (const k of sorry ? ["goal"] : ["goal", "problem", "decision_maker"]) if (said[k] && said[k].length <= 90 && !said[k].includes("\n")) put(k, said[k].replace(/[.!]+$/, ""));
    const ideas = (made.data?.[0]?.content?.slides as { id: string; headlines?: string[] }[] | undefined)?.find((x) => x.id === "ideas");
    put("idea", ideas?.headlines?.[0]);
  }

  let proposal = ((props.data ?? []) as { code: string }[])[0];
  if (!proposal && wants("proposal_link")) {
    // Before they accept, the proposal is only tied to them through the deal.
    const { data } = await supabase.from("proposals").select("code, proposal_deals!inner(client_id)").eq("proposal_deals.client_id", clientId).not("sent_at", "is", null).is("superseded_by", null).order("sent_at", { ascending: false }).limit(1);
    proposal = ((data ?? []) as { code: string }[])[0];
  }
  if (proposal) put("proposal_link", `${origin}/proposal/${proposal.code}`);
  put("app_link", `${origin}/login`);
  put("booking_link", `${origin}/form`);
  put("review_link", settings.data?.review_link);

  const rep = ((report.data ?? []) as { id: string; range_from: string | null; range_to: string | null; sent_at: string | null; lines?: { win?: string; learned?: string; next?: string } | null }[])[0];
  // The three lines their lead wrote on the report. Our own full stop is taken off, as the message has one if it needs it.
  if (rep?.lines) {
    put("win", rep.lines.win);
    put("lesson", rep.lines.learned);
    put("next_step", rep.lines.next);
  }
  if (rep?.range_from && rep.range_to) {
    // The middle of the period, so 28 Nov to 27 Dec reads as December.
    const mid = new Date((Date.parse(rep.range_from) + Date.parse(rep.range_to)) / 2);
    put("report_month", mid.toLocaleDateString("en-GB", { timeZone: "UTC", month: "long" }));
  }
  // The client can only open a report that has been sent to them.
  if (rep?.sent_at) put("report_link", `${origin}/app/portal/reports/${rep.id}`);

  await happyValues(supabase, clientId, m.key ?? "", origin, put);

  const inv = ((invoice.data ?? []) as { number: string | null; amount: number | null; due_date: string }[])[0];
  if (inv) {
    put("invoice_number", inv.number);
    if (inv.amount != null) put("invoice_amount", formatMoney(inv.amount));
    put("invoice_date", keyDay(inv.due_date));
  }

  const vids = (videos.data ?? []) as { id: string; title: string | null; pillar: string | null; publish_on: string | null; posted_at: string | null; submission_id: string | null }[];
  if (wants("posted")) {
    const weekday = (new Date(`${londonDay(now)}T12:00:00Z`).getUTCDay() + 6) % 7;
    const monday = addDays(londonDay(now), -weekday);
    const out = vids.filter((v) => v.posted_at && londonDay(Date.parse(v.posted_at)) >= monday);
    const names = out.map((v) => v.title?.trim()).filter((t): t is string => Boolean(t));
    if (out.length) put("posted", `${out.length} video${out.length === 1 ? "" : "s"}${names.length === out.length && names.length <= 4 ? ` (${joinAnd(names)})` : ""}`);
  }
  if (work) {
    const n = work.videos.filter((v) => v.finished && !v.steps.post.done).length;
    if (n) put("ready", `${n} video${n === 1 ? "" : "s"}`);
    if (n && work.meter.finishedUntil) put("covered_until", keyDay(work.meter.finishedUntil));
  }

  return {
    message: { id: m.id, title: m.title, when_to_use: m.when_to_use, channel: m.channel, subject: m.subject, body: m.body, many: m.many, other_person: m.other_person },
    clientName: c.name?.trim() || "this client",
    phone: m.other_person ? null : c.contact_phone,
    instagram: !m.other_person && /^https:\/\/(www\.)?instagram\.com\//i.test(c.social_urls?.instagram ?? "") ? c.social_urls.instagram : null,
    emails: mail.to,
    canEmail: emailIsConfigured() && me.role !== "videographer",
    canPersonalise: Boolean(replier.data),
    values,
    videos: wants("video_title", "video_link", "video_date", "post_link") ? await videoChoices(supabase, vids, wanted, mail.hasLogin ? `${origin}/app/portal/videos` : null) : [],
    history: pastRows.map((r) => ({ at: r.sent_at, by: r.sent_by ? nameOf.get(r.sent_by) ?? null : null, channel: r.channel, body: r.body })),
    already: !m.many && pastRows.some((r) => (stepId ? r.step_id === stepId : now - Date.parse(r.sent_at) < 5 * 86400000)),
    outOfHours: outOfHours(settings.data, now),
    review: ["m34", "m35", "m36"].includes(m.key ?? ""),
  };
}

const inside = (t: string) => {
  const x = t.trim().replace(/[.!]+$/, "");
  return /^(The|Their|Our|We|A|An|Your|Film|Book|Send|Make|Post|Write|Plan|Try|Move|Add)\b/.test(x) ? x[0].toLowerCase() + x.slice(1) : x;
};

/** Happy clients (0095): what was agreed, the fix, their results and their own link.
 *  Anything that has to fit mid-sentence is left for the person to write. */
async function happyValues(supabase: Db, clientId: string, key: string, origin: string, put: (k: string, v: string | null | undefined) => void) {
  if (key === "m31") {
    const { data: calls } = await supabase.from("sales_calls").select("id").eq("client_id", clientId).eq("call", "monthly").not("finished_at", "is", null).order("finished_at", { ascending: false }).limit(1);
    if (!calls?.[0]) return;
    const { data } = await supabase.from("client_actions").select("text").eq("call_id", calls[0].id).order("due_at");
    const acts = (data ?? []) as { text: string }[];
    put("agreed", joinAnd(acts.map((a) => inside(a.text))));
  } else if (key === "m32" || key === "m33") {
    const { data } = await supabase.from("client_rescues").select("fix, fix_by").eq("client_id", clientId).is("finished_at", null).limit(1);
    const r = data?.[0] as { fix: string | null; fix_by: string | null } | undefined;
    if (r?.fix) put(key === "m32" ? "fix" : "what_changed", inside(r.fix));
    if (r?.fix_by) {
      put("date", keyDay(r.fix_by));
      put("check_date", keyDay(r.fix_by));
    }
  } else if (key === "m38") {
    const { data } = await supabase.rpc("referral_code", { p_client: clientId });
    if (typeof data === "string") put("booking_link", `${origin}/form?from=${data}`);
  } else if (key === "m40") {
    const { data } = await supabase.from("client_stories").select("content").eq("client_id", clientId).eq("kind", "renewal").maybeSingle();
    if (data?.content?.changed) put("results", inside(data.content.changed));
  }
}

/** The videos this message could be about: live ones for "it's live", otherwise ones the client can watch and hasn't had posted. */
async function videoChoices(
  supabase: Db,
  vids: { id: string; title: string | null; pillar: string | null; publish_on: string | null; posted_at: string | null; submission_id: string | null }[],
  wanted: Set<string>,
  portal: string | null
): Promise<MessageDraft["videos"]> {
  const live = wanted.has("post_link");
  const ids = vids.map((v) => v.id);
  const subs = vids.map((v) => v.submission_id).filter((x): x is string => Boolean(x));
  const [posts, uploads, versions] = await Promise.all([
    live && ids.length ? supabase.from("video_posts").select("video_id, url").in("video_id", ids).order("created_at") : { data: [] },
    !live && subs.length ? supabase.from("submissions").select("id, title, visibility, status, client_decision, current_version").in("id", subs) : { data: [] },
    !live && !portal && subs.length ? supabase.from("submission_versions").select("submission_id, version, url").in("submission_id", subs) : { data: [] },
  ]);
  const post = new Map<string, string>();
  for (const p of (posts.data ?? []) as { video_id: string; url: string }[]) if (/^https?:\/\//i.test(p.url) && !post.has(p.video_id)) post.set(p.video_id, p.url);
  const upload = new Map(((uploads.data ?? []) as Db[]).map((u) => [u.id, u]));
  const chosen = live
    ? vids.filter((v) => v.posted_at && post.has(v.id)).sort((a, b) => b.posted_at!.localeCompare(a.posted_at!))
    : vids
        .filter((v) => !v.posted_at && v.submission_id && upload.get(v.submission_id)?.visibility === "team_and_client")
        .sort((a, b) => Number(Boolean(upload.get(a.submission_id!)?.client_decision)) - Number(Boolean(upload.get(b.submission_id!)?.client_decision)));
  return chosen.slice(0, 12).map((v) => {
    const u = v.submission_id ? upload.get(v.submission_id) : null;
    const link = portal ?? ((versions.data ?? []) as Db[]).find((x) => x.submission_id === v.submission_id && x.version === u?.current_version)?.url;
    const values: Record<string, string> = {};
    const title = v.title?.trim() || u?.title?.trim();
    if (title) values.video_title = title;
    if (!live && link) values.video_link = link;
    if (v.publish_on) values.video_date = keyDay(v.publish_on);
    if (post.has(v.id)) values.post_link = post.get(v.id)!;
    return { id: v.id, label: `${videoLabel(v)}${v.publish_on ? `, ${keyDay(v.publish_on)}` : ""}`, values };
  });
}

function outOfHours(h: { day_start: string; day_end: string; days: number[] } | null, now: number): boolean {
  if (!h) return false;
  const d = new Date(now);
  const time = d.toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
  const day = new Date(`${londonDay(now)}T12:00:00Z`).getUTCDay() || 7;
  return !h.days.includes(day) || time < h.day_start.slice(0, 5) || time >= h.day_end.slice(0, 5);
}
