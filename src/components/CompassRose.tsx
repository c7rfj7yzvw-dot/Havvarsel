"use client";

import { useEffect, useRef } from "react";
import { beaufortFromMs, compassLabel } from "@/lib/beaufort";
import { formatNbNumber } from "@/lib/format";
import { prefersReducedMotion } from "@/lib/solar";

type Props = {
  windDir: number | null;
  windSpeed: number | null;
  waveDir: number | null;
  waveHeight: number | null;
  currentDir: number | null;
  currentSpeed: number | null;
};

function polar(cx: number, cy: number, r: number, deg: number) {
  const rad = ((deg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function arcPath(cx: number, cy: number, r: number, start: number, end: number) {
  const a = polar(cx, cy, r, start);
  const b = polar(cx, cy, r, end);
  const large = end - start > 180 ? 1 : 0;
  return `M ${a.x} ${a.y} A ${r} ${r} 0 ${large} 1 ${b.x} ${b.y}`;
}

const BEAUFORT_COLORS = [
  "#6aa8b8",
  "#5aa0a8",
  "#4aa090",
  "#4aaa78",
  "#7aaa48",
  "#c4b03a",
  "#d4922a",
  "#d4742a",
  "#d45a2a",
  "#d4443a",
  "#c4344a",
  "#a42858",
  "#7a2068",
];

export function CompassRose({ windDir, windSpeed, waveDir, waveHeight, currentDir, currentSpeed }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const live = useRef({ windDir, windSpeed });
  live.current = { windDir, windSpeed };
  const cx = 170;
  const cy = 170;
  const beaufort = beaufortFromMs(windSpeed);
  const ticks = Array.from({ length: 72 }, (_, i) => i * 5);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    const particles = Array.from({ length: 46 }, () => ({
      x: Math.random() * 220,
      y: Math.random() * 220,
      life: Math.random() * 40,
    }));

    const paint = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== 220 * dpr) {
        canvas.width = 220 * dpr;
        canvas.height = 220 * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, 220, 220);
      const dir = live.current.windDir;
      const speed = live.current.windSpeed ?? 0;
      if (dir != null) {
        const to = ((dir + 180) * Math.PI) / 180;
        const vx = Math.sin(to) * (0.35 + speed * 0.08);
        const vy = -Math.cos(to) * (0.35 + speed * 0.08);
        ctx.strokeStyle = "rgba(120, 220, 230, 0.45)";
        ctx.lineWidth = 1;
        for (const p of particles) {
          if (!prefersReducedMotion()) {
            p.x += vx;
            p.y += vy;
            p.life += 1;
            const dx = p.x - 110;
            const dy = p.y - 110;
            if (dx * dx + dy * dy > 108 * 108 || p.life > 70) {
              p.x = 110 + (Math.random() - 0.5) * 140;
              p.y = 110 + (Math.random() - 0.5) * 140;
              p.life = 0;
            }
          }
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - vx * 5, p.y - vy * 5);
          ctx.stroke();
        }
      }
      raf = requestAnimationFrame(paint);
    };
    raf = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div className="compass-wrap">
      <div className="compass-stage">
        <svg viewBox="0 0 340 340" role="img" aria-label="Glassbro-kompass for vind, sjø og strøm">
          <defs>
            <radialGradient id="roseFace" cx="50%" cy="42%" r="62%">
              <stop offset="0%" stopColor="var(--panel-2)" />
              <stop offset="100%" stopColor="var(--inset)" />
            </radialGradient>
            <linearGradient id="bezel" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#f0d48a" />
              <stop offset="45%" stopColor="#8a6a28" />
              <stop offset="100%" stopColor="#f3e0a8" />
            </linearGradient>
          </defs>
          <circle cx={cx} cy={cy} r="162" fill="url(#bezel)" />
          <circle cx={cx} cy={cy} r="154" fill="var(--inset)" />
          {BEAUFORT_COLORS.map((color, force) => {
            const start = -90 + force * 30;
            return (
              <path
                key={force}
                d={arcPath(cx, cy, 148, start, start + 26)}
                fill="none"
                stroke={color}
                strokeWidth={beaufort?.force === force ? 8 : 5}
                opacity={beaufort && beaufort.force >= force ? 0.95 : 0.28}
              />
            );
          })}
          <circle cx={cx} cy={cy} r="136" fill="url(#roseFace)" stroke="var(--line)" />
          {ticks.map((deg) => {
            const outer = polar(cx, cy, 134, deg);
            const inner = polar(cx, cy, deg % 30 === 0 ? 116 : deg % 10 === 0 ? 122 : 128, deg);
            return (
              <line
                key={deg}
                x1={inner.x}
                y1={inner.y}
                x2={outer.x}
                y2={outer.y}
                stroke={deg % 90 === 0 ? "var(--brass)" : "var(--muted)"}
                strokeWidth={deg % 30 === 0 ? 1.8 : 0.7}
              />
            );
          })}
          {[
            [0, "N"],
            [90, "Ø"],
            [180, "S"],
            [270, "V"],
          ].map(([deg, label]) => {
            const p = polar(cx, cy, 102, Number(deg));
            return (
              <text
                key={label}
                x={p.x}
                y={p.y}
                textAnchor="middle"
                dominantBaseline="middle"
                fill="var(--brass)"
                fontSize="17"
                fontFamily="var(--font-display)"
              >
                {label}
              </text>
            );
          })}
          {waveDir != null &&
            [0, 1, 2].map((i) => (
              <path
                key={i}
                d={arcPath(cx, cy, 58 + i * 10, waveDir - 38, waveDir + 38)}
                fill="none"
                stroke="var(--wave)"
                strokeWidth="2"
                opacity={0.35 + i * 0.15}
              >
                <animate attributeName="opacity" values="0.2;0.7;0.2" dur={`${2.4 + i * 0.4}s`} repeatCount="indefinite" />
              </path>
            ))}
          {windDir != null && (
            <g>
              <line
                x1={polar(cx, cy, 18, windDir + 180).x}
                y1={polar(cx, cy, 18, windDir + 180).y}
                x2={polar(cx, cy, 92, windDir).x}
                y2={polar(cx, cy, 92, windDir).y}
                stroke="var(--wind)"
                strokeWidth="3"
              />
              <polygon
                points={`${polar(cx, cy, 100, windDir).x},${polar(cx, cy, 100, windDir).y} ${polar(cx, cy, 86, windDir - 8).x},${polar(cx, cy, 86, windDir - 8).y} ${polar(cx, cy, 86, windDir + 8).x},${polar(cx, cy, 86, windDir + 8).y}`}
                fill="var(--wind)"
              />
            </g>
          )}
          {currentDir != null && (
            <g>
              <line
                x1={cx}
                y1={cy}
                x2={polar(cx, cy, 70, currentDir).x}
                y2={polar(cx, cy, 70, currentDir).y}
                stroke="var(--current)"
                strokeWidth="2.4"
              />
              <circle cx={polar(cx, cy, 70, currentDir).x} cy={polar(cx, cy, 70, currentDir).y} r="3.5" fill="var(--current)" />
            </g>
          )}
          <circle cx={cx} cy={cy} r="34" fill="var(--panel)" stroke="var(--brass)" />
          <text x={cx} y={cy - 4} textAnchor="middle" fill="var(--text)" fontSize="16" fontFamily="var(--font-mono)">
            {formatNbNumber(windSpeed)}
          </text>
          <text x={cx} y={cy + 12} textAnchor="middle" fill="var(--muted)" fontSize="8">
            m/s
          </text>
        </svg>
        <canvas ref={canvasRef} className="compass-particles" />
      </div>
      <div className="legend">
        <span>
          <i className="swatch" style={{ background: "var(--wind)" }} />
          Vind fra {compassLabel(windDir)} · {beaufort ? `${beaufort.name} (${beaufort.force})` : "–"}
        </span>
        <span>
          <i className="swatch" style={{ background: "var(--wave)" }} />
          Sjø fra {compassLabel(waveDir)} · {formatNbNumber(waveHeight)} m
        </span>
        <span>
          <i className="swatch" style={{ background: "var(--current)" }} />
          Strøm mot {compassLabel(currentDir)} · {formatNbNumber(currentSpeed, 2)} m/s
        </span>
      </div>
    </div>
  );
}
