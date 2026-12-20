"use client";

import { beaufortFromMs, compassLabel } from "@/lib/beaufort";
import { formatNbNumber } from "@/lib/format";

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

function needle(cx: number, cy: number, deg: number, length: number, width: number) {
  const tip = polar(cx, cy, length, deg);
  const left = polar(cx, cy, width, deg - 90);
  const right = polar(cx, cy, width, deg + 90);
  const tail = polar(cx, cy, length * 0.28, deg + 180);
  return `${tip.x},${tip.y} ${left.x},${left.y} ${tail.x},${tail.y} ${right.x},${right.y}`;
}

export function CompassRose({ windDir, windSpeed, waveDir, waveHeight, currentDir, currentSpeed }: Props) {
  const cx = 170;
  const cy = 170;
  const beaufort = beaufortFromMs(windSpeed);
  const ticks = Array.from({ length: 72 }, (_, i) => i * 5);

  return (
    <div className="compass-wrap">
      <div className="compass-stage">
        <svg viewBox="0 0 340 340" role="img" aria-label="Kompass for vind, sjø og strøm">
          <defs>
            <radialGradient id="roseFace" cx="50%" cy="42%" r="64%">
              <stop offset="0%" stopColor="var(--panel-2)" />
              <stop offset="100%" stopColor="var(--inset)" />
            </radialGradient>
          </defs>
          <circle cx={cx} cy={cy} r="158" fill="none" stroke="var(--line)" strokeWidth="1" />
          <circle cx={cx} cy={cy} r="148" fill="url(#roseFace)" stroke="var(--hairline)" strokeWidth="0.8" />
          <circle cx={cx} cy={cy} r="112" fill="none" stroke="var(--hairline)" strokeWidth="0.7" />
          <circle cx={cx} cy={cy} r="78" fill="none" stroke="var(--hairline)" strokeWidth="0.6" />
          {ticks.map((deg) => {
            const major = deg % 30 === 0;
            const mid = deg % 10 === 0;
            const outer = polar(cx, cy, 146, deg);
            const inner = polar(cx, cy, major ? 128 : mid ? 134 : 139, deg);
            return (
              <line
                key={deg}
                x1={inner.x}
                y1={inner.y}
                x2={outer.x}
                y2={outer.y}
                stroke={deg % 90 === 0 ? "var(--brass)" : "var(--muted)"}
                strokeWidth={major ? 1.4 : 0.6}
                opacity={major ? 0.95 : 0.55}
              />
            );
          })}
          {[
            [0, "N"],
            [90, "Ø"],
            [180, "S"],
            [270, "V"],
          ].map(([deg, label]) => {
            const p = polar(cx, cy, 112, Number(deg));
            return (
              <text
                key={label}
                x={p.x}
                y={p.y}
                textAnchor="middle"
                dominantBaseline="middle"
                fill="var(--brass)"
                fontSize="15"
                fontFamily="var(--font-display)"
                letterSpacing="0.08em"
              >
                {label}
              </text>
            );
          })}
          {waveDir != null && (
            <polygon points={needle(cx, cy, waveDir, 86, 7)} fill="var(--wave)" opacity="0.88" />
          )}
          {currentDir != null && (
            <g>
              <line
                x1={cx}
                y1={cy}
                x2={polar(cx, cy, 68, currentDir).x}
                y2={polar(cx, cy, 68, currentDir).y}
                stroke="var(--current)"
                strokeWidth="1.6"
              />
              <polygon
                points={`${polar(cx, cy, 76, currentDir).x},${polar(cx, cy, 76, currentDir).y} ${polar(cx, cy, 64, currentDir - 7).x},${polar(cx, cy, 64, currentDir - 7).y} ${polar(cx, cy, 64, currentDir + 7).x},${polar(cx, cy, 64, currentDir + 7).y}`}
                fill="var(--current)"
              />
            </g>
          )}
          {windDir != null && (
            <polygon points={needle(cx, cy, windDir, 98, 6.5)} fill="var(--wind)" />
          )}
          <circle cx={cx} cy={cy} r="28" fill="var(--panel)" stroke="var(--hairline)" />
          <text x={cx} y={cy - 3} textAnchor="middle" fill="var(--text)" fontSize="15" fontFamily="var(--font-mono)">
            {formatNbNumber(windSpeed)}
          </text>
          <text x={cx} y={cy + 12} textAnchor="middle" fill="var(--muted)" fontSize="8">
            m/s
          </text>
        </svg>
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
