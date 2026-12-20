"use client";

import { useRef, useState } from "react";
import { formatClock, formatNbNumber } from "@/lib/format";
import { catmullRomPath } from "@/lib/spline";
import type { TideBundle } from "@/lib/types";

export function TideInstrument({ tide }: { tide: TideBundle }) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [active, setActive] = useState<number | null>(null);

  if (!tide.available) {
    return (
      <section className="panel">
        <h2>Tidevann · flo og fjære</h2>
        <p className="chart-note">{tide.reason}</p>
      </section>
    );
  }

  const w = 720;
  const h = 280;
  const pad = { l: 28, r: 20, t: 52, b: 42 };
  const values = tide.samples.map((s) => s.valueCm);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const x = (i: number) => pad.l + (i / Math.max(1, tide.samples.length - 1)) * (w - pad.l - pad.r);
  const y = (v: number) => pad.t + ((max - v) / span) * (h - pad.t - pad.b);
  const now = Date.now();
  let nowIndex = 0;
  let best = Infinity;
  tide.samples.forEach((sample, i) => {
    const dt = Math.abs(new Date(sample.time).getTime() - now);
    if (dt < best) {
      best = dt;
      nowIndex = i;
    }
  });

  const line = catmullRomPath(tide.samples.map((sample, i) => ({ x: x(i), y: y(sample.valueCm) })));
  const area = `${line} L ${x(tide.samples.length - 1)} ${h - pad.b} L ${x(0)} ${h - pad.b} Z`;
  const current = tide.samples[nowIndex]?.valueCm ?? tide.currentCm ?? min;
  const shown = active ?? nowIndex;
  const shownSample = tide.samples[shown] ?? tide.samples[nowIndex];

  const pins = tide.extremes.filter((item) => {
    const t = new Date(item.time).getTime();
    const start = new Date(tide.samples[0].time).getTime();
    const end = new Date(tide.samples[tide.samples.length - 1].time).getTime();
    return t >= start && t <= end;
  });

  const nearestIndex = (iso: string) => {
    const t = new Date(iso).getTime();
    let idx = 0;
    let dist = Infinity;
    tide.samples.forEach((sample, i) => {
      const d = Math.abs(new Date(sample.time).getTime() - t);
      if (d < dist) {
        dist = d;
        idx = i;
      }
    });
    return idx;
  };

  const scrub = (clientX: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    setActive(Math.round(ratio * (tide.samples.length - 1)));
  };

  return (
    <section className="panel tide-panel" data-testid="tide-curve">
      <div className="tide-livehead">
        <strong>{formatNbNumber(shownSample?.valueCm ?? current, 0)} cm</strong>
        <span>{tide.trend === "rising" ? "Stigende" : tide.trend === "falling" ? "Fallende" : "Stabilt"}</span>
        <span>{tide.stationName ? `Stasjon ${tide.stationName}` : "Kartverket"}</span>
        <span>{shownSample ? formatClock(shownSample.time) : ""}</span>
      </div>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${w} ${h}`}
        className="chart-svg tide-svg"
        role="img"
        aria-label="Tidevannskurve"
        onPointerDown={(e) => {
          (e.target as Element).setPointerCapture?.(e.pointerId);
          scrub(e.clientX);
        }}
        onPointerMove={(e) => {
          if (e.buttons || e.pointerType === "mouse") scrub(e.clientX);
        }}
      >
        <defs>
          <linearGradient id="tideFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--cyan)" stopOpacity="0.45" />
            <stop offset="100%" stopColor="var(--cyan)" stopOpacity="0.04" />
          </linearGradient>
        </defs>
        <path d={area} fill="url(#tideFill)" />
        <path d={line} fill="none" stroke="var(--cyan)" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
        <line x1={x(nowIndex)} x2={x(nowIndex)} y1={pad.t} y2={h - pad.b} stroke="var(--brass)" strokeDasharray="3 3" />
        <circle cx={x(nowIndex)} cy={y(current)} r="5.5" fill="var(--brass)" />
        <text x={Math.min(w - 28, x(nowIndex) + 8)} y={pad.t - 12} fill="var(--brass)" fontSize="11">
          Nå
        </text>
        {pins.map((pin, pinIndex) => {
          const i = nearestIndex(pin.time);
          const prev = pins[pinIndex - 1];
          const crowded = prev ? Math.abs(nearestIndex(prev.time) - i) < 4 : false;
          if (crowded) return null;
          const high = pin.kind === "high";
          return (
            <g key={`${pin.kind}-${pin.time}`}>
              <circle cx={x(i)} cy={y(pin.valueCm)} r="3.5" fill={high ? "var(--go)" : "var(--stop)"} />
              <text
                x={x(i)}
                y={high ? 16 : h - 22}
                textAnchor="middle"
                fill="var(--text)"
                fontSize="11"
              >
                {high ? "Flo" : "Fjære"} {formatClock(pin.time)}
              </text>
            </g>
          );
        })}
        {active != null && (
          <line x1={x(active)} x2={x(active)} y1={pad.t} y2={h - pad.b} stroke="var(--cyan)" />
        )}
      </svg>
    </section>
  );
}
