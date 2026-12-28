"use client";

import { plain } from "@/lib/plain-error";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { saveMyLoginAction } from "@/app/app/portal/needs/actions";
import { createClient } from "@/lib/supabase/client";
import { hasNeed, needsFor, type NeedAnswers, type NeedKey } from "@/lib/welcome/needs";

/**
 * The "what we need" page (0093). One list, about 10 minutes. Everything
 * saves by itself, so they can stop and come back. The client fills it in, or
 * their client lead does it with them on a call.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rpc = async (fn: string, args: Record<string, unknown>): Promise<{ error: { message: string } | null }> => {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return await (createClient() as any).rpc(fn, args);
  } catch {
    return { error: { message: "Failed to fetch" } };
  }
};
const PLATFORMS = ["Instagram", "TikTok", "Facebook", "YouTube", "LinkedIn", "X", "Snapchat", "Pinterest", "Google Business"];
const words = (v: string) =>
  v
    .split(/[,\n]/)
    .map((x) => x.trim())
    .filter(Boolean);
/** Rows with nothing in them don't count, but one empty one is always there to type in. */
const rows = <T,>(list: T[] | undefined, blank: T, min = 1): T[] => (list && list.length >= min ? list : [...(list ?? []), ...Array.from({ length: min - (list?.length ?? 0) }, () => blank)]);

export function NeedsForm({ clientId, services, initial, finished, team, leadName, back }: { clientId: string; services: string[]; initial: NeedAnswers; finished: boolean; team: boolean; leadName: string | null; back: string }) {
  const asked = useMemo(() => needsFor(services), [services]);
  const [a, setA] = useState<NeedAnswers>(initial);
  const [status, setStatus] = useState<"" | "saving" | "saved" | "retry">("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const missing = asked.filter((n) => !hasNeed(n.key, a));

  const waiting = useRef(new Map<NeedKey, unknown>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sending = useRef<Promise<boolean> | null>(null);
  const flush = useCallback((): Promise<boolean> => {
    if (timer.current) clearTimeout(timer.current);
    if (sending.current) return sending.current.then((ok) => (ok && waiting.current.size ? flush() : ok));
    if (!waiting.current.size) return Promise.resolve(true);
    const go = async () => {
      setStatus("saving");
      for (const [k, v] of [...waiting.current]) {
        const r = await rpc("needs_save", { p_client: clientId, p_key: k, p_value: v });
        if (r.error) {
          const lost = /fetch|network|load failed/i.test(r.error.message);
          setStatus("retry");
          setError(lost ? null : plain(r.error));
          if (lost) timer.current = setTimeout(() => void flush(), 3000);
          return false;
        }
        if (waiting.current.get(k) === v) waiting.current.delete(k);
      }
      setError(null);
      setStatus(waiting.current.size ? "saving" : "saved");
      return true;
    };
    sending.current = go().finally(() => {
      sending.current = null;
    });
    return sending.current.then((ok) => (ok && waiting.current.size ? flush() : ok));
  }, [clientId]);
  useEffect(() => {
    const hide = () => {
      if (document.visibilityState === "hidden") void flush();
    };
    const leave = (e: BeforeUnloadEvent) => {
      if (waiting.current.size) e.preventDefault();
    };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("beforeunload", leave);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("beforeunload", leave);
      void flush();
    };
  }, [flush]);

  function set<K extends NeedKey>(key: K, patch: Partial<NonNullable<NeedAnswers[K]>>) {
    const next = { ...(a[key] ?? {}), ...patch } as NonNullable<NeedAnswers[K]>;
    // Filling something in means it's no longer "I don't have one".
    if (!("none" in patch) && next.none) next.none = false;
    setA((x) => ({ ...x, [key]: next }));
    waiting.current.set(key, next);
    setStatus("saving");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 700);
  }

  async function finish() {
    setBusy(true);
    setError(null);
    if (!(await flush())) {
      setBusy(false);
      return setError("The last answers haven't saved yet. Check your internet and press it again.");
    }
    // An empty list can still be sent: they've told us they can't do it alone.
    const r = await rpc("needs_finish", { p_client: clientId, p_missing: missing.length });
    setBusy(false);
    if (r.error) return setError(plain(r.error));
    setDone(true);
    window.scrollTo({ top: 0 });
  }

  if (done)
    return (
      <div className="wn-done">
        <h1 className="page-title page-title-accent">{missing.length ? "Thank you, that's a great start" : "That's everything, thank you"}</h1>
        <p className="sl-lead">
          {team
            ? "Saved. It's on their Steps tab."
            : missing.length
              ? `Still to come: ${missing.map((n) => n.title.toLowerCase()).join(", ")}. Come back any time, or ${leadName ?? "we"}${leadName ? " will" : "'ll"} ring and do it with you.`
              : `${leadName ?? "Your client lead"} has been told and will take it from here.`}
        </p>
        <div className="sl-row">
          <Link className="btn btn-primary" href={back}>
            {team ? "Back to their steps" : "Go to your home page"}
          </Link>
          {missing.length > 0 && (
            <button type="button" className="btn" onClick={() => setDone(false)}>
              Keep going
            </button>
          )}
        </div>
      </div>
    );

  const people = rows(a.people?.list, { name: "", child: false });
  const likes = rows(a.likes?.list, { url: "", why: "" }, 3);
  const dates = rows(a.dates?.list, { day: "", what: "" });
  const at = <T,>(list: T[], i: number, patch: Partial<T>) => list.map((x, j) => (j === i ? { ...x, ...patch } : x));

  const body: Record<NeedKey, React.ReactNode> = {
    brand: (
      <>
        <LogoUpload clientId={clientId} has={Boolean(a.brand?.logo)} onDone={() => set("brand", { logo: true })} />
        <Field label="Your colours" hint="Names or codes, with commas between them.">
          <input defaultValue={a.brand?.colours?.join(", ")} maxLength={400} placeholder="Navy, #f5c518" onChange={(e) => set("brand", { colours: words(e.target.value).slice(0, 12) })} />
        </Field>
        <Field label="Your fonts, if you know them">
          <input defaultValue={a.brand?.fonts?.join(", ")} maxLength={400} onChange={(e) => set("brand", { fonts: words(e.target.value).slice(0, 12) })} />
        </Field>
      </>
    ),
    logins: (
      <Logins
        team={team}
        clientId={clientId}
        list={a.logins?.list ?? []}
        onChange={(list) => {
          set("logins", { list });
        }}
      />
    ),
    people: (
      <>
        {people.map((p, i) => (
          <div className="wn-pair" key={i}>
            <Field label={i ? `Person ${i + 1}` : "Their name"}>
              <input value={p.name} maxLength={120} onChange={(e) => set("people", { list: at(people, i, { name: e.target.value }) })} />
            </Field>
            <label className="sy-check">
              <input type="checkbox" checked={Boolean(p.child)} onChange={(e) => set("people", { list: at(people, i, { child: e.target.checked }) })} />
              Under 18
            </label>
          </div>
        ))}
        {people.some((p) => p.child) && <p className="sl-hint">We&rsquo;ll ask their parent or guardian before we film them.</p>}
        {people.length < 10 && people[people.length - 1].name.trim() && (
          <button type="button" className="sy-linkbtn" onClick={() => set("people", { list: [...people, { name: "", child: false }] })}>
            + Add another person
          </button>
        )}
        <Field label="Best phone number on the day">
          <input type="tel" autoComplete="tel" value={a.people?.phone ?? ""} maxLength={40} onChange={(e) => set("people", { phone: e.target.value })} />
        </Field>
      </>
    ),
    likes: (
      <>
        {likes.map((l, i) => (
          <div className="wn-two" key={i}>
            <Field label={`Account ${i + 1}`}>
              <input value={l.url} maxLength={300} placeholder="@name or a link" onChange={(e) => set("likes", { list: at(likes, i, { url: e.target.value }) })} />
            </Field>
            <Field label="What you like about it">
              <input value={l.why} maxLength={300} onChange={(e) => set("likes", { list: at(likes, i, { why: e.target.value }) })} />
            </Field>
          </div>
        ))}
      </>
    ),
    never: (
      <Field label="Write anything that comes to mind">
        <textarea rows={3} value={a.never?.text ?? ""} maxLength={2000} onChange={(e) => set("never", { text: e.target.value })} />
      </Field>
    ),
    dates: (
      <>
        {dates.map((d, i) => (
          <div className="wn-two" key={i}>
            <Field label="Date">
              <input type="date" value={d.day} onChange={(e) => set("dates", { list: at(dates, i, { day: e.target.value }) })} />
            </Field>
            <Field label="What's happening">
              <input value={d.what} maxLength={300} onChange={(e) => set("dates", { list: at(dates, i, { what: e.target.value }) })} />
            </Field>
          </div>
        ))}
        {dates.length < 12 && dates[dates.length - 1].what.trim() && (
          <button type="button" className="sy-linkbtn" onClick={() => set("dates", { list: [...dates, { day: "", what: "" }] })}>
            + Add another date
          </button>
        )}
      </>
    ),
    offers: (
      <>
        <Field label="Your best offers">
          <textarea rows={2} value={a.offers?.offers ?? ""} maxLength={2000} onChange={(e) => set("offers", { offers: e.target.value })} />
        </Field>
        <Field label="Questions people always ask you">
          <textarea rows={3} value={a.offers?.questions ?? ""} maxLength={3000} onChange={(e) => set("offers", { questions: e.target.value })} />
        </Field>
      </>
    ),
    footage: (
      <>
        <Field label="Links to them, one on each line" hint="Google Drive, Dropbox or iCloud. Make sure anyone with the link can open it.">
          <textarea rows={2} defaultValue={a.footage?.links?.join("\n")} maxLength={3000} onChange={(e) => set("footage", { links: e.target.value.split(/\s+/).filter((x) => /^https?:\/\/\S+\.\S+/i.test(x)).slice(0, 20) })} />
        </Field>
        {!team && (
          <p className="sl-hint">
            Just a few files? <Link href="/app/portal/uploads?section=raw_footage">Add them in Files</Link>, then tick below.
          </p>
        )}
        <label className="sy-check">
          <input type="checkbox" checked={Boolean(a.footage?.files)} onChange={(e) => set("footage", { files: e.target.checked ? 1 : 0 })} />
          {team ? "They've added files" : "I've added them in Files"}
        </label>
      </>
    ),
    ads: (
      <>
        <ol className="wn-how">
          <li>Open Meta Business Suite, then Settings, then People or Partners.</li>
          <li>Add us with access to your ad account. {leadName ?? "Your client lead"} will send you the exact address to add.</li>
          <li>Under Billing, add your own card. We never see it.</li>
        </ol>
        <Field label="Name of your ad account">
          <input value={a.ads?.name ?? ""} maxLength={200} onChange={(e) => set("ads", { name: e.target.value })} />
        </Field>
        <label className="sy-check">
          <input type="checkbox" checked={Boolean(a.ads?.given)} onChange={(e) => set("ads", { given: e.target.checked })} />
          {team ? "They've added us, and their own card is on it" : "I've added you, and my own card is on it"}
        </label>
      </>
    ),
  };

  return (
    <div className="wn">
      <h1 className="page-title page-title-accent">What we need</h1>
      <p className="sl-lead">
        {team ? "Fill it in with them. Everything saves as you type." : "About 10 minutes. Everything saves as you go, so you can stop and come back."}
        {finished && !team ? " You've already sent this. Change anything you like." : ""}
      </p>
      <div className="wn-progress" role="status">
        <span className="cw-meter-bar" aria-hidden>
          <span style={{ width: `${Math.round(((asked.length - missing.length) / asked.length) * 100)}%` }} />
        </span>
        {asked.length - missing.length} of {asked.length} done
      </div>
      {asked.map((n, i) => {
        const ok = hasNeed(n.key, a);
        return (
          <section key={n.key} className="card card-pad wn-card" data-done={ok || undefined} aria-labelledby={`need-${n.key}`}>
            <h2 id={`need-${n.key}`} className="cw-h">
              <span className="sy-num" aria-hidden>
                {ok ? "✓" : i + 1}
              </span>
              {n.title}
              {ok && <span className="sr-only"> (done)</span>}
            </h2>
            <p className="cw-sub">{n.why}</p>
            {!a[n.key]?.none && <div className="wn-fields">{body[n.key]}</div>}
            {n.none && (
              <label className="sy-check wn-none">
                <input
                  type="checkbox"
                  checked={Boolean(a[n.key]?.none)}
                  onChange={(e) => {
                    set(n.key, { none: e.target.checked } as never);
                  }}
                />
                {n.none}
              </label>
            )}
          </section>
        );
      })}
      {error && (
        <p className="sy-error" role="alert">
          {error}
        </p>
      )}
      <div className="sl-bar wn-bar">
        <span className="sl-status" role="status" data-bad={status === "retry" || undefined}>
          {status === "saving" ? "Saving…" : status === "saved" ? "Saved" : status === "retry" ? "Not saved yet, trying again" : ""}
        </span>
        <button type="button" className="btn btn-primary" onClick={finish} disabled={busy}>
          {busy ? "Sending…" : team ? "Done" : "Send it to us"}
        </button>
      </div>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="wn-field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

const MAX = 10 * 1024 * 1024;

/** Their logo goes into their files, where the team already looks. */
function LogoUpload({ clientId, has, onDone }: { clientId: string; has: boolean; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function add(files: FileList | null) {
    const list = [...(files ?? [])].slice(0, 5);
    if (!list.length) return;
    setBusy(true);
    setError(null);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const db = createClient() as any;
    try {
      const uid = (await db.auth.getUser()).data.user?.id;
      for (const file of list) {
        if (file.size > MAX) throw new Error("That file is over 10 MB. Try a smaller one.");
        const path = `${clientId}/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]+/g, "-").slice(-80)}`;
        const type = file.type || "application/octet-stream";
        const up = await db.storage.from("upload-assets").upload(path, file, { cacheControl: "3600", upsert: false, contentType: type });
        if (up.error) throw new Error("That didn't upload. Check your internet and try again.");
        const { error: e } = await db.from("client_assets").insert({ client_id: clientId, kind: "file", title: `Logo: ${file.name}`.slice(0, 200), storage_path: path, mime_type: type, size_bytes: file.size, section: "assets", notes: "Logo", visibility: "team_and_client", uploaded_by: uid });
        if (e) {
          await db.storage.from("upload-assets").remove([path]);
          throw new Error("That didn't save. Try again in a moment.");
        }
      }
      onDone();
    } catch (e) {
      setError(e instanceof Error ? plain(e) : "That didn't upload.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="wn-field">
      <span id="logo-label">Your logo</span>
      <div className="sl-row">
        <label className="btn wn-file" data-busy={busy || undefined}>
          {busy ? "Adding…" : has ? "Add another file" : "Choose the file"}
          <input type="file" className="sr-only" aria-labelledby="logo-label" accept="image/*,.pdf,.ai,.eps,.svg,.zip" multiple disabled={busy} onChange={(e) => void add(e.target.files).finally(() => (e.target.value = ""))} />
        </label>
        {has && !busy && <span className="wn-ok">✓ We have it</span>}
      </div>
      {error && (
        <p className="sy-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

type Login = NonNullable<NonNullable<NeedAnswers["logins"]>["list"]>[number];

function Logins({ team, clientId, list, onChange }: { team: boolean; clientId: string; list: Login[]; onChange: (l: Login[]) => void }) {
  const [platform, setPlatform] = useState(PLATFORMS[0]);
  const [how, setHow] = useState<"login" | "access">("login");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add() {
    if (busy) return;
    setBusy(true);
    setError(null);
    if (how === "login" && !team) {
      const r = await saveMyLoginAction({ platform, username: name, password }).catch(() => ({ error: "No connection. Check your internet and try again." }));
      if (r.error) {
        setBusy(false);
        return setError(r.error);
      }
    }
    setBusy(false);
    onChange([...list.filter((l) => !(l.platform === platform && l.name.toLowerCase() === name.trim().toLowerCase())), { platform, name: name.trim(), how }]);
    setName("");
    setPassword("");
    const next = PLATFORMS.find((p) => p !== platform && !list.some((l) => l.platform === p));
    if (next) setPlatform(next);
  }

  return (
    <>
      {list.length > 0 && (
        <ul className="wn-list">
          {list.map((l) => (
            <li key={l.platform + l.name}>
              <span>
                ✓ {l.platform}
                {l.name ? ` (${l.name})` : ""}: {l.how === "login" ? "saved and locked" : "you're adding us"}
              </span>
              {l.how === "access" && (
                <button type="button" className="sy-linkbtn" onClick={() => onChange(list.filter((x) => x !== l))} aria-label={`Take off ${l.platform}`}>
                  Take off
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {team && (
        <p className="sl-hint">
          Never take a password by message. Save it on their <Link href={`/app/clients/${clientId}?tab=passwords`}>Passwords tab</Link>, then add it here.
        </p>
      )}
      <div className="wn-two">
        <Field label="Which one">
          <select value={platform} onChange={(e) => setPlatform(e.target.value)}>
            {PLATFORMS.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </Field>
        <Field label="How">
          <select value={how} onChange={(e) => setHow(e.target.value as "login" | "access")}>
            <option value="login">{team ? "They gave us the login" : "Give you the login"}</option>
            <option value="access">{team ? "They'll add us as a manager" : "Add you as a manager instead"}</option>
          </select>
        </Field>
      </div>
      <div className="wn-two">
        <Field label={how === "login" ? "Username or email" : "Your account name"}>
          <input value={name} maxLength={200} autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={(e) => setName(e.target.value)} />
        </Field>
        {how === "login" && !team && (
          <Field label="Password">
            <input type="password" value={password} maxLength={500} autoComplete="new-password" onChange={(e) => setPassword(e.target.value)} />
          </Field>
        )}
      </div>
      <button type="button" className="btn" disabled={busy || !name.trim() || (how === "login" && !team && !password)} onClick={add}>
        {busy ? "Saving…" : how === "login" ? "Save this login" : "Add it"}
      </button>
      {!team && how === "login" && <p className="sl-hint">It&rsquo;s locked before it&rsquo;s saved, and only the people working on your account can open it. Please don&rsquo;t send passwords by message.</p>}
      {error && (
        <p className="sy-error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
