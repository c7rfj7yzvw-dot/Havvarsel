"use client";

import { useRef, useState } from "react";
import { compassLabel } from "@/lib/beaufort";
import { formatClock, formatNbNumber } from "@/lib/format";
import { splineArea, splineSegments } from "@/lib/spline";
import type { HourlyPoint } from "@/lib/types";

type Props = {
  hourly: HourlyPoint[];
  oceanAvailable: boolean;
};

export function Meteogram({ hourly, oceanAvailable }: Props) {
  const slice = hourly.slice(0, 48);
  const w = 720;
  const h = 280;
  const pad = { l: 42, r: 18, t: 22, b: 40 };
  const innerW = w - pad.l - pad.r;
  const innerH = h - pad.t - pad.b;
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [active, setActive] = useState(0);

  const winds = slice.map((p) => p.windSpeed);
  const gusts = slice.map((p) => p.windGust);
  const waves = slice.map((p) => p.waveHeight);
  const pressures = slice.map((p) => p.pressure);
  const windMax = Math.max(12, ...[...winds, ...gusts].filter((v): v is number => v != null), 1);
  const waveMax = Math.max(2, ...waves.filter((v): v is number => v != null), 1);
  const pVals = pressures.filter((v): v is number => v != null);
  const pMin = (pVals.length ? Math.min(...pVals) : 990) - 2;
  const pMax = (pVals.length ? Math.max(...pVals) : 1020) + 2;

  const x = (i: number) => pad.l + (slice.length <= 1 ? innerW / 2 : (i / (slice.length - 1)) * innerW);
  const yWind = (v: number) => pad.t + ((windMax - v) / windMax) * innerH;
  const yWave = (v: number) => pad.t + ((waveMax - v) / waveMax) * innerH;
  const yPress = (v: number) => pad.t + ((pMax - v) / (pMax - pMin || 1)) * innerH;

  const scrub = (clientX: number) => {
    const svg = svgRef.current;
    if (!svg || slice.length < 2) return;
    const rect = svg.getBoundingClientRect();
    const ratio = (clientX - rect.left) / rect.width;
    const idx = Math.round(Math.min(1, Math.max(0, (ratio * w - pad.l) / innerW)) * (slice.length - 1));
    setActive(idx);
  };

  const point = slice[active] ?? slice[0];

  return (
    <section className="panel chart-panel" data-testid="meteogram">
      <h2>48 timer · vind, bølge og trykk</h2>
      <div className="chart-scrub">
        <svg
          ref={svgRef}
          className="chart-svg"
          viewBox={`0 0 ${w} ${h}`}
          role="img"
          aria-label="Interaktivt 48-timers meteogram"
          onPointerDown={(e) => {
            (e.target as Element).setPointerCapture?.(e.pointerId);
            scrub(e.clientX);
          }}
          onPointerMove={(e) => {
            if (e.buttons || e.pointerType === "mouse") scrub(e.clientX);
          }}
        >
          {[0, 0.5, 1].map((t) => {
            const yy = pad.t + t * innerH;
            return <line key={t} x1={pad.l} x2={w - pad.r} y1={yy} y2={yy} stroke="var(--chart-grid)" />;
          })}
          {splineArea(winds, x, yWind, pad.t + innerH) && (
            <path d={splineArea(winds, x, yWind, pad.t + innerH)} fill="color-mix(in srgb, var(--wind) 22%, transparent)" />
          )}
          {splineSegments(winds, x, yWind).map((d) => (
            <path key={d} d={d} fill="none" stroke="var(--wind)" strokeWidth="2.2" />
          ))}
          {splineSegments(gusts, x, yWind).map((d) => (
            <path key={`g-${d}`} d={d} fill="none" stroke="var(--amber)" strokeWidth="1.6" />
          ))}
          {oceanAvailable &&
            splineSegments(waves, x, yWave).map((d) => (
              <path key={`w-${d}`} d={d} fill="none" stroke="var(--wave)" strokeWidth="2" />
            ))}
          {splineSegments(pressures, x, yPress).map((d) => (
            <path key={`p-${d}`} d={d} fill="none" stroke="var(--brass)" strokeWidth="1.4" strokeDasharray="4 3" />
          ))}
          <line x1={x(active)} x2={x(active)} y1={pad.t} y2={h - pad.b} stroke="var(--cyan)" />
          <circle cx={x(active)} cy={yWind(point?.windSpeed ?? 0)} r="4" fill="var(--cyan)" />
          {slice.map((item, i) =>
            i % 6 === 0 ? (
              <text key={item.time} x={x(i)} y={h - 14} textAnchor="middle" fill="var(--muted)" fontSize="11">
                {formatClock(item.time)}
              </text>
            ) : null,
          )}
        </svg>
        {point && (
          <div className="chart-tooltip">
            <strong>{formatClock(point.time)}</strong>
            <span>Vind {formatNbNumber(point.windSpeed)} m/s · kast {formatNbNumber(point.windGust)}</span>
            <span>fra {compassLabel(point.windDir)}</span>
            <span>Bølge {point.waveHeight == null ? "–" : `${formatNbNumber(point.waveHeight)} m`}</span>
            <span>Trykk {formatNbNumber(point.pressure, 0)} hPa</span>
          </div>
        )}
      </div>
      <div className="legend">
        <span><i className="swatch" style={{ background: "var(--wind)" }} />Vind</span>
        <span><i className="swatch" style={{ background: "var(--amber)" }} />Kast</span>
        <span><i className="swatch" style={{ background: "var(--wave)" }} />Bølge</span>
        <span><i className="swatch" style={{ background: "var(--brass)" }} />Trykk</span>
      </div>
    </section>
  );
}
