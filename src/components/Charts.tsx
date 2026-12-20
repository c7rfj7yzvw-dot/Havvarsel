"use client";

import { useMemo, useRef, useState } from "react";
import { beaufortFromMs, compassLabel } from "@/lib/beaufort";
import { formatClock, formatNbNumber } from "@/lib/format";
import type { BoatLimits, HourlyPoint } from "@/lib/types";
import { assessTrip } from "@/lib/verdict";

type Series = { key: string; color: string; values: Array<number | null>; fill?: boolean };

function extent(values: Array<number | null>, fallback: [number, number] = [0, 1]): [number, number] {
  const nums = values.filter((v): v is number => typeof v === "number");
  if (!nums.length) return fallback;
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  if (min === max) return [min - 1, max + 1];
  const pad = (max - min) * 0.12;
  return [min - pad, max + pad];
}

function beaufortBand(speed: number | null): string {
  const force = beaufortFromMs(speed)?.force ?? 0;
  if (force <= 3) return "rgba(74, 170, 120, 0.10)";
  if (force <= 5) return "rgba(196, 176, 58, 0.12)";
  if (force <= 7) return "rgba(212, 116, 42, 0.14)";
  return "rgba(212, 68, 58, 0.16)";
}

function waveBand(height: number | null): string {
  if (height == null) return "transparent";
  if (height < 1) return "rgba(74, 170, 120, 0.10)";
  if (height < 2) return "rgba(196, 176, 58, 0.12)";
  if (height < 3) return "rgba(212, 116, 42, 0.14)";
  return "rgba(212, 68, 58, 0.16)";
}

function ChartFrame({
  title,
  times,
  series,
  yMin,
  yMax,
  threshold,
  thresholdLabel,
  arrows,
  bands,
  hourly,
  limits,
  oceanAvailable,
}: {
  title: string;
  times: string[];
  series: Series[];
  yMin: number;
  yMax: number;
  threshold?: number;
  thresholdLabel?: string;
  arrows?: Array<number | null>;
  bands?: string[];
  hourly: HourlyPoint[];
  limits: BoatLimits;
  oceanAvailable: boolean;
}) {
  const w = 720;
  const h = 248;
  const pad = { l: 42, r: 16, t: 18, b: 46 };
  const innerW = w - pad.l - pad.r;
  const innerH = h - pad.t - pad.b;
  const x = (i: number) => pad.l + (times.length <= 1 ? innerW / 2 : (i / (times.length - 1)) * innerW);
  const y = (v: number) => pad.t + ((yMax - v) / (yMax - yMin || 1)) * innerH;
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [active, setActive] = useState(0);

  const pathFor = (values: Array<number | null>) => {
    let d = "";
    values.forEach((v, i) => {
      if (v == null) return;
      d += `${d ? " L" : "M"} ${x(i)} ${y(v)}`;
    });
    return d;
  };

  const point = hourly[active] ?? hourly[0];
  const verdict = useMemo(
    () => assessTrip(hourly.slice(active), [], limits, oceanAvailable),
    [hourly, active, limits, oceanAvailable],
  );

  const scrub = (clientX: number) => {
    const svg = svgRef.current;
    if (!svg || times.length < 2) return;
    const rect = svg.getBoundingClientRect();
    const ratio = (clientX - rect.left) / rect.width;
    const idx = Math.round(Math.min(1, Math.max(0, (ratio * w - pad.l) / innerW)) * (times.length - 1));
    setActive(idx);
  };

  return (
    <section className="panel chart-panel">
      <h2>{title}</h2>
      <div className="chart-scrub">
        <svg
          ref={svgRef}
          className="chart-svg"
          viewBox={`0 0 ${w} ${h}`}
          role="img"
          aria-label={title}
          onPointerDown={(e) => {
            (e.target as Element).setPointerCapture?.(e.pointerId);
            scrub(e.clientX);
          }}
          onPointerMove={(e) => {
            if (e.buttons || e.pointerType === "mouse") scrub(e.clientX);
          }}
        >
          <defs>
            {series.map((s) => (
              <linearGradient key={s.key} id={`fill-${title.replace(/\s+/g, "-")}-${s.key.replace(/\s+/g, "-")}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity="0.55" />
                <stop offset="100%" stopColor={s.color} stopOpacity="0.04" />
              </linearGradient>
            ))}
          </defs>
          {bands?.map((color, i) => (
            <rect
              key={`band-${i}`}
              x={x(i) - (i === 0 ? 0 : (x(i) - x(i - 1)) / 2)}
              y={pad.t}
              width={i === times.length - 1 ? 8 : Math.max(2, x(Math.min(times.length - 1, i + 1)) - x(i))}
              height={innerH}
              fill={color}
            />
          ))}
          {[0, 0.25, 0.5, 0.75, 1].map((t) => {
            const yy = pad.t + t * innerH;
            const val = yMax - t * (yMax - yMin);
            return (
              <g key={t}>
                <line x1={pad.l} x2={w - pad.r} y1={yy} y2={yy} stroke="var(--chart-grid)" />
                <text x={pad.l - 6} y={yy + 3} textAnchor="end" fill="var(--muted)" fontSize="10">
                  {formatNbNumber(val, val >= 20 ? 0 : 1)}
                </text>
              </g>
            );
          })}
          {series.map((s) => {
            if (!s.fill) return null;
            const nums = s.values.map((v, i) => (v == null ? null : { v, i })).filter(Boolean) as Array<{ v: number; i: number }>;
            if (nums.length < 2) return null;
            const d = `${pathFor(s.values)} L ${x(nums[nums.length - 1].i)} ${y(yMin)} L ${x(nums[0].i)} ${y(yMin)} Z`;
            return <path key={`${s.key}-fill`} d={d} fill={`url(#fill-${title.replace(/\s+/g, "-")}-${s.key.replace(/\s+/g, "-")})`} />;
          })}
          {series.map((s) => (
            <path key={s.key} d={pathFor(s.values)} fill="none" stroke={s.color} strokeWidth="2.4" />
          ))}
          {threshold != null && threshold >= yMin && threshold <= yMax && (
            <g>
              <line x1={pad.l} x2={w - pad.r} y1={y(threshold)} y2={y(threshold)} stroke="var(--stop)" strokeDasharray="5 4" />
              <text x={w - pad.r} y={y(threshold) - 4} textAnchor="end" fill="var(--stop)" fontSize="10">
                {thresholdLabel}
              </text>
            </g>
          )}
          <line x1={x(0)} x2={x(0)} y1={pad.t} y2={h - pad.b} stroke="var(--brass)" strokeDasharray="3 3" opacity="0.5" />
          <line x1={x(active)} x2={x(active)} y1={pad.t} y2={h - pad.b} stroke="var(--cyan)" />
          {times.map((time, i) =>
            i % Math.ceil(times.length / 6) === 0 ? (
              <text key={time} x={x(i)} y={h - 22} textAnchor="middle" fill="var(--muted)" fontSize="10">
                {formatClock(time)}
              </text>
            ) : null,
          )}
          {arrows?.map((dir, i) => {
            if (dir == null || i % 2 !== 0) return null;
            return (
              <g key={`arr-${i}`} transform={`translate(${x(i)} ${h - 10}) rotate(${dir})`}>
                <polygon points="0,-8 3.6,6 0,3 -3.6,6" fill="var(--wind)" />
              </g>
            );
          })}
        </svg>
        {point && (
          <div className="chart-tooltip">
            <strong>{formatClock(point.time)}</strong>
            <span>Vind {formatNbNumber(point.windSpeed)} m/s · kast {formatNbNumber(point.windGust)}</span>
            <span>
              <i className="dir-arrow" style={{ transform: `rotate(${point.windDir ?? 0}deg)` }}>↑</i> {compassLabel(point.windDir)}
            </span>
            <span>Bølge {point.waveHeight == null ? "–" : `${formatNbNumber(point.waveHeight)} m`}</span>
            <span>Strøm {point.currentSpeed == null ? "–" : `${formatNbNumber(point.currentSpeed, 2)} m/s`}</span>
            <span className={`tooltip-verdict ${verdict.level}`}>{verdict.title}</span>
          </div>
        )}
      </div>
      <div className="legend">
        {series.map((s) => (
          <span key={s.key}>
            <i className="swatch" style={{ background: s.color }} />
            {s.key}
          </span>
        ))}
      </div>
    </section>
  );
}

export function WindChart({
  hourly,
  limits,
  oceanAvailable,
}: {
  hourly: HourlyPoint[];
  limits: BoatLimits;
  oceanAvailable: boolean;
}) {
  const slice = hourly.slice(0, 48);
  const [, yMax] = extent([...slice.map((p) => p.windSpeed), ...slice.map((p) => p.windGust), limits.maxWind, limits.maxGust], [0, 16]);
  return (
    <ChartFrame
      title="Vind og kast"
      times={slice.map((p) => p.time)}
      series={[
        { key: "Vind m/s", color: "var(--wind)", values: slice.map((p) => p.windSpeed), fill: true },
        { key: "Kast m/s", color: "var(--amber)", values: slice.map((p) => p.windGust) },
      ]}
      yMin={0}
      yMax={Math.max(yMax, limits.maxGust + 1)}
      threshold={limits.maxWind}
      thresholdLabel={`Vindgrense ${formatNbNumber(limits.maxWind)} m/s`}
      arrows={slice.map((p) => p.windDir)}
      bands={slice.map((p) => beaufortBand(p.windSpeed))}
      hourly={slice}
      limits={limits}
      oceanAvailable={oceanAvailable}
    />
  );
}

export function WaveChart({
  hourly,
  limits,
  available,
  reason,
}: {
  hourly: HourlyPoint[];
  limits: BoatLimits;
  available: boolean;
  reason?: string;
}) {
  const slice = hourly.slice(0, 48);
  if (!available) {
    return (
      <section className="panel">
        <h2>Bølgehøyde og havstrøm</h2>
        <p className="chart-note">{reason ?? "Oceanforecast har ingen dekning for dette punktet."}</p>
      </section>
    );
  }
  const [, yMax] = extent([...slice.map((p) => p.waveHeight), limits.maxWave], [0, 3]);
  return (
    <ChartFrame
      title="Bølgehøyde og havstrøm"
      times={slice.map((p) => p.time)}
      series={[
        { key: "Signifikant bølgehøyde m", color: "var(--wave)", values: slice.map((p) => p.waveHeight), fill: true },
        { key: "Strøm m/s", color: "var(--current)", values: slice.map((p) => p.currentSpeed) },
      ]}
      yMin={0}
      yMax={Math.max(yMax, limits.maxWave + 0.3)}
      threshold={limits.maxWave}
      thresholdLabel={`Bølgegrense ${formatNbNumber(limits.maxWave)} m`}
      bands={slice.map((p) => waveBand(p.waveHeight))}
      hourly={slice}
      limits={limits}
      oceanAvailable={available}
    />
  );
}
