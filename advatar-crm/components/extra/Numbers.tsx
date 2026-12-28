import { cash, type SalesNumbers } from "@/lib/extra/types";

/** The weekly sales numbers (0096), the same for us and the client. */
export function Numbers({ n }: { n: SalesNumbers }) {
  const box = (label: string, v: string) => (
    <div>
      <dt>{label}</dt>
      <dd>{v}</dd>
    </div>
  );
  return (
    <>
      <dl className="xs-numbers">
        {box("New leads", String(n.leads))}
        {box("Spoken to", String(n.spoken))}
        {box("Booked", String(n.booked))}
        {box("Joined", String(n.joined))}
        {box("Money made", cash(Number(n.money), n.currency))}
      </dl>
      {n.reasons.length > 0 && (
        <p className="xs-why">
          <strong>Why people said no:</strong> {n.reasons.map((r) => `${r.why.toLowerCase()} (${r.n})`).join(", ")}
        </p>
      )}
    </>
  );
}
