import type { Offer } from "@/lib/extra/types";

/** An offer sheet to read (0096): on the lead screen, and for the client to check. */
export function OfferView({ offer, open = true }: { offer: Offer; open?: boolean }) {
  const rows: [string, string | null][] = [
    ["What they sign up for", offer.name],
    ["In one sentence", offer.line],
    ["Who it's for", offer.who_for],
    ["What they get", offer.gets],
    ["Price", offer.price],
    ["Start dates", offer.start_dates],
    ["Refunds", offer.refunds],
    ["After someone joins", offer.next_steps],
    ["Who welcomes them", offer.welcomed_by],
    ["Complaints", offer.complaints],
  ];
  return (
    <>
      <dl className="xs-offer">
        {rows
          .filter(([, v]) => v?.trim())
          .map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
      </dl>
      {offer.questions.length > 0 && (
        <details className="xs-more" open={open}>
          <summary>Questions people ask ({offer.questions.length})</summary>
          <dl className="xs-faq">
            {offer.questions.map((q, i) => (
              <div key={i}>
                <dt>{q.q}</dt>
                <dd>{q.a}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </>
  );
}
