import Link from "next/link";
import { deliveredWords, type Delivered } from "@/lib/delivered";
import type { VarietyWarning } from "@/lib/variety";

/** Promised against delivered this month, and the variety check (0093). The client sees the same number. */
export function DeliveredCard({ delivered, variety, active, packageHref, hasPackage }: { delivered: Delivered | null; variety: VarietyWarning[]; active: boolean; packageHref: string | null; hasPackage: boolean }) {
  if (!active) return null;
  const words = delivered ? deliveredWords(delivered) : null;
  if (!words && !variety.length && (hasPackage || !packageHref)) return null;
  return (
    <section className="card card-pad-sm dl" aria-label="Promised and delivered">
      {words && delivered && (
        <>
          <p className="dl-line">
            <strong>{words.count}</strong>
            <span className="pill" data-tone={words.behind ? "warn" : "ok"}>
              {words.state}
            </span>
          </p>
          <span className="cw-meter-bar" aria-hidden>
            <span style={{ width: `${Math.min(100, Math.round((delivered.posted / delivered.promised) * 100))}%` }} />
          </span>
          <p className="sl-hint">Posted, against what their package gives them. They see this same number.</p>
        </>
      )}
      {!words && !hasPackage && packageHref && (
        <p className="sl-hint">
          <Link href={packageHref}>Set their package</Link> to see promised against delivered here.
        </p>
      )}
      {variety.map((w) => (
        <p key={w.what} className="dl-warn">
          <strong>{w.what}:</strong> {w.videos.join(", ")}. Move one, or use someone or somewhere else.
        </p>
      ))}
    </section>
  );
}
