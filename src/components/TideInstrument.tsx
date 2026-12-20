"use client";

import { formatClock, formatNbNumber } from "@/lib/format";
import { catmullRomPath } from "@/lib/spline";
import type { TideBundle } from "@/lib/types";

export function TideInstrument({ tide }: { tide: TideBundle }) {
  if (!tide.available) {
    return (
      <section className="panel">
        <h2>Tidevann · flo og fjære</h2>
        <p className="chart-note">{tide.reason}</p>
      </section>
    );
  }

  const w = 720;
  const h = 250;
  const pad = { l: 46, r: 78, t: 24, b: 36 };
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
  const fillRatio = (current - min) / span;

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

  return (
    <section className="panel tide-panel">
      <h2>Tidevann · flo og fjære</h2>
      <div className="tide-layout">
        <svg viewBox={`0 0 ${w} ${h}`} className="chart-svg" role="img" aria-label="Tidevannskurve">
          <defs>
            <linearGradient id="tideFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--cyan)" stopOpacity="0.55" />
              <stop offset="100%" stopColor="var(--cyan)" stopOpacity="0.05" />
            </linearGradient>
          </defs>
          {tide.samples.slice(0, -1).map((sample, i) => {
            const rising = tide.samples[i + 1].valueCm >= sample.valueCm;
            return (
              <rect
                key={sample.time}
                x={x(i)}
                y={pad.t}
                width={Math.max(1, x(i + 1) - x(i))}
                height={h - pad.t - pad.b}
                fill={rising ? "rgba(61, 204, 138, 0.08)" : "rgba(239, 91, 76, 0.08)"}
              />
            );
          })}
          <path d={area} fill="url(#tideFill)" />
          <path d={line} fill="none" stroke="var(--cyan)" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
          <line x1={x(nowIndex)} x2={x(nowIndex)} y1={pad.t} y2={h - pad.b} stroke="var(--brass)" strokeDasharray="3 3" />
          <circle cx={x(nowIndex)} cy={y(current)} r="6" fill="var(--brass)">
            <animate attributeName="r" values="5;8;5" dur="1.8s" repeatCount="indefinite" />
          </circle>
          <text x={x(nowIndex) + 8} y={pad.t + 12} fill="var(--brass)" fontSize="11">
            nå
          </text>
          {pins.map((pin) => {
            const i = nearestIndex(pin.time);
            return (
              <g key={`${pin.kind}-${pin.time}`}>
                <circle cx={x(i)} cy={y(pin.valueCm)} r="4" fill={pin.kind === "high" ? "var(--go)" : "var(--stop)"} />
                <text
                  x={x(i) + (Math.abs(i - nowIndex) < 3 ? 18 : 0)}
                  y={y(pin.valueCm) + (pin.kind === "high" ? -10 : 16)}
                  textAnchor="middle"
                  fill="var(--text)"
                  fontSize="10"
                >
                  {pin.kind === "high" ? "Flo" : "Fjære"} {formatClock(pin.time)}
                </text>
              </g>
            );
          })}
          {tide.samples.map((sample, i) =>
            i % Math.ceil(tide.samples.length / 6) === 0 ? (
              <text key={sample.time} x={x(i)} y={h - 12} textAnchor="middle" fill="var(--muted)" fontSize="10">
                {formatClock(sample.time)}
              </text>
            ) : null,
          )}
        </svg>
        <div className="tide-column" aria-label="Live vannstand">
          <div className="tide-column-track">
            <div className="tide-column-fill" style={{ height: `${Math.max(6, fillRatio * 100)}%` }} />
            <div className="tide-column-now" style={{ bottom: `${Math.max(4, fillRatio * 100)}%` }} />
          </div>
          <strong>{formatNbNumber(current, 0)} cm</strong>
          <span>{tide.trend === "rising" ? "Stigende" : tide.trend === "falling" ? "Fallende" : "Stabilt"}</span>
        </div>
      </div>
      <p className="chart-note">
        {tide.stationName ? `Stasjon ${tide.stationName}. ` : ""}
        Grønt felt er stigende sjø, rødt felt er fallende.
        {tide.nextHigh ? ` Neste flo ${formatClock(tide.nextHigh.time)}.` : ""}
        {tide.nextLow ? ` Neste fjære ${formatClock(tide.nextLow.time)}.` : ""}
      </p>
    </section>
  );
}
