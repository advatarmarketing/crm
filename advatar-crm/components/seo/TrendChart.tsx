"use client";

import { useEffect, useRef, useState } from "react";

export type TrendPoint = { day: string; value: number | null };

function niceMax(v: number) {
  if (v <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

const dayLabel = (d: string, long = false) =>
  new Date(d.length === 10 ? `${d}T12:00:00Z` : d).toLocaleDateString("en-GB", long ? { weekday: "short", day: "numeric", month: "short", year: "numeric" } : { day: "numeric", month: "short" });

/**
 * One measure over time as a 2px line, on one axis. Hover or tap for the
 * value; the same numbers are in the table underneath. `invert` puts low
 * numbers at the top (Google position: 1 is best). `fixedMax` pins the
 * axis (the score is always out of 100).
 */
export function TrendChart({
  points,
  label,
  unit = "",
  fixedMax,
  invert = false,
  digits = 0,
  testId,
  weekly = false,
}: {
  points: TrendPoint[];
  label: string;
  unit?: string;
  fixedMax?: number;
  invert?: boolean;
  digits?: number;
  testId?: string;
  weekly?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(300);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(220, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const H = 150;
  const padL = 34;
  const padR = 8;
  const padB = 22;
  const padT = 10;
  const plotW = w - padL - padR;
  const plotH = H - padB - padT;
  const n = points.length;
  const vals = points.map((p) => p.value).filter((v): v is number => v !== null);
  const fmt = (v: number) => `${v.toLocaleString("en-GB", { maximumFractionDigits: digits, minimumFractionDigits: digits })}${unit}`;
  if (!n || !vals.length) return <p className="ws-empty">No numbers yet.</p>;
  const lo = invert ? Math.max(0, Math.floor(Math.min(...vals)) - 1) : 0;
  const hi = fixedMax ?? niceMax(Math.max(...vals) * (invert ? 1.05 : 1));
  const span = Math.max(1e-9, hi - lo);
  const x = (i: number) => padL + (n === 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const y = (v: number) => (invert ? padT + ((v - lo) / span) * plotH : padT + plotH - ((v - lo) / span) * plotH);
  // Breaks in the line where there's no number.
  const segs: string[] = [];
  let cur: string[] = [];
  points.forEach((p, i) => {
    if (p.value === null) {
      if (cur.length) segs.push(cur.join(" "));
      cur = [];
    } else cur.push(`${x(i).toFixed(1)},${y(p.value).toFixed(1)}`);
  });
  if (cur.length) segs.push(cur.join(" "));
  const ticks = invert ? [lo, (lo + hi) / 2, hi] : [0, hi / 2, hi];
  const labelIdx = n <= 1 ? [0] : n === 2 ? [0, 1] : [0, Math.floor((n - 1) / 2), n - 1];
  const h = hover === null ? null : points[hover];
  const lastIdx = points.map((p) => p.value).lastIndexOf(vals[vals.length - 1]);

  function pick(clientX: number) {
    const rect = box.current?.getBoundingClientRect();
    if (!rect || n === 0) return;
    const rel = clientX - rect.left - padL;
    const i = n === 1 ? 0 : Math.round((rel / plotW) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  }

  return (
    <div className="wc" ref={box} data-testid={testId}>
      <svg
        width={w}
        height={H}
        role="img"
        aria-label={`${label}: latest ${fmt(vals[vals.length - 1])}.`}
        onMouseMove={(e) => pick(e.clientX)}
        onClick={(e) => pick(e.clientX)}
        onMouseLeave={() => setHover(null)}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={w - padR} y1={y(t)} y2={y(t)} className="wc-grid" />
            <text x={padL - 6} y={y(t) + 4} textAnchor="end" className="wc-axis">
              {Math.round(t)}
            </text>
          </g>
        ))}
        {segs.map((s, i) =>
          s.includes(" ") ? <polyline key={i} points={s} className="sc-line" /> : null
        )}
        {points.map((p, i) =>
          p.value !== null && (n <= 40 || i === lastIdx) ? <circle key={p.day} cx={x(i)} cy={y(p.value)} r={n <= 40 ? 3 : 4} className="sc-dot" /> : null
        )}
        {labelIdx.map((i) => (
          <text key={i} x={Math.min(Math.max(x(i), padL + 20), w - padR - 22)} y={H - 5} textAnchor="middle" className="wc-axis">
            {dayLabel(points[i].day)}
          </text>
        ))}
        {h && hover !== null && (
          <>
            <line x1={x(hover)} x2={x(hover)} y1={padT} y2={padT + plotH} className="wc-hair" />
            {h.value !== null && <circle cx={x(hover)} cy={y(h.value)} r={5} className="sc-dot sc-dot-on" />}
          </>
        )}
      </svg>
      {h && hover !== null && (
        <div className="wc-tip" style={{ left: Math.min(Math.max(x(hover), 80), w - 80) }} role="status">
          <b>{weekly ? `Week of ${dayLabel(h.day)}` : dayLabel(h.day, true)}</b>
          <span>
            {label}: {h.value === null ? "—" : fmt(h.value)}
          </span>
        </div>
      )}
      <details className="wc-table">
        <summary>Show as a table</summary>
        <table>
          <thead>
            <tr>
              <th>{weekly ? "Week of" : "Day"}</th>
              <th>{label}</th>
            </tr>
          </thead>
          <tbody>
            {points.map((p) => (
              <tr key={p.day}>
                <td>{dayLabel(p.day, true)}</td>
                <td>{p.value === null ? "—" : fmt(p.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
