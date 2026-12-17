import "server-only";
import { connect } from "node:tls";
import { fetchSafe, publicAddress } from "@/lib/seo/crawl";

/**
 * The daily health check of a client site: is it up (tried twice before
 * it counts as down), when its security certificate runs out, and when
 * its domain name runs out (RDAP, the public register; RDAP_BASE points
 * it elsewhere for tests).
 */

export interface Health {
  at: string;
  url: string;
  up: boolean;
  status: number | null;
  ms: number | null;
  error: string | null;
  sslExpires: string | null;
  sslError: string | null;
  domain: string | null;
  domainExpires: string | null;
}

/** Hosting addresses whose certificate and domain aren't the client's to renew. */
const HOSTED = /\.(vercel\.app|netlify\.app|github\.io|pages\.dev|web\.app|firebaseapp\.com|herokuapp\.com|onrender\.com|wixsite\.com|squarespace\.com|webflow\.io|myshopify\.com|wordpress\.com)$/i;
const TWO_PART = /\.(co|org|me|ltd|plc|net|sch|ac|gov|nhs|com)\.(uk|au|nz|za|in|jp)$/i;

export function registrable(host: string): string | null {
  const h = host.toLowerCase().replace(/\.$/, "");
  if (HOSTED.test(h) || h === "localhost" || /^[\d.]+$/.test(h) || h.includes(":")) return null;
  const parts = h.split(".");
  if (parts.length < 2) return null;
  return parts.slice(TWO_PART.test(h) ? -3 : -2).join(".");
}

function certExpiry(host: string, port: number): Promise<{ expires: string | null; error: string | null }> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v: { expires: string | null; error: string | null }) => {
      if (done) return;
      done = true;
      try {
        socket.destroy();
      } catch {
        /* closed */
      }
      resolve(v);
    };
    // Only reading the date: whether it is trusted is the browser's job.
    const socket = connect({ host, port, servername: /^[\d.]+$/.test(host) ? undefined : host, rejectUnauthorized: false, timeout: 8000 }, () => {
      const cert = socket.getPeerCertificate();
      const until = cert?.valid_to ? new Date(cert.valid_to) : null;
      finish({ expires: until && !isNaN(until.getTime()) ? until.toISOString() : null, error: socket.authorized ? null : "The security certificate isn't trusted by browsers." });
    });
    socket.on("error", () => finish({ expires: null, error: "Couldn't read the security certificate." }));
    socket.on("timeout", () => finish({ expires: null, error: "Couldn't read the security certificate in time." }));
  });
}

export async function domainExpiry(domain: string): Promise<string | null> {
  const base = (process.env.RDAP_BASE?.trim() || "https://rdap.org").replace(/\/$/, "");
  try {
    const res = await fetch(`${base}/domain/${encodeURIComponent(domain)}`, { cache: "no-store", signal: AbortSignal.timeout(10_000), headers: { accept: "application/rdap+json, application/json" } });
    if (!res.ok) return null;
    const j = (await res.json()) as { events?: { eventAction?: string; eventDate?: string }[] };
    const ev = (j.events ?? []).find((e) => /expir/i.test(e.eventAction ?? ""));
    const d = ev?.eventDate ? new Date(ev.eventDate) : null;
    return d && !isNaN(d.getTime()) ? d.toISOString() : null;
  } catch {
    return null;
  }
}

export async function checkHealth(url: string, opts: { domain?: boolean } = {}): Promise<Health> {
  const at = new Date().toISOString();
  const out: Health = { at, url, up: false, status: null, ms: null, error: null, sslExpires: null, sslError: null, domain: null, domainExpires: null };
  if (!(await publicAddress(url))) return { ...out, error: "That address can't be checked from here." };
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, Number(process.env.SEO_RETRY_MS ?? 4000)));
    const t = Date.now();
    const f = await fetchSafe(url, { timeout: 15_000, maxBytes: 1000 });
    out.ms = Date.now() - t;
    out.status = f.status;
    out.up = f.status !== null && f.status < 500;
    out.error = out.up ? null : f.error ?? `It answered with error ${f.status}.`;
    if (out.up) break;
  }
  const u = new URL(url);
  if (u.protocol === "https:") {
    const c = await certExpiry(u.hostname, Number(u.port) || 443);
    out.sslExpires = c.expires;
    out.sslError = c.error;
    if (!out.up && c.expires && c.error) out.error = "Browsers block it: its security certificate isn't trusted.";
  }
  if (opts.domain !== false) {
    out.domain = registrable(u.hostname);
    if (out.domain) out.domainExpires = await domainExpiry(out.domain);
  }
  return out;
}

export { daysUntil } from "@/lib/seo/health-view";
