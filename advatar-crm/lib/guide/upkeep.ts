import { plain } from "@/lib/plain-error";
import "server-only";
import { loadClientMeters } from "@/lib/client-work";
import { youtubeId, youtubeOn } from "@/lib/performance/youtube";
import { todayKey } from "@/lib/videos";
import { loadChoices, looksLikePhone } from "./choices";
import { checkYoutube, listDriveFolder, searchYoutube } from "./google";

/**
 * The guide's part of the morning job (0094). Every day: how far ahead each
 * client is, and new recordings in our Drive folder. On Tuesdays: check every
 * saved video still plays, then look for new ones. It stops at its own time
 * limit, so it can't hold up the rest, and nothing here ever throws.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;
const PER_STYLE = 5;

export async function saveHealth(db: Db, today = todayKey()): Promise<number> {
  const meters = await loadClientMeters(db, today);
  const rows = meters.filter((m) => !m.internal).map((m) => ({ client_id: m.clientId, day: today, health: m.meter.health, weeks: m.meter.weeksAhead }));
  if (!rows.length) return 0;
  const { error } = await db.from("client_health_days").upsert(rows, { onConflict: "client_id,day" });
  return error ? 0 : rows.length;
}

/** Matches the folder's files to our recordings by name. New ones wait for a style. */
export async function readDrive(db: Db): Promise<{ ok: boolean; note: string }> {
  const { data: p } = await db.from("guide_private").select("drive_folder, drive_mode, ignore_files").maybeSingle();
  if (!p || p.drive_mode !== "folder" || !p.drive_folder) return { ok: false, note: "Not switched on" };
  const res = await listDriveFolder(p.drive_folder);
  let note: string;
  if (!res.ok) note = res.error;
  else {
    const ignore = new Set((p.ignore_files as string[]).map((f) => f.toLowerCase()));
    const { data: had } = await db.from("recordings").select("id, filename, drive_id");
    const rows = (had ?? []) as { id: string; filename: string | null; drive_id: string | null }[];
    const ids = new Set(rows.map((r) => r.drive_id).filter(Boolean));
    let matched = 0;
    let added = 0;
    for (const f of res.data) {
      const name = f.name.toLowerCase();
      if (ignore.has(name) || ids.has(f.id)) continue;
      const row = rows.find((r) => r.filename?.toLowerCase() === name);
      if (row) {
        // One we've already linked stays as it is: somebody may have pasted a better one.
        if (row.drive_id) continue;
        const { error } = await db.from("recordings").update({ drive_id: f.id }).eq("id", row.id).is("drive_id", null);
        if (!error) matched++;
      } else {
        const { error } = await db.from("recordings").insert({ title: f.name.replace(/\.[a-z0-9]{2,4}$/i, "").slice(0, 200) || f.name, filename: f.name, drive_id: f.id, position: 900 });
        if (!error) added++;
      }
    }
    note = `${res.data.length} video${res.data.length === 1 ? "" : "s"} in the folder${matched ? `, ${matched} matched just now` : ""}${added ? `, ${added} new` : ""}`;
    if (added) await db.rpc("guide_alert", { p_key: "drive", p_title: `${added} new recording${added === 1 ? "" : "s"} in your Drive folder`, p_body: "Choose which style each one belongs to." });
  }
  await db.from("guide_private").update({ drive_ok: res.ok, drive_note: note, drive_at: new Date().toISOString() }).eq("id", true);
  return { ok: res.ok, note };
}

export async function readYoutube(db: Db, deadline: number): Promise<{ ok: boolean; note: string }> {
  const at = new Date().toISOString();
  const say = async (ok: boolean, note: string, searched = false) => {
    await db.from("guide_private").update({ youtube_ok: ok, youtube_note: note, youtube_at: at, ...(searched ? { searched_at: at } : {}) }).eq("id", true);
    return { ok, note };
  };
  const [refs, styles, levels, dead, choices] = await Promise.all([
    db.from("style_refs").select("id, style_id, youtube_id, title, status, source, position"),
    db.from("styles").select("id, title, query, example_url, example_title").eq("active", true).order("position"),
    db.from("journey_levels").select("watch"),
    db.from("guide_dead").select("youtube_id"),
    loadChoices(db),
  ]);
  if (refs.error || styles.error) return { ok: false, note: "Not set up yet" };
  if (!youtubeOn()) return say(false, "No key yet. Add YOUTUBE_API_KEY in Vercel's settings. The saved videos still show.");

  // 1. Does every saved video still play? The ones from the file first.
  const saved = ((refs.data ?? []) as Db[]).filter((r) => r.status !== "rejected").sort((a, b) => Number(b.source === "file") - Number(a.source === "file"));
  const title = new Map<string, string>();
  for (const r of saved) title.set(r.youtube_id, r.title);
  for (const s of (styles.data ?? []) as Db[]) {
    const id = youtubeId(s.example_url ?? "");
    if (id && !title.has(id)) title.set(id, s.example_title ?? s.title);
  }
  for (const l of (levels.data ?? []) as Db[]) for (const w of l.watch ?? []) if (w.youtube_id && !title.has(w.youtube_id)) title.set(w.youtube_id, w.title);
  for (const [id, c] of choices.by) if (c === "remove") title.delete(id);
  const check = await checkYoutube([...title.keys()], deadline);
  if (!check.ok) return say(false, check.error);
  const before = new Set(((dead.data ?? []) as Db[]).map((d) => d.youtube_id));
  const now = [...check.data.dead].map(([youtube_id, why]) => ({ youtube_id, why }));
  if (now.length) await db.from("guide_dead").upsert(now, { onConflict: "youtube_id" });
  const back = check.data.checked.filter((id) => before.has(id) && !check.data.dead.has(id));
  if (back.length) await db.from("guide_dead").delete().in("youtube_id", back);
  const fresh = now.filter((d) => !before.has(d.youtube_id));
  if (fresh.length) await db.rpc("guide_alert", { p_key: "dead", p_title: `${fresh.length} saved video${fresh.length === 1 ? " doesn't" : "s don't"} play any more`, p_body: `Hidden for now: ${fresh.map((d) => title.get(d.youtube_id)).join(", ")}`.slice(0, 290) });

  // 2. New ones, for the CEO to approve.
  let found = 0;
  for (const s of (styles.data ?? []) as Db[]) {
    if (!s.query?.trim()) continue;
    if (Date.now() > deadline) return say(false, `Ran out of time after ${found} new videos. It'll carry on next week.`, true);
    const res = await searchYoutube(s.query);
    if (!res.ok) return say(false, res.error, found > 0);
    const have = new Set(((refs.data ?? []) as Db[]).filter((r) => r.style_id === s.id).map((r) => r.youtube_id));
    const add = res.data.filter((v) => !have.has(v.youtube_id) && !choices.by.has(v.youtube_id) && !looksLikePhone(v.title)).slice(0, PER_STYLE);
    if (!add.length) continue;
    const { error } = await db.from("style_refs").upsert(add.map((v) => ({ ...v, style_id: s.id, status: "review", source: "search", position: 500 })), { onConflict: "style_id,youtube_id", ignoreDuplicates: true });
    if (!error) found += add.length;
  }
  if (found) await db.rpc("guide_alert", { p_key: "review", p_title: `${found} new videos to look at`, p_body: "Found for your style guides. Your team only sees the ones you keep." });
  return say(true, `Checked ${check.data.checked.length} saved videos. ${found} new to review${check.data.dead.size ? `, ${check.data.dead.size} hidden` : ""}.`, true);
}

export async function guideUpkeep(db: Db, deadline: number, now = new Date()) {
  const out: Record<string, unknown> = {};
  const safe = async (name: string, go: () => Promise<unknown>) => {
    if (Date.now() > deadline) return;
    try {
      out[name] = await go();
    } catch (e) {
      out[name] = { error: e instanceof Error ? plain(e) : "failed" };
    }
  };
  const today = todayKey(now);
  await safe("health", () => saveHealth(db, today));
  await safe("drive", () => readDrive(db));
  if (now.getUTCDay() === 2) await safe("youtube", () => readYoutube(db, deadline));
  return out;
}
