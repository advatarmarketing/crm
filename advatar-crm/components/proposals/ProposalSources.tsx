import { WHO, type Sources } from "@/lib/sales/types";

/** Where each line of a drafted proposal came from, and what's still to ask (0090). Team only. */
export function ProposalSources({ sources, open = false }: { sources: Sources; open?: boolean }) {
  const { facts, ask, decide } = sources;
  return (
    <section className="card card-pad-sm ps" aria-label="Where this came from">
      {decide.length > 0 && (
        <div className="ps-decide">
          <h2>To decide</h2>
          <ul>
            {decide.map((d, i) => (
              <li key={i}>
                {d.text}
                <q>{d.quote}</q>
              </li>
            ))}
          </ul>
        </div>
      )}
      {ask.length > 0 && (
        <div>
          <h2>Still to ask</h2>
          <ul className="ps-ask">
            {ask.map((a, i) => (
              <li key={i}>
                {a.what}
                {a.question && <span>{a.question}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      <details open={open || undefined}>
        <summary>Where each part came from ({facts.length})</summary>
        <dl>
          {facts.map((f, i) => (
            <div key={i}>
              <dt>{f.what}</dt>
              <dd>
                {f.text}
                {f.quote && f.quote !== f.text ? (
                  <>
                    <q>{f.quote}</q>
                    {f.who && <small>{WHO[f.who]}</small>}
                  </>
                ) : f.quote && f.who ? (
                  <small>{WHO[f.who]}</small>
                ) : (
                  <small>Our idea. No line from the call behind it, so check it.</small>
                )}
              </dd>
            </div>
          ))}
        </dl>
      </details>
    </section>
  );
}
