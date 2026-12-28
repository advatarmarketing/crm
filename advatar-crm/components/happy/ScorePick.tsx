"use client";

/** 0 to 10, one tap. */
export function ScorePick({ value, onPick, label }: { value: number | null; onPick: (n: number) => void; label: string }) {
  return (
    <div className="hp-pick" role="radiogroup" aria-label={label}>
      {Array.from({ length: 11 }, (_, n) => (
        <button key={n} type="button" role="radio" aria-checked={value === n} data-tone={n <= 6 ? "low" : n >= 9 ? "high" : "mid"} onClick={() => onPick(n)}>
          {n}
        </button>
      ))}
    </div>
  );
}
