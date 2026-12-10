"use client";

import { useEffect, useRef, useState } from "react";
import { format, parseISO } from "date-fns";
import type { DailyPoint } from "../api";

const H = 220;
const PAD = { top: 12, right: 8, bottom: 26, left: 36 };

function niceMax(value: number) {
  if (value <= 4) return 4;
  const pow = Math.pow(10, Math.floor(Math.log10(value)));
  const steps = [1, 2, 2.5, 5, 10];
  for (const s of steps) if (s * pow >= value) return s * pow;
  return 10 * pow;
}

/**
 * Single-series bar chart (one colour, no legend). Thin bars with rounded data
 * ends, recessive grid, per-bar hover tooltip, and a screen-reader table.
 */
export function DailyBarChart({ data, label }: { data: DailyPoint[]; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(640);
  // Measure the real width so text stays 11px instead of scaling with a viewBox.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setW(Math.max(240, Math.round(entry.contentRect.width))));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const max = niceMax(Math.max(0, ...data.map((d) => d.count)));
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const slot = innerW / Math.max(data.length, 1);
  const barW = Math.max(4, Math.min(28, slot - 2 - slot * 0.35));
  const y = (v: number) => PAD.top + innerH - (v / max) * innerH;
  const ticks = [0, max / 2, max];
  const active = hover !== null ? data[hover] : null;

  return (
    <div ref={ref} className="relative">
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block max-w-full" role="img" aria-label={label} onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} className="stroke-border" strokeWidth={1} />
            <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-muted-fg text-[11px] tabular-nums">
              {Math.round(t)}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const cx = PAD.left + slot * i + slot / 2;
          const h = Math.max(0, y(0) - y(d.count));
          const r = Math.min(4, barW / 2, h);
          const x0 = cx - barW / 2;
          const top = y(d.count);
          // Rounded top corners only; the bar stays anchored on the baseline.
          const path =
            h > 0
              ? `M${x0},${y(0)} V${top + r} Q${x0},${top} ${x0 + r},${top} H${x0 + barW - r} Q${x0 + barW},${top} ${x0 + barW},${top + r} V${y(0)} Z`
              : "";
          const every = Math.max(1, Math.ceil(data.length / Math.max(1, Math.floor(innerW / 56))));
          const showLabel = (data.length - 1 - i) % every === 0;
          return (
            <g key={d.day}>
              {path ? <path d={path} className="fill-brand" opacity={hover === null || hover === i ? 1 : 0.45} /> : null}
              {showLabel ? (
                <text x={cx} y={H - 8} textAnchor="middle" className="fill-muted-fg text-[11px]">
                  {format(parseISO(d.day), every > 1 ? "MMM d" : "EEE d")}
                </text>
              ) : null}
              {/* Hit target taller and wider than the mark */}
              <rect
                x={PAD.left + slot * i}
                y={PAD.top}
                width={slot}
                height={innerH}
                fill="transparent"
                onMouseEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                tabIndex={-1}
              />
            </g>
          );
        })}
      </svg>
      {active && hover !== null ? (
        <div
          className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs shadow-lg"
          style={{ left: `${((PAD.left + slot * hover + slot / 2) / W) * 100}%` }}
        >
          <div className="text-muted-fg">{format(parseISO(active.day), "EEE, MMM d")}</div>
          <div className="font-semibold tabular-nums text-fg">{active.count.toLocaleString()}</div>
        </div>
      ) : null}
      <table className="sr-only">
        <caption>{label}</caption>
        <tbody>
          {data.map((d) => (
            <tr key={d.day}>
              <th scope="row">{d.day}</th>
              <td>{d.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
