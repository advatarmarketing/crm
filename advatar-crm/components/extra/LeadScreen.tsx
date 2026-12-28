"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useSystem } from "@/components/system/useSystem";
import { cash, dayMonth, fillScript, londonTime, messageKey, RESULT_WORDS, stamp, waNumber, whenWords, WHY_NOT, type CallCard } from "@/lib/extra/types";
import { sourceLabel } from "@/lib/leads";
import { OfferView } from "./OfferView";

type Ask = "call_back" | "booked" | "won" | "not_for_them" | "stop" | "note";
const TALKED = ["call_back", "booked", "won", "not_for_them"];

/** One lead (0096): who they are, what they asked, what to say, and one tap for what happened. */
export function LeadScreen({ card, me, now, today, points }: { card: CallCard; me: string | null; now: number; today: string; points: string[] }) {
  const { lead, client, work, tries, offer, script } = card;
  const { call, busy, error } = useSystem();
  const [ask, setAsk] = useState<Ask | null>(null);
  const [v, setV] = useState({ day: today, time: "", value: "", existing: lead.existing_customer, why: "", note: "" });
  const booked = work?.next_how === "booked" && work.next_at ? whenWords(work.next_at, now).words : null;
  const fill = (t: string) => fillScript(t, { name: lead.name, me, client: client.name, offer, bookedFor: booked });
  const over = lead.status === "won" || lead.status === "lost";
  const stopped = Boolean(work?.stopped);
  const next = work?.next_at ? whenWords(work.next_at, now) : null;
  const toScore = tries.find((t) => t.mine && TALKED.includes(t.result) && t.score === null && now - Date.parse(t.at) < 2 * 86400000);

  const save = async (result: string, extra: Record<string, unknown> = {}) => {
    if (await call("lead_result", { p_lead: lead.id, p_result: result, p: { note: v.note, ...extra } })) {
      setAsk(null);
      setV({ day: today, time: "", value: "", existing: lead.existing_customer, why: "", note: "" });
    }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ask) return;
    if (ask === "call_back" || ask === "booked") return void save(ask, { at: londonTime(v.day, v.time) });
    if (ask === "won") return void save(ask, { value: v.value, existing: v.existing });
    if (ask === "not_for_them") return void save(ask, { why: v.why });
    return void save(ask);
  };
  const pick = (r: Ask, label: string, kind = "btn") => (
    <button type="button" className={kind} aria-pressed={ask === r} disabled={busy} onClick={() => setAsk(ask === r ? null : r)}>
      {label}
    </button>
  );

  // The message comes first when it's time to send one, and the script when it's time to call.
  const messageFirst = over || work?.next_how === "message" || !lead.phone || lead.status === "booked";
  // Nothing to send to someone we can ring and haven't yet.
  const callFirst = !over && Boolean(lead.phone) && (work?.tries ?? 0) === 0;
  const message = !stopped && !callFirst && lead.status !== "lost" && (lead.phone || lead.email) && <Message key={`${messageKey(card)}-${tries.length}`} card={card} fill={fill} over={over} busy={busy} sent={() => save("messaged")} />;

  return (
    <div className="xs">
      <section className="card card-pad-sm xs-card" aria-label="Who they are">
        <div className="xs-call-top">
          <h1 className="page-title">{lead.name ?? "No name"}</h1>
          <span className={lead.status === "won" ? "pill pill-ok" : lead.status === "lost" ? "pill" : lead.status === "booked" ? "pill pill-violet" : "pill pill-warn"}>
            {lead.status === "won" ? "Joined" : lead.status === "lost" ? lead.lost_why ?? "Not for them" : lead.status === "booked" ? "Booked" : lead.status === "contacted" ? "Working on it" : "New lead"}
          </span>
          {lead.is_test && <span className="pill">Test</span>}
        </div>
        <p className="sl-hint">
          For {client.name} · asked {stamp(lead.lead_at)} · from {sourceLabel(lead)}
        </p>
        {lead.message && <blockquote className="xs-asked">{lead.message}</blockquote>}
        {lead.extra && Object.keys(lead.extra).length > 0 && (
          <dl className="xs-extra">
            {Object.entries(lead.extra)
              .filter(([, x]) => x !== null && x !== "")
              .slice(0, 12)
              .map(([k, x]) => (
                <div key={k}>
                  <dt>{k.replace(/_/g, " ")}</dt>
                  <dd>{String(x)}</dd>
                </div>
              ))}
          </dl>
        )}
        {lead.existing_customer && <p className="access-note">Already a customer of theirs, so it doesn&rsquo;t count as our sale.</p>}
        {card.before.length > 0 && <p className="sl-hint">They&rsquo;ve asked before: {card.before.map((b) => dayMonth(b.lead_at)).join(", ")}.</p>}
        {offer?.for_children && !stopped && !over && <p className="cw-alert">This is for a child. Speak to their parent or guardian, and check that&rsquo;s who you&rsquo;re talking to first.</p>}
        {stopped ? (
          <p className="cw-alert">They asked us to stop. Don&rsquo;t call or message them.</p>
        ) : (
          <>
            {next && (
              <p className="xs-next" data-tone={next.tone}>
                <strong>Next:</strong> {work!.next_how === "booked" ? "booked in" : work!.next_how === "message" ? "send a message" : "call them"}
                {work!.tries === 0 && next.tone === "today" ? " by " : ", "}
                {next.words.replace(/^Today (?=\d)/, work!.tries === 0 ? "" : "today ").replace(/^Now/, "now").replace(/^Waiting/, "waiting")}
              </p>
            )}
            {!over && (
              <div className="sl-row">
                {lead.phone ? (
                  <a className="btn btn-primary" href={`tel:${lead.phone.replace(/[^\d+]/g, "")}`}>
                    Call {lead.phone}
                  </a>
                ) : (
                  <span className="sl-hint">No phone number, so message them.</span>
                )}
                {card.from_number && <span className="sl-hint">Call from {card.from_number}</span>}
              </div>
            )}
          </>
        )}
      </section>

      {!over && !stopped && (
        <section className="card card-pad-sm xs-card" aria-label="What happened">
          <h2 className="xs-h">What happened?</h2>
          <div className="xs-results">
            <button type="button" className="btn" disabled={busy} onClick={() => save("no_answer")}>
              No answer
            </button>
            {pick("call_back", "Call back")}
            {pick("booked", "Booked")}
            {pick("won", "Joined")}
            {pick("not_for_them", "Not for them")}
          </div>
          <div className="sl-row">
            {pick("note", "Add a note", "sy-linkbtn")}
            {pick("stop", "They asked us to stop", "sy-linkbtn")}
          </div>
          {ask && (
            <form className="xs-form" onSubmit={submit}>
              {(ask === "call_back" || ask === "booked") && (
                <div className="sl-row">
                  <input required type="date" min={today} value={v.day} aria-label="Day" onChange={(e) => setV({ ...v, day: e.target.value })} />
                  <input required type="time" value={v.time} aria-label="Time" onChange={(e) => setV({ ...v, time: e.target.value })} />
                </div>
              )}
              {ask === "won" && (
                <>
                  <label className="xs-inline">
                    What they paid, or will pay: £
                    <input required type="number" min="0" step="0.01" inputMode="decimal" value={v.value} onChange={(e) => setV({ ...v, value: e.target.value })} />
                  </label>
                  <label className="tr-check">
                    <input type="checkbox" checked={v.existing} disabled={lead.existing_customer} onChange={(e) => setV({ ...v, existing: e.target.checked })} /> <span>They were already a customer</span>
                  </label>
                </>
              )}
              {ask === "not_for_them" && (
                <select required value={v.why} aria-label="Why" onChange={(e) => setV({ ...v, why: e.target.value })}>
                  <option value="">Why?</option>
                  {WHY_NOT.map((w) => (
                    <option key={w}>{w}</option>
                  ))}
                </select>
              )}
              {ask === "stop" && <p>Nobody will contact them again. You can&rsquo;t undo this.</p>}
              <textarea rows={2} maxLength={2000} required={ask === "note"} value={v.note} aria-label="Note" placeholder={ask === "note" ? "Your note" : "A note (optional)"} onChange={(e) => setV({ ...v, note: e.target.value })} />
              <div className="sl-row">
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  {ask === "stop" ? "Yes, stop contacting them" : "Save"}
                </button>
              </div>
            </form>
          )}
        </section>
      )}
      {over && !stopped && (
        <section className="card card-pad-sm xs-card" aria-label="Finished">
          <div className="sl-row">
            <span>{lead.status === "won" ? `They joined${lead.value !== null ? `, ${cash(Number(lead.value), lead.currency)}` : ""}.` : "This one is finished."}</span>
            <button type="button" className="sy-linkbtn" disabled={busy} onClick={() => call("lead_again", { p_lead: lead.id })}>
              Open it again
            </button>
          </div>
        </section>
      )}
      {error && <p className="cw-alert" role="alert">{error}</p>}

      {toScore && points.length === 10 && <ScoreYourself key={toScore.id} tryId={toScore.id} points={points} />}

      {messageFirst && message}

      {!over && !stopped && script.some((s) => s.kind === "part") && (
        <section className="card card-pad-sm xs-card" aria-label="The script">
          <h2 className="xs-h">What to say</h2>
          <ol className="xs-parts">
            {script
              .filter((s) => s.kind === "part")
              .map((s, i) => (
                <li key={s.id}>
                  <div className="xs-part-top">
                    <strong>
                      {i + 1}. {s.title}
                    </strong>
                    {s.minutes && <span className="sl-hint">{s.minutes} min</span>}
                  </div>
                  <p className="xs-say">{fill(s.say)}</p>
                  {s.tip && <p className="sl-hint">{fill(s.tip)}</p>}
                </li>
              ))}
          </ol>
        </section>
      )}
      {!messageFirst && message}
      {offer && !stopped && (
        <details className="card card-pad-sm xs-card" open={!over}>
          <summary>The offer, and answers to their questions</summary>
          <OfferView offer={offer} />
        </details>
      )}

      {tries.length > 0 && (
        <section className="card card-pad-sm xs-card" aria-label="What's been tried">
          <h2 className="xs-h">What&rsquo;s been tried</h2>
          <ul className="xs-tries">
            {tries.map((t) => (
              <li key={t.id}>
                <strong>{RESULT_WORDS[t.result] ?? t.result}</strong>
                {t.for_when && ` for ${stamp(t.for_when)}`}
                <span className="sl-hint">
                  {stamp(t.at)}, {t.who}
                  {t.score !== null && `, scored ${t.score} out of 10`}
                </span>
                {t.note && <p>{t.note}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
      <Link href={`/app/calls?client=${client.id}`} className="back-link">
        ← Back to the list
      </Link>
    </div>
  );
}

/** The right message for where they are, ready to change and send from the business phone. Nothing sends itself. */
function Message({ card, fill, over, busy, sent }: { card: CallCard; fill: (t: string) => string; over: boolean; busy: boolean; sent: () => void }) {
  const list = card.script.filter((s) => s.kind === "message");
  const [key, setKey] = useState(list.some((m) => m.key === messageKey(card)) ? messageKey(card) : list[0]?.key ?? "");
  const [text, setText] = useState(() => fill(list.find((m) => m.key === key)?.say ?? ""));
  const [copied, setCopied] = useState(false);
  if (!list.length) return null;
  const wa = waNumber(card.lead.phone);
  const gaps = text.match(/\[[^\]]+\]/g);
  return (
    <section className="card card-pad-sm xs-card" aria-label="A message to send">
      <h2 className="xs-h">A message to send</h2>
      <div className="xs-form">
        <select
          value={key}
          aria-label="Which message"
          onChange={(e) => {
            setKey(e.target.value);
            setText(fill(list.find((m) => m.key === e.target.value)?.say ?? ""));
          }}
        >
          {list.map((m) => (
            <option key={m.key} value={m.key}>
              {m.title}
            </option>
          ))}
        </select>
        <textarea rows={5} value={text} aria-label="The message" onChange={(e) => (setCopied(false), setText(e.target.value))} />
        {gaps && <p className="sy-error">Fill in {gaps.join(", ")} first.</p>}
        <div className="sl-row">
          {wa && (
            <a className="btn" aria-disabled={gaps ? true : undefined} href={gaps ? undefined : `https://wa.me/${wa}?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">
              WhatsApp
            </a>
          )}
          {card.lead.phone && (
            <a className="btn" aria-disabled={gaps ? true : undefined} href={gaps ? undefined : `sms:${card.lead.phone.replace(/[^\d+]/g, "")}?&body=${encodeURIComponent(text)}`}>
              Text
            </a>
          )}
          {card.lead.email && (
            <a className="btn" aria-disabled={gaps ? true : undefined} href={gaps ? undefined : `mailto:${card.lead.email}?subject=${encodeURIComponent(card.client.name)}&body=${encodeURIComponent(text)}`}>
              Email
            </a>
          )}
          <button type="button" className="sy-linkbtn" onClick={() => navigator.clipboard?.writeText(text).then(() => setCopied(true))}>
            {copied ? "Copied ✓" : "Copy"}
          </button>
          {!over && (
            <button type="button" className="btn btn-primary" disabled={busy || Boolean(gaps)} onClick={sent}>
              I&rsquo;ve sent it
            </button>
          )}
        </div>
        <p className="sl-hint">Send it from the business number{card.from_number ? `, ${card.from_number}` : ""}.</p>
      </div>
    </section>
  );
}

function ScoreYourself({ tryId, points }: { tryId: string; points: string[] }) {
  const [got, setGot] = useState<boolean[]>(points.map(() => false));
  const { call, busy, error } = useSystem();
  return (
    <details className="card card-pad-sm xs-card">
      <summary>Score that call: tick what you did</summary>
      <div className="xs-form">
        {points.map((p, i) => (
          <label key={p} className="tr-check">
            <input type="checkbox" checked={got[i]} onChange={(e) => setGot(got.map((g, n) => (n === i ? e.target.checked : g)))} /> <span>{p}</span>
          </label>
        ))}
        <div className="sl-row">
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => call("lead_score", { p_try: tryId, p_got: got })}>
            Save {got.filter(Boolean).length} out of 10
          </button>
        </div>
        {error && <p className="sy-error" role="alert">{error}</p>}
      </div>
    </details>
  );
}
