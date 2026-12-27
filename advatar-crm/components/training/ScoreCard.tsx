import type { Point } from "@/lib/training/types";
import { PASS } from "@/lib/training/types";

/** A score: one thing done well, one to fix, and the 10 points behind it if you want them. */
export function ScoreCard({ score, points, good, goodQuote, fix, fixQuote }: { score: number; points: Point[]; good: string | null; goodQuote?: string | null; fix: string | null; fixQuote?: string | null }) {
  return (
    <div className="tr-score">
      <p className="tr-big" data-pass={score >= PASS || undefined}>
        <strong>{score}</strong> out of {points.length}
      </p>
      {good && (
        <p>
          <b>Went well:</b> {good}
          {goodQuote && <q>{goodQuote}</q>}
        </p>
      )}
      {fix && (
        <p>
          <b>Next time:</b> {fix}
          {fixQuote && <q>{fixQuote}</q>}
        </p>
      )}
      <details>
        <summary>The {points.length} points</summary>
        <PointList points={points} />
      </details>
    </div>
  );
}

export function PointList({ points }: { points: Point[] }) {
  return (
    <ul className="tr-points">
      {points.map((p, i) => (
        <li key={i} data-got={p.got || undefined}>
          <span aria-label={p.got ? "Yes" : "No"}>{p.got ? "✓" : "–"}</span>
          <div>
            {p.t}
            <small>{p.why}</small>
          </div>
        </li>
      ))}
    </ul>
  );
}
