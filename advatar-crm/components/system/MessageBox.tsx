"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { emailMessageAction, messageDraftAction, messageSentAction, personaliseAction, type Personal } from "@/app/app/system/message-actions";
import { NotIncludedBox } from "@/components/replier/ReplyChecks";
import { detailLabel, detailsIn, fillIn, isReady, leaveOut, MSG_CHANNELS, pieces, reviewWordsOk, whatsappLink, whatsappNumber, type MessageDraft, type MsgChannel } from "@/lib/message-format";
import { shortDate } from "@/lib/system-format";

/**
 * One message, ready to send (0089): filled in from the CRM, with any gap
 * highlighted and asked for first. Copy, WhatsApp or email it, then say
 * whether it was sent. Nothing goes out by itself.
 */
export function MessageBox({ clientId, messageId, stepId, given, onClose }: { clientId: string; messageId: string; stepId: string | null; /** Details already known, like what changed (0098). */ given?: Record<string, string>; onClose: () => void }) {
  const router = useRouter();
  const [draft, setDraft] = useState<MessageDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [typed, setTyped] = useState<Record<string, string>>({});
  /** The gaps asked for, kept in place while they're being typed. */
  const [asked, setAsked] = useState<string[]>([]);
  const [video, setVideo] = useState("");
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState<MsgChannel | null>(null);
  const [emailing, setEmailing] = useState(false);
  const [to, setTo] = useState("");
  const [again, setAgain] = useState(false);
  const [busy, setBusy] = useState<"sent" | "email" | "personal" | null>(null);
  const [personal, setPersonal] = useState<Personal | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const gaps = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let off = false;
    messageDraftAction(clientId, messageId, stepId)
      .catch(() => ({ error: "No connection. Check your internet and try again.", draft: undefined }))
      .then((r) => {
        if (off) return;
        if (!r.draft) return setError(r.error ?? "That message couldn't be opened.");
        const d = r.draft;
        const v = d.videos[0]?.id ?? "";
        const values: Record<string, string> = { ...d.values, ...(d.videos[0]?.values ?? {}), ...given };
        if (given) setTyped(given);
        const all = `${d.message.subject ?? ""}\n${d.message.body}`;
        setDraft(d);
        setSubject(d.message.subject ?? "");
        setBody(d.message.body);
        setVideo(v);
        setTo(d.emails.join(", "));
        setAsked(detailsIn(all).filter((k) => !values[k]));
      });
    return () => {
      off = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId, messageId, stepId]);

  const values = useMemo(() => {
    const typedIn = Object.fromEntries(Object.entries(typed).filter(([, v]) => v.trim() && !/\{\{|\}\}/.test(v)));
    return { ...(draft?.values ?? {}), ...(draft?.videos.find((v) => v.id === video)?.values ?? {}), ...typedIn };
  }, [draft, video, typed]);

  if (error && !draft)
    return (
      <div className="msg">
        <p className="sy-error" role="alert">
          {error}
        </p>
        <button type="button" className="sy-linkbtn" onClick={onClose}>
          Close
        </button>
      </div>
    );
  if (!draft) return <p className="msg cw-empty">Getting the message ready…</p>;

  const m = draft.message;
  const finalBody = fillIn(body, values);
  const finalSubject = fillIn(subject, values);
  const email = m.channel === "email";
  const missing = detailsIn(`${email || emailing ? finalSubject : ""}\n${finalBody}`);
  const ready = isReady(finalBody) && !missing.length;
  const inText = detailsIn(`${subject}\n${body}`);
  // Gaps still in the words, including any that appeared after an edit.
  const fields = [...asked.filter((k) => inText.includes(k)), ...missing.filter((k) => !asked.includes(k))];
  const same = draft.history.find((h) => h.body.trim() === finalBody.trim());
  const warn = draft.already ? draft.history[0] : same;
  const last = draft.history[0];
  const wa = whatsappNumber(draft.phone);

  function pickVideo(id: string) {
    setVideo(id);
    const v = { ...draft!.values, ...(draft!.videos.find((x) => x.id === id)?.values ?? {}) };
    setAsked(detailsIn(`${subject}\n${body}`).filter((k) => !v[k]));
  }

  /** Stops here, and points at what's missing, until it's safe to send. */
  function blocked(): boolean {
    setError(null);
    if (!ready) {
      setEditing(false);
      setError(missing.length ? `Fill in the ${missing.length === 1 ? "highlighted detail" : `${missing.length} highlighted details`} first.` : "The message is empty.");
      const el = gaps.current?.querySelector<HTMLInputElement>('input[data-empty="true"]');
      el?.focus();
      return true;
    }
    if (draft!.review && !reviewWordsOk(`${finalSubject} ${finalBody}`)) {
      setError("A review message can't offer anything or ask for 5 stars. Google removes reviews for that.");
      return true;
    }
    if (warn && !again) {
      setError("This already went out. Tick “Send it again anyway” if you mean to.");
      return true;
    }
    return false;
  }

  async function copy() {
    if (blocked()) return;
    try {
      await navigator.clipboard.writeText(email ? `${finalSubject}\n\n${finalBody}` : finalBody);
      setAsking(email ? "email" : m.channel);
    } catch {
      const el = text.current;
      if (el) getSelection()?.selectAllChildren(el);
      setError("Your browser stopped the copy. The message is selected: press Copy yourself.");
      setAsking(m.channel);
    }
  }

  function openWhatsApp() {
    if (blocked()) return;
    window.open(whatsappLink(draft!.phone, finalBody), "_blank", "noopener");
    setAsking("whatsapp");
  }

  async function sent(channel: MsgChannel) {
    setBusy("sent");
    setError(null);
    const r = await messageSentAction({ clientId, messageId, stepId, channel, subject: channel === "email" ? finalSubject : null, body: finalBody }).catch(() => ({ error: "No connection. Check your internet and try again." }));
    setBusy(null);
    if (r.error) return setError(r.error);
    setDone("Saved. It's on their timeline.");
    router.refresh();
  }

  async function sendEmail() {
    if (blocked()) return;
    setBusy("email");
    const r = await emailMessageAction({ clientId, messageId, stepId, channel: "email", subject: finalSubject, body: finalBody, to }).catch(() => ({ error: "No connection. Check whether it was sent before trying again.", sentTo: undefined, note: undefined }));
    setBusy(null);
    if (r.error) return setError(r.error);
    setDone(r.note ?? `Sent to ${r.sentTo}.`);
    router.refresh();
  }

  async function makePersonal() {
    if (!ready) return void blocked();
    setBusy("personal");
    setError(null);
    setPersonal(null);
    const r = await personaliseAction({ clientId, channel: m.channel, subject: email ? finalSubject : null, body: finalBody }).catch(() => ({ error: "It took too long. Try again.", result: undefined }));
    setBusy(null);
    if (!r.result) return setError(r.error);
    setPersonal(r.result);
  }

  if (done)
    return (
      <div className="msg" data-testid="message-box">
        <p className="rn-ok" role="status">
          ✓ {done}
        </p>
        <button type="button" className="sy-linkbtn" onClick={onClose}>
          Close
        </button>
      </div>
    );

  return (
    <div className="msg" data-testid="message-box">
      <div className="msg-head">
        <div>
          <strong>{m.title}</strong>
          <span>{MSG_CHANNELS[m.channel]}</span>
        </div>
        <button type="button" className="sy-linkbtn" onClick={onClose}>
          Close
        </button>
      </div>
      {m.when_to_use && <p className="msg-when">{m.when_to_use}</p>}
      {draft.outOfHours && <p className="msg-when">It&rsquo;s outside working hours. Send it next morning, unless a post is wrong or it&rsquo;s a live event.</p>}
      {m.other_person && <p className="msg-when">This one goes to someone else, not {draft.clientName}. Check who you&rsquo;re sending it to.</p>}
      {warn ? (
        <div className="msg-warn" role="alert">
          <p>
            <strong>Already sent</strong> on {shortDate(warn.at)}
            {warn.by ? ` by ${warn.by}` : ""}.
          </p>
          <label className="sy-check">
            <input
              type="checkbox"
              checked={again}
              onChange={(e) => {
                setAgain(e.target.checked);
                setError(null);
              }}
            />
            <span>Send it again anyway</span>
          </label>
        </div>
      ) : (
        last && (
          <p className="msg-when">
            Last sent {shortDate(last.at)}
            {last.by ? ` by ${last.by}` : ""}.
          </p>
        )
      )}

      {draft.videos.length > 1 && (
        <label className="msg-field">
          <span>Which video?</span>
          <select value={video} onChange={(e) => pickVideo(e.target.value)}>
            {draft.videos.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>
        </label>
      )}

      {fields.length > 0 && !editing && (
        <div className="msg-gaps" ref={gaps}>
          {fields.map((k) => (
            <div key={k} className="msg-field" data-missing={!values[k] || undefined}>
              <label htmlFor={`d-${messageId}-${stepId ?? "x"}-${k}`}>{detailLabel(k)}</label>
              <input
                id={`d-${messageId}-${stepId ?? "x"}-${k}`}
                data-empty={!typed[k]?.trim()}
                value={typed[k] ?? ""}
                maxLength={1000}
                onChange={(e) => {
                  setTyped({ ...typed, [k]: e.target.value });
                  if (!asked.includes(k)) setAsked([...asked, k]);
                  setError(null);
                }}
              />
              <button
                type="button"
                className="sy-linkbtn"
                onClick={() => {
                  setBody(leaveOut(body, k));
                  setSubject(leaveOut(subject, k));
                  setError(null);
                }}
              >
                Leave this part out
              </button>
            </div>
          ))}
        </div>
      )}

      {editing ? (
        <div className="msg-edit">
          {email && <input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} aria-label="Subject" />}
          <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={Math.min(16, body.split("\n").length + 5)} maxLength={5000} aria-label="The message" />
        </div>
      ) : (
        <div className="msg-text" ref={text} data-testid="message-text">
          {email && (
            <p className="msg-subject">
              <Words text={finalSubject} />
            </p>
          )}
          <Words text={finalBody} />
        </div>
      )}

      {personal && (
        <div className="msg-personal">
          {personal.needsCeo && (
            <p className="msg-warn">
              <strong>Ask the CEO first:</strong> {personal.needsCeo}
            </p>
          )}
          <NotIncludedBox items={personal.notIncluded} />
          {personal.versions.map((v, i) => (
            <div key={i} className="msg-version">
              <strong>{v.label}</strong>
              <div className="msg-text">
                <Words text={v.body} />
              </div>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setBody(v.body);
                  if (v.subject) setSubject(v.subject);
                  setPersonal(null);
                  setAsking(null);
                }}
              >
                Use this one
              </button>
            </div>
          ))}
          <button type="button" className="sy-linkbtn" onClick={() => setPersonal(null)}>
            Keep mine
          </button>
        </div>
      )}

      {emailing && (
        <form
          className="msg-email"
          onSubmit={(e) => {
            e.preventDefault();
            void sendEmail();
          }}
        >
          <label className="msg-field">
            <span>To</span>
            <input value={to} onChange={(e) => setTo(e.target.value)} placeholder="Their email address" inputMode="email" />
          </label>
          {!email && (
            <label className="msg-field">
              <span>Subject</span>
              <input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} />
            </label>
          )}
          <div className="msg-btns">
            <button type="submit" className="btn btn-primary" disabled={busy !== null || !to.trim() || !subject.trim()}>
              {busy === "email" ? "Sending…" : "Send the email"}
            </button>
            <button type="button" className="btn" onClick={() => setEmailing(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {error && (
        <p className="sy-error" role="alert">
          {error}
        </p>
      )}

      {asking ? (
        <div className="msg-ask" role="group" aria-label="Did you send it?">
          <strong>Did you send it?</strong>
          <button type="button" className="btn btn-primary" disabled={busy !== null} onClick={() => sent(asking)}>
            {busy === "sent" ? "Saving…" : "Yes, I sent it"}
          </button>
          <button type="button" className="btn" onClick={() => setAsking(null)}>
            Not yet
          </button>
        </div>
      ) : (
        !emailing && (
          <div className="msg-btns">
            <button type="button" className={m.channel === "dm" ? "btn btn-primary" : "btn"} onClick={copy}>
              Copy
            </button>
            {!email && (
              <button type="button" className={m.channel === "whatsapp" ? "btn btn-primary" : "btn"} onClick={openWhatsApp}>
                Open in WhatsApp
              </button>
            )}
            {draft.canEmail && (
              <button
                type="button"
                className={email ? "btn btn-primary" : "btn"}
                onClick={() => {
                  if (!blocked()) setEmailing(true);
                }}
              >
                Email it
              </button>
            )}
            {m.channel === "dm" && draft.instagram && (
              <a className="btn" href={draft.instagram} target="_blank" rel="noreferrer">
                Open their Instagram
              </a>
            )}
            {draft.canPersonalise && !m.other_person && (
              <button type="button" className="btn" disabled={busy !== null} onClick={makePersonal}>
                {busy === "personal" ? "Writing…" : "Make it more personal"}
              </button>
            )}
            <button
              type="button"
              className="sy-linkbtn"
              onClick={() => {
                // Bake in what's filled so far, so they edit the real words.
                if (!editing) {
                  setBody(finalBody);
                  setSubject(finalSubject);
                }
                setEditing(!editing);
                setError(null);
              }}
            >
              {editing ? "Done editing" : "Edit the words"}
            </button>
          </div>
        )
      )}
      {!email && !wa && !m.other_person && m.channel === "whatsapp" && <p className="msg-when">No phone number that WhatsApp can use is saved, so it will ask you who to send it to.</p>}
      {email && !draft.canEmail && <p className="msg-when">The CRM can&rsquo;t send email yet, so copy this into your own email.</p>}
    </div>
  );
}

function Words({ text }: { text: string }) {
  return (
    <>
      {pieces(text).map((p, i) =>
        p.gap ? (
          <mark key={i} className="msg-gap">
            {p.text}
          </mark>
        ) : (
          <span key={i}>{p.text}</span>
        )
      )}
    </>
  );
}
