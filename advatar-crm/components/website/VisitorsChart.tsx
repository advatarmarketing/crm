"use client";

import { useEffect, useRef, useState } from "react";

type Point = { day: string; visitors: number; pageviews: number; prev: number | null };

function niceMax(v: number) {
  if (v <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

const dayLabel = (d: string, long = false) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", long ? { weekday: "short", day: "numeric", month: "short" } : { day: "numeric", month: "short" });

/**
 * Visitors per day as bars, with the period before as a thin line on
 * the same scale. Hover or tap a day for its numbers; the same numbers
 * are in the table underneath.
 */
export function VisitorsChart({ series, prevLabel }: { series: Point[]; prevLabel: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(640);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const H = 190;
  const padL = 34;
  const padB = 24;
  const padT = 8;
  const plotW = w - padL - 4;
  const plotH = H - padB - padT;
  const n = series.length;
  const max = niceMax(Math.max(1, ...series.map((p) => Math.max(p.visitors, p.prev ?? 0))));
  const slot = plotW / n;
  const gap = slot > 8 ? 2 : slot > 4 ? 1 : 0.5;
  const barW = Math.max(1, slot - gap);
  const y = (v: number) => padT + plotH - (v / max) * plotH;
  const x = (i: number) => padL + i * slot;
  const prevPts = series.map((p, i) => (p.prev === null ? null : `${(x(i) + slot / 2).toFixed(1)},${y(p.prev).toFixed(1)}`)).filter(Boolean);
  const ticks = [0, max / 2, max];
  const labelIdx = n <= 1 ? [0] : [0, Math.floor((n - 1) / 2), n - 1];
  const h = hover === null ? null : series[hover];
  const r = Math.min(4, barW / 2);

  return (
    <div className="wc" ref={box}>
      <div className="wc-legend" aria-hidden="true">
        <span><i className="wc-key-bar" /> Visitors</span>
        <span><i className="wc-key-line" /> {prevLabel}</span>
      </div>
      <svg width={w} height={H} role="img" aria-label={`Visitors per day. ${series.reduce((a, p) => a + p.visitors, 0)} in total.`} onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={w - 4} y1={y(t)} y2={y(t)} className="wc-grid" />
            <text x={padL - 6} y={y(t) + 4} textAnchor="end" className="wc-axis">{Math.round(t)}</text>
          </g>
        ))}
        {series.map((p, i) => {
          const top = y(p.visitors);
          const hgt = padT + plotH - top;
          if (hgt <= 0) return null;
          const bx = x(i) + gap / 2;
          // Rounded at the top, square on the baseline.
          const d = hgt > r ? `M${bx},${padT + plotH} V${top + r} Q${bx},${top} ${bx + r},${top} H${bx + barW - r} Q${bx + barW},${top} ${bx + barW},${top + r} V${padT + plotH} Z` : `M${bx},${padT + plotH} V${top} H${bx + barW} V${padT + plotH} Z`;
          return <path key={p.day} d={d} className={`wc-bar${hover === i ? " is-on" : ""}`} />;
        })}
        {prevPts.length > 1 && <polyline points={prevPts.join(" ")} className="wc-prev" />}
        {labelIdx.map((i) => (
          <text key={i} x={Math.min(Math.max(x(i) + slot / 2, padL + 18), w - 24)} y={H - 6} textAnchor="middle" className="wc-axis">
            {dayLabel(series[i].day)}
          </text>
        ))}
        {series.map((p, i) => (
          <rect key={p.day} x={x(i)} y={padT} width={slot} height={plotH} fill="transparent" onMouseEnter={() => setHover(i)} onClick={() => setHover(i)} />
        ))}
        {h && hover !== null && <line x1={x(hover) + slot / 2} x2={x(hover) + slot / 2} y1={padT} y2={padT + plotH} className="wc-hair" />}
      </svg>
      {h && hover !== null && (
        <div className="wc-tip" style={{ left: Math.min(Math.max(x(hover) + slot / 2, 80), w - 80) }} role="status">
          <b>{dayLabel(h.day, true)}</b>
          <span><i className="wc-key-bar" /> {h.visitors} visitors · {h.pageviews} page views</span>
          {h.prev !== null && <span><i className="wc-key-line" /> {h.prev} visitors before</span>}
        </div>
      )}
      <details className="wc-table">
        <summary>Show as a table</summary>
        <table>
          <thead>
            <tr><th>Day</th><th>Visitors</th><th>Page views</th><th>{prevLabel}</th></tr>
          </thead>
          <tbody>
            {series.map((p) => (
              <tr key={p.day}><td>{dayLabel(p.day, true)}</td><td>{p.visitors}</td><td>{p.pageviews}</td><td>{p.prev ?? "—"}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
