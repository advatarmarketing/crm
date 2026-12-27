import { makeId, type PlannerContent } from "@/lib/planner/content";
import type { NeedAnswers } from "./needs";

/**
 * What was agreed on the kick-off, put into the content plan (0093). It only
 * fills empty places: nothing somebody already wrote is changed.
 */
const lines = (v?: string) =>
  (v ?? "")
    .split(/\n|;/)
    .map((x) => x.replace(/^[\s\-*•\d.)]+(?=\D)/, "").trim())
    .filter(Boolean);
const empty = (v: unknown) => typeof v !== "string" || !v.trim();

/** "Behind the scenes 40%", one on each line, or all on one line with commas. */
export function contentTypes(text?: string): { name: string; pct: number | null }[] {
  let list = lines(text);
  if (list.length === 1 && list[0].includes(",")) list = list[0].split(",").map((x) => x.trim()).filter(Boolean);
  return list
    .map((l) => {
      const pct = l.match(/(\d{1,3})\s*%/);
      const name = l.replace(/[\s:,\-–(]*\d{1,3}\s*%\)?\s*/g, " ").replace(/^[\s:,\-–]+|[\s:,\-–]+$/g, "").trim().slice(0, 80);
      return { name, pct: pct ? Math.min(100, Number(pct[1])) : null };
    })
    .filter((x) => x.name)
    .slice(0, 6);
}

/** The shares said on the call, or an even split when none were. */
function shares(list: { pct: number | null }[]): number[] {
  if (list.some((x) => x.pct !== null)) {
    const left = 100 - list.reduce((n, x) => n + (x.pct ?? 0), 0);
    const open = list.filter((x) => x.pct === null).length;
    return list.map((x) => x.pct ?? Math.max(0, Math.floor(left / open)));
  }
  const each = Math.floor(100 / list.length);
  return list.map((_, i) => (i ? each : 100 - each * (list.length - 1)));
}

export function fillPlan(current: PlannerContent, said: Record<string, string>, needs: NeedAnswers): { content: PlannerContent; added: string[] } {
  const c: PlannerContent = JSON.parse(JSON.stringify(current));
  const added: string[] = [];

  if (!c.overview.goals?.length && said.goal) {
    c.overview.goals = [{ id: makeId("goal"), text: said.goal + (said.goal_today ? ` (today: ${said.goal_today})` : ""), done: false }];
    if (said.glad) c.overview.goals.push({ id: makeId("goal"), text: `In a month you want to say: “${said.glad}”`, done: false });
    added.push("The goal");
  }
  if (empty(c.overview.desc) && said.customers) {
    c.overview.desc = `Who it's for: ${said.customers}`;
    added.push("Who it's for");
  }
  const types = contentTypes(said.content_types);
  if (types.length && (c.pillars.items ?? []).every((p) => empty(p.name))) {
    const pct = shares(types);
    const slots = c.pillars.items ?? [];
    c.pillars.items = types.map((t, i) => ({ ...(slots[i] ?? { id: makeId("pillar"), subtitle: "", description: "", tags: [""], color: slots[i % Math.max(1, slots.length)]?.color ?? "var(--red)" }), name: t.name, pct: pct[i] }));
    added.push("Content types and the mix");
  }
  const row = (starts: string, value?: string) => {
    const r = c.branding.rows.find((x) => x.label.toLowerCase().startsWith(starts));
    if (r && empty(r.value) && value?.trim()) {
      r.value = value.trim();
      return true;
    }
    return false;
  };
  const faces = said.camera || (needs.people?.list ?? []).map((p) => p.name.trim()).filter(Boolean).join(", ");
  if (row("faces of the brand", faces)) added.push("Who's on camera");
  const colours = row("colour palette", needs.brand?.colours?.join(", "));
  const fonts = row("fonts", needs.brand?.fonts?.join(", "));
  if (colours || fonts) added.push("Colours and fonts");

  const day = (k: string) => (/^\d{4}-\d{2}-\d{2}$/.test(k) ? new Date(`${k}T12:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short" }) : "");
  const dates = [...(needs.dates?.list ?? []).filter((d) => d.what.trim()).map((d) => ({ date: day(d.day), title: d.what.trim() })), ...lines(said.dates).map((t) => ({ date: "", title: t }))].slice(0, 15);
  if (dates.length && (c.timeline.items ?? []).every((t) => empty(t.title))) {
    c.timeline.items = dates.map((d) => ({ id: makeId("tl"), date: d.date, title: d.title.slice(0, 200), description: "", done: false, owner: "", milestone: "" }));
    added.push("Important dates");
  }
  const likes = (needs.likes?.list ?? []).filter((l) => l.url.trim());
  if (likes.length && (c.competitors.links ?? []).every((l) => empty(l.title))) {
    c.competitors.links = likes.map((l) => ({ id: makeId("link"), title: l.url.trim(), url: /^https?:\/\//i.test(l.url.trim()) ? l.url.trim() : "" }));
    added.push("Accounts they like");
  }
  return { content: c, added };
}
