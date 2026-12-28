import type { StoryContent } from "@/lib/happy/types";

/** One client's story on one page (0095): shown to the team while they write it, and to the client once it's shared. */
export function StoryView({ content, name, kind }: { content: StoryContent; name: string; kind: "renewal" | "case" }) {
  const c = content;
  const part = (title: string, text?: string) =>
    text?.trim() ? (
      <section>
        <h2>{title}</h2>
        <p>{text}</p>
      </section>
    ) : null;
  return (
    <article className="hp-story">
      <p className="hp-kicker">{kind === "case" ? "Case study" : "Your story so far"}</p>
      <h1>{kind === "case" ? c.title?.trim() || name : name}</h1>
      {(c.facts?.length ?? 0) > 0 && (
        <dl className="hp-facts">
          {c.facts!.map((f) => (
            <div key={f.label}>
              <dt>{f.label}</dt>
              <dd>{f.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {part(kind === "case" ? "Where they started" : "Where you started", c.start)}
      {part("What we did", c.did)}
      {part("What changed", c.changed)}
      {kind === "renewal" && part("What's next", c.next)}
      {kind === "case" && c.quote?.trim() && (
        <blockquote>
          “{c.quote.trim().replace(/^[“"]|[”"]$/g, "")}”{c.person?.trim() && <cite>{c.person}</cite>}
        </blockquote>
      )}
      {kind === "case" && c.link?.trim() && <p className="hp-video">With this video: {c.link}</p>}
    </article>
  );
}
