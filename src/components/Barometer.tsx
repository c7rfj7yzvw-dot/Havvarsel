"use client";

import { formatClock, formatNbNumber } from "@/lib/format";
import { catmullRomPath } from "@/lib/spline";
import type { HourlyPoint } from "@/lib/types";

type Props = {
  hourly: HourlyPoint[];
  trend: "rising" | "steady" | "falling" | "unknown";
  delta: number | null;
};

function polar(cx: number, cy: number, r: number, deg: number) {
  const rad = ((deg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function pressureAngle(hpa: number): number {
  const clamped = Math.min(1050, Math.max(960, hpa));
  return -120 + ((clamped - 960) / 90) * 240;
}

export function Barometer({ hourly, trend, delta }: Props) {
  const current = hourly[0]?.pressure ?? null;
  const later = hourly.find((point) => point.pressure != null && new Date(point.time).getTime() >= Date.now() + 2.5 * 3600 * 1000);
  const cx = 150;
  const cy = 132;
  const ticks = [];
  for (let hpa = 960; hpa <= 1050; hpa += 5) ticks.push(hpa);
  const slice = hourly.slice(0, 48).filter((p) => p.pressure != null);
  const values = slice.map((p) => p.pressure as number);
  const min = values.length ? Math.min(...values) - 1 : 990;
  const max = values.length ? Math.max(...values) + 1 : 1020;
  const spark = catmullRomPath(
    values.map((v, i) => ({
      x: 18 + (i / Math.max(1, values.length - 1)) * 264,
      y: 248 - ((v - min) / (max - min || 1)) * 36,
    })),
  );

  const trendLabel = trend === "rising" ? "Stigende" : trend === "falling" ? "Fallende" : trend === "steady" ? "Stabilt" : "Ukjent";

  return (
    <section className="panel instrument-panel">
      <h2>Marinebarometer</h2>
      <svg viewBox="0 0 300 270" className="barometer-svg" role="img" aria-label="Analogt marinebarometer">
        <defs>
          <radialGradient id="baroFace" cx="50%" cy="40%" r="70%">
            <stop offset="0%" stopColor="var(--panel-2)" />
            <stop offset="100%" stopColor="var(--inset)" />
          </radialGradient>
        </defs>
        <circle cx={cx} cy={cy} r="112" fill="url(#baroFace)" stroke="var(--hairline)" strokeWidth="1.2" />
        <circle cx={cx} cy={cy} r="108" fill="none" stroke="var(--line)" strokeWidth="0.7" />
        {ticks.map((hpa) => {
          const a = pressureAngle(hpa);
          const outer = polar(cx, cy, 104, a);
          const inner = polar(cx, cy, hpa % 10 === 0 ? 90 : 96, a);
          const label = polar(cx, cy, 78, a);
          return (
            <g key={hpa}>
              <line x1={inner.x} y1={inner.y} x2={outer.x} y2={outer.y} stroke="var(--muted)" strokeWidth={hpa % 10 === 0 ? 1.6 : 0.8} />
              {hpa % 10 === 0 && (
                <text x={label.x} y={label.y} textAnchor="middle" dominantBaseline="middle" fill="var(--muted)" fontSize="8">
                  {hpa}
                </text>
              )}
            </g>
          );
        })}
        {current != null && later?.pressure != null && (
          <path
            d={`M ${polar(cx, cy, 62, pressureAngle(current)).x} ${polar(cx, cy, 62, pressureAngle(current)).y} A 62 62 0 0 ${later.pressure >= current ? 1 : 0} ${polar(cx, cy, 62, pressureAngle(later.pressure)).x} ${polar(cx, cy, 62, pressureAngle(later.pressure)).y}`}
            fill="none"
            stroke={trend === "falling" ? "var(--stop)" : trend === "rising" ? "var(--go)" : "var(--brass)"}
            strokeWidth="5"
            opacity="0.8"
          />
        )}
        {later?.pressure != null && (
          <circle cx={polar(cx, cy, 62, pressureAngle(later.pressure)).x} cy={polar(cx, cy, 62, pressureAngle(later.pressure)).y} r="3.5" fill="var(--brass)" />
        )}
        {current != null && (
          <g>
            <line
              x1={cx}
              y1={cy}
              x2={polar(cx, cy, 86, pressureAngle(current)).x}
              y2={polar(cx, cy, 86, pressureAngle(current)).y}
              stroke="var(--cyan)"
              strokeWidth="2.6"
            />
            <circle cx={cx} cy={cy} r="6" fill="var(--brass)" />
          </g>
        )}
        <text x={cx} y={cy + 28} textAnchor="middle" fill="var(--text)" fontSize="18" fontFamily="var(--font-mono)">
          {formatNbNumber(current, 0)}
        </text>
        <text x={cx} y={cy + 42} textAnchor="middle" fill="var(--muted)" fontSize="9">
          hPa · {trendLabel}
          {delta != null ? ` ${delta > 0 ? "+" : ""}${formatNbNumber(delta)} / 3 t` : ""}
        </text>
        <line x1="18" x2="282" y1="248" y2="248" stroke="var(--chart-grid)" />
        <path d={spark} fill="none" stroke="var(--brass)" strokeWidth="1.8" />
        {slice[0] && (
          <text x="18" y="262" fill="var(--faint)" fontSize="8">
            {formatClock(slice[0].time)}
          </text>
        )}
        {slice.at(-1) && (
          <text x="282" y="262" textAnchor="end" fill="var(--faint)" fontSize="8">
            {formatClock(slice.at(-1)!.time)}
          </text>
        )}
      </svg>
    </section>
  );
}
