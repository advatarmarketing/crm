"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { canAlert, currentSub, deviceName, deviceOn, subscribe, unsubscribe, whereBlocked, type Can } from "@/lib/alerts/browser";
import { alertKeyAction, deviceOffAction, deviceOnAction, testAlertAction } from "@/lib/alerts/actions";

type State = "looking" | "off" | "on" | "blocked" | Exclude<Can, "ready">;

/**
 * Switching notifications on for this phone or computer. The phone's own question only
 * comes after they press the button.
 *
 * `prompt`: the friendly card on the front page. Shows only when it could help, and
 * "Not now" puts it away for two weeks.
 */
export function SwitchOn({ prompt = false, client = false }: { prompt?: boolean; client?: boolean }) {
  const router = useRouter();
  const [state, setState] = useState<State>("looking");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [help, setHelp] = useState(!prompt);
  const [later, setLater] = useState(prompt);

  useEffect(() => {
    let gone = false;
    (async () => {
      if (prompt) {
        const until = Number(window.localStorage.getItem("alerts.later") ?? 0);
        if (until > Date.now()) return;
      }
      const can = canAlert();
      let now: State = can === "ready" ? "off" : can;
      if (can === "ready" && Notification.permission === "denied") now = "blocked";
      const sub = can === "ready" ? await currentSub() : null;
      if (sub && (await deviceOn(sub))) now = "on";
      if (gone) return;
      setState(now);
      setLater(false);
    })().catch(() => !gone && !prompt && setState("no"));
    return () => {
      gone = true;
    };
  }, [prompt]);

  if (prompt && (later || state === "on" || state === "looking" || state === "blocked" || state === "no" || state === "iphone-old")) return null;

  const run = async (fn: () => Promise<string | null>) => {
    setBusy(true);
    setError(null);
    setNote(null);
    const e = await fn().catch(() => "No connection. Check your internet and try again.");
    setBusy(false);
    setError(e);
  };

  const turnOn = () =>
    run(async () => {
      // First, while the press still counts: some phones refuse to ask after a wait.
      const said = await Notification.requestPermission();
      if (said === "denied") {
        setState("blocked");
        return null;
      }
      if (said !== "granted") return null;
      const key = await alertKeyAction();
      if (!key) return client ? "Not available just yet. We're setting this up." : "Notifications aren't set up yet. The CEO runs database update 0092 first.";
      const sub = await subscribe(key).catch(() => null);
      if (!sub) return "This browser couldn't switch them on. Try Chrome, Edge or Safari, and not a private window.";
      const r = await deviceOnAction(sub, deviceName());
      if (r.error) return r.error;
      setState("on");
      setHelp(true);
      setNote("Switched on.");
      router.refresh();
      return null;
    });

  const card = (
    <section className="card al-card" aria-label="Notifications on this device">
      {state === "looking" && <p className="sl-hint">Checking this device…</p>}
      {state === "off" && (
        <>
          <h2>{client ? "Know when a video is ready" : "Hear about things when the app is closed"}</h2>
          <p>{client ? "We'll let you know when there's something to watch, the day before a shoot, and when we reply. Never adverts." : "Get a notification on this device. You choose what for."}</p>
          <div className="sl-row">
            <button type="button" className="btn btn-primary" disabled={busy} onClick={turnOn}>
              {busy ? "One moment…" : "Switch on notifications"}
            </button>
            {prompt && <Later put={() => setLater(true)} />}
          </div>
        </>
      )}
      {state === "iphone-home" && (
        <>
          <h2>{client ? "Know when a video is ready" : "Hear about things when the app is closed"}</h2>
          <p>On an iPhone, the app needs to be on your Home Screen first. It takes a minute.</p>
          {help ? <Pictures /> : null}
          <div className="sl-row">
            {!help && (
              <button type="button" className="btn btn-primary" onClick={() => setHelp(true)}>
                Show me how
              </button>
            )}
            {prompt && <Later put={() => setLater(true)} />}
          </div>
        </>
      )}
      {state === "iphone-old" && <p>Your iPhone needs a newer version first. Open Settings, General, Software Update. It works from iOS 16.4.</p>}
      {state === "no" && <p>This browser can&rsquo;t show notifications. Try Chrome, Edge, Firefox or Safari, and not a private window.</p>}
      {state === "blocked" && (
        <>
          <h2>Notifications are blocked on this device</h2>
          <p>{whereBlocked()}</p>
        </>
      )}
      {state === "on" && (
        <>
          <h2>On for this device</h2>
          <div className="sl-row">
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const r = await testAlertAction();
                  if (!r.error) setNote(r.sent === 1 ? "Sent. It should be here in a few seconds." : `Sent to your ${r.sent} devices.`);
                  return r.error;
                })
              }
            >
              Send me a test
            </button>
            <button
              type="button"
              className="sy-linkbtn"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const r = await deviceOffAction(null);
                  if (r.error) return r.error;
                  await unsubscribe().catch(() => {});
                  setState("off");
                  router.refresh();
                  return null;
                })
              }
            >
              Switch off here
            </button>
          </div>
        </>
      )}
      {note && <p className="tr-ok" role="status">{note}</p>}
      {error && <p className="sy-error" role="alert">{error}</p>}
    </section>
  );
  return prompt ? <div className="page al-prompt">{card}</div> : card;
}

function Later({ put }: { put: () => void }) {
  return (
    <button
      type="button"
      className="sy-linkbtn"
      onClick={() => {
        window.localStorage.setItem("alerts.later", String(Date.now() + 14 * 86400000));
        put();
      }}
    >
      Not now
    </button>
  );
}

/** The card on someone's front page, and nowhere else. */
export function SwitchOnPrompt({ home, client }: { home: string; client: boolean }) {
  const path = usePathname();
  return path === home ? <SwitchOn prompt client={client} /> : null;
}

function Pictures() {
  const phone = <rect x="21" y="4" width="78" height="132" rx="13" fill="var(--surface)" stroke="var(--border-2)" strokeWidth="2" />;
  const steps = [
    {
      t: "In Safari, tap Share. On newer iPhones it's behind the three dots",
      d: (
        <>
          <rect x="30" y="16" width="60" height="6" rx="3" fill="var(--border)" />
          <rect x="30" y="28" width="60" height="70" rx="5" fill="var(--surface-2)" />
          <path d="M60 126v-16m-6 5 6-6 6 6M53 117h-3v13h20v-13h-3" fill="none" stroke="var(--accent)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        </>
      ),
    },
    {
      t: "Scroll down, tap Add to Home Screen, then Add",
      d: (
        <>
          <rect x="28" y="44" width="64" height="16" rx="4" fill="var(--surface-2)" />
          <rect x="28" y="66" width="64" height="20" rx="4" fill="var(--accent-soft)" stroke="var(--accent)" strokeWidth="1.6" />
          <rect x="33" y="74" width="34" height="4" rx="2" fill="var(--text-2)" />
          <path d="M81 71v10m-5-5h10" stroke="var(--accent)" strokeWidth="2.2" strokeLinecap="round" />
          <rect x="28" y="92" width="64" height="16" rx="4" fill="var(--surface-2)" />
        </>
      ),
    },
    {
      t: "Open Advatar from the new icon, and press the button there",
      d: (
        <>
          {[0, 1, 2, 3, 4, 5].map((i) => (i === 4 ? null : <rect key={i} x={30 + (i % 3) * 21} y={22 + Math.floor(i / 3) * 26} width="17" height="17" rx="4" fill="var(--surface-2)" />))}
          <rect x="51" y="48" width="17" height="17" rx="4" fill="#181818" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <image href="/logo-mark-dark.png" x="54.5" y="51" width="10" height="11" />
          <circle cx="59.5" cy="56.5" r="15" fill="none" stroke="var(--accent)" strokeWidth="2.4" />
        </>
      ),
    },
  ];
  return (
    <ol className="al-pics">
      {steps.map((s, i) => (
        <li key={i}>
          <svg viewBox="0 0 120 140" aria-hidden="true">
            {phone}
            {s.d}
          </svg>
          <span>
            <b>{i + 1}.</b> {s.t}
          </span>
        </li>
      ))}
    </ol>
  );
}
