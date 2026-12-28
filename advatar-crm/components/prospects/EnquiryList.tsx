"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { RichBlocks } from "@/lib/rich-text";
import { whatsappNumber } from "@/lib/message-format";
import { markEnquiryContactedAction } from "@/app/app/prospects/actions";
import { NewProposalForm } from "@/components/proposals/NewProposalForm";

/**
 * Prospects → Enquiries: everyone who filled in the form on /enquire (the
 * VSL page) or /form (the plain form), newest first. A notification for one opens this tab
 * with ?enquiry=<id>, which scrolls to it and picks it out.
 */

export interface Enquiry {
  id: string;
  name: string;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  notes: string | null;
  stage: string | null;
  lead_source: string | null;
  /** The client who sent them. */
  sent_by?: string;
  created_at: string;
  last_contacted_at: string | null;
}

function ago(iso: string): string {
  const mins = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} day${days === 1 ? "" : "s"} ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function whatsapp(phone: string): string | null {
  const n = whatsappNumber(phone);
  return n ? `https://wa.me/${n}` : null;
}

/** The answers as saved on the lead, without the heading and the "Sent …" line. */
function answers(notes: string | null): string {
  return (notes ?? "")
    .split("\n")
    .filter((l, i) => !(i === 0 && /^Website enquiry/i.test(l.trim())) && !/^Sent \d/.test(l.trim()))
    .join("\n")
    .trim();
}

export function EnquiryList({
  enquiries,
  templates,
  clients,
}: {
  enquiries: Enquiry[];
  templates: { id: string; name: string }[];
  clients: { id: string; name: string }[];
}) {
  const params = useSearchParams();
  const focus = params.get("enquiry");
  const refs = useRef(new Map<string, HTMLLIElement>());

  useEffect(() => {
    if (!focus) return;
    const el = refs.current.get(focus);
    if (el) window.setTimeout(() => el.scrollIntoView({ behavior: "smooth", block: "start" }), 250);
  }, [focus]);

  if (enquiries.length === 0) {
    return (
      <div className="card card-pad">
        <p style={{ margin: 0, color: "var(--text-2)" }}>
          No enquiries yet. When someone fills in the form on app.advatar.co.uk/enquire or /form, they appear here and you get a notification.
        </p>
      </div>
    );
  }

  return (
    <ul className="enq-list">
      {enquiries.map((e) => (
        <li
          key={e.id}
          id={`enquiry-${e.id}`}
          ref={(el) => {
            if (el) refs.current.set(e.id, el);
            else refs.current.delete(e.id);
          }}
          className={`card enq ${focus === e.id ? "is-focus" : ""} ${e.last_contacted_at ? "" : "is-new"}`}
        >
          <EnquiryCard e={e} templates={templates} clients={clients} />
        </li>
      ))}
    </ul>
  );
}

function EnquiryCard({ e, templates, clients }: { e: Enquiry; templates: { id: string; name: string }[]; clients: { id: string; name: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const vsl = /vsl/i.test(e.lead_source ?? "");
  const wa = e.contact_phone ? whatsapp(e.contact_phone) : null;
  const text = answers(e.notes);
  const listed = clients.some((c) => c.id === e.id) ? clients : [...clients, { id: e.id, name: e.name }];

  const contacted = (on: boolean) =>
    start(async () => {
      setError(null);
      const r = await markEnquiryContactedAction(e.id, on);
      if (r.error) setError(r.error);
      else router.refresh();
    });

  return (
    <>
      <div className="enq-head">
        <div className="enq-pills">
          {e.last_contacted_at ? (
            <span className="pill pill-ok" suppressHydrationWarning>Contacted {ago(e.last_contacted_at)}</span>
          ) : (
            <span className="pill pill-accent">New</span>
          )}
          <span className="pill">{vsl ? "VSL page (/enquire)" : "Form page (/form)"}</span>
          {e.sent_by && <span className="pill pill-ok">Sent by {e.sent_by}</span>}
        </div>
        <span className="enq-when" suppressHydrationWarning title={new Date(e.created_at).toLocaleString("en-GB")}>
          {ago(e.created_at)}
        </span>
      </div>
      <h3 className="enq-name">{e.name}</h3>
      <p className="enq-who">
        {[e.contact_name, e.contact_phone, e.contact_email].filter(Boolean).join(" · ")}
      </p>

      <div className="enq-reach">
        {e.contact_phone && (
          <a className="btn" href={`tel:${e.contact_phone.replace(/\s+/g, "")}`}>
            Call
          </a>
        )}
        {wa && (
          <a className="btn" href={wa} target="_blank" rel="noopener noreferrer">
            WhatsApp
          </a>
        )}
        {e.contact_email && (
          <a className="btn" href={`mailto:${e.contact_email}`}>
            Email
          </a>
        )}
      </div>

      {text && (
        <div className="vsl-story enq-answers">
          <RichBlocks value={text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")} />
        </div>
      )}

      <div className="enq-actions">
        {e.last_contacted_at ? (
          <button type="button" className="vm-link" onClick={() => contacted(false)} disabled={pending}>
            Mark as not contacted
          </button>
        ) : (
          <button type="button" className="btn btn-primary" onClick={() => contacted(true)} disabled={pending}>
            {pending ? "Saving…" : "Mark as contacted"}
          </button>
        )}
        <NewProposalForm
          templates={templates}
          clients={listed}
          prefill={{ clientId: e.id, contact: e.contact_name ?? "", email: e.contact_email ?? "" }}
          buttonLabel="Make a proposal"
        />
        <Link className="vm-link" href={`/app/clients/${e.id}?tab=info`}>
          Open the lead →
        </Link>
      </div>
      {error && (
        <p className="vm-error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
