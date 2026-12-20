"use client";

import { useEffect, useRef } from "react";
import { beaufortFromMs, compassLabel } from "@/lib/beaufort";
import { formatNbNumber } from "@/lib/format";
import { prefersReducedMotion, solarState } from "@/lib/solar";
import type { ThemeName, TripVerdict } from "@/lib/types";

type Props = {
  lat: number;
  lon: number;
  placeName: string;
  theme: ThemeName;
  windSpeed: number | null;
  windDir: number | null;
  waveHeight: number | null;
  waveDir: number | null;
  precip: number | null;
  cloud: number | null;
  fog: number | null;
  symbol: string | null;
  oceanAvailable: boolean;
  verdict: TripVerdict;
};

type Particle = { x: number; y: number; vx: number; vy: number; life: number; size: number };

function precipKind(symbol: string | null, precip: number | null): "none" | "rain" | "sleet" | "snow" {
  if (!precip || precip <= 0) return "none";
  const code = (symbol ?? "").toLowerCase();
  if (code.includes("snow")) return "snow";
  if (code.includes("sleet")) return "sleet";
  return "rain";
}

export function OceanHero(props: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let frame = 0;
    let raf = 0;
    let running = true;
    const streaks: Particle[] = [];
    const drops: Particle[] = [];
    const foam: Particle[] = [];

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    const spawn = (list: Particle[], count: number, factory: () => Particle) => {
      while (list.length < count) list.push(factory());
      if (list.length > count) list.length = count;
    };

    const drawBoat = (w: number, horizon: number, pitch: number, roll: number, theme: ThemeName) => {
      ctx.save();
      ctx.translate(w * 0.7, horizon + 26 + Math.sin(frame / 18) * (3 + Math.abs(pitch) * 10));
      ctx.rotate(((pitch + roll) * Math.PI) / 180);
      ctx.scale(1.35, 1.35);
      ctx.fillStyle = theme === "dagslys" ? "rgba(12, 28, 40, 0.9)" : "rgba(4, 10, 16, 0.94)";
      ctx.beginPath();
      ctx.moveTo(-38, 8);
      ctx.lineTo(34, 8);
      ctx.lineTo(24, 18);
      ctx.lineTo(-28, 18);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(-8, -18, 16, 26);
      ctx.fillStyle = "rgba(232, 241, 246, 0.85)";
      ctx.fillRect(-5, -12, 4, 4);
      ctx.fillRect(2, -12, 4, 4);
      ctx.fillStyle = theme === "dagslys" ? "rgba(10, 92, 104, 0.95)" : "rgba(79, 210, 224, 0.9)";
      ctx.fillRect(-2, -32, 3, 16);
      ctx.beginPath();
      ctx.moveTo(1, -32);
      ctx.lineTo(20, -20);
      ctx.lineTo(1, -17);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    const paint = () => {
      if (!running) return;
      const p = propsRef.current;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      const solar = solarState(p.lat, p.lon);
      const wind = p.windSpeed ?? 0;
      const waves = p.oceanAvailable ? (p.waveHeight ?? 0.3) : Math.min(0.6, wind / 20);
      const cloud = (p.cloud ?? 40) / 100;
      const fog = (p.fog ?? 0) / 100;
      const horizon = h * 0.46;
      const reduced = prefersReducedMotion();
      if (!reduced) frame += 1;

      const night = solar.elevation < -0.8;
      const skyTop = night
        ? p.theme === "dagslys"
          ? "#1b3144"
          : "#02070d"
        : p.theme === "dagslys"
          ? "#7eb7d4"
          : "#0a2740";
      const skyHorizon = night
        ? p.theme === "dagslys"
          ? "#4d6d82"
          : "#123044"
        : p.theme === "dagslys"
          ? "#d7e7ef"
          : "#1d4d66";
      const seaDeep = p.theme === "dagslys" ? "#1d5d73" : "#041820";
      const seaLite = p.theme === "dagslys" ? "#3d8aa0" : "#0d3a4c";

      const sky = ctx.createLinearGradient(0, 0, 0, horizon);
      sky.addColorStop(0, skyTop);
      sky.addColorStop(1, skyHorizon);
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      if (night) {
        ctx.fillStyle = "rgba(230, 240, 255, 0.7)";
        for (let i = 0; i < 42; i++) {
          const sx = ((i * 97) % 1000) / 1000 * w;
          const sy = ((i * 53) % 400) / 400 * horizon * 0.9;
          ctx.globalAlpha = 0.25 + ((i * 13) % 10) / 20;
          ctx.fillRect(sx, sy, 1.2, 1.2);
        }
        ctx.globalAlpha = 1;
      }

      if (solar.auroraHint) {
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.strokeStyle = i === 1 ? "rgba(90, 255, 190, 0.18)" : "rgba(120, 180, 255, 0.12)";
          ctx.lineWidth = 18;
          ctx.moveTo(0, 40 + i * 18);
          for (let x = 0; x <= w; x += 16) {
            ctx.lineTo(x, 50 + i * 16 + Math.sin(x / 70 + frame / 50 + i) * 16);
          }
          ctx.stroke();
        }
      }

      if (solar.elevation > -4) {
        const sunY = horizon - Math.max(8, solar.elevation * 3.2);
        const sunX = w * 0.22;
        const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 90);
        glow.addColorStop(0, night ? "rgba(255, 196, 120, 0.35)" : "rgba(255, 236, 180, 0.85)");
        glow.addColorStop(1, "rgba(255, 220, 140, 0)");
        ctx.fillStyle = glow;
        ctx.fillRect(sunX - 90, sunY - 90, 180, 180);
      }

      ctx.fillStyle = `rgba(${p.theme === "dagslys" ? "230,238,242" : "180,200,214"}, ${0.12 + cloud * 0.38})`;
      for (let i = 0; i < 5; i++) {
        const cx = ((frame * (0.08 + i * 0.02) + i * 180) % (w + 160)) - 80;
        const cy = 36 + i * 16;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 70 + cloud * 40, 16 + cloud * 10, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      const sea = ctx.createLinearGradient(0, horizon - 8, 0, h);
      sea.addColorStop(0, seaLite);
      sea.addColorStop(0.35, p.theme === "dagslys" ? "#246f84" : "#0a3142");
      sea.addColorStop(1, seaDeep);
      ctx.fillStyle = sea;
      ctx.fillRect(0, horizon - 8, w, h - horizon + 8);

      const amp = 10 + waves * 16;
      const speed = 0.02 + wind * 0.0028;
      const layers = [
        { color: p.theme === "dagslys" ? "rgba(36, 118, 138, 0.72)" : "rgba(28, 108, 128, 0.7)", a: amp * 0.5, f: 0.011, s: speed * 0.65, y: horizon + 6 },
        { color: p.theme === "dagslys" ? "rgba(22, 92, 112, 0.82)" : "rgba(14, 78, 98, 0.84)", a: amp * 0.8, f: 0.016, s: speed, y: horizon + 34 },
        { color: p.theme === "dagslys" ? "rgba(12, 64, 82, 0.92)" : "rgba(5, 38, 52, 0.94)", a: amp * 1.15, f: 0.009, s: speed * 1.2, y: horizon + 72 },
        { color: p.theme === "dagslys" ? "rgba(8, 42, 56, 0.96)" : "rgba(2, 18, 28, 0.97)", a: amp * 1.35, f: 0.013, s: speed * 1.45, y: horizon + 118 },
      ];
      for (const layer of layers) {
        ctx.beginPath();
        ctx.moveTo(0, h);
        const crest: Array<{ x: number; y: number }> = [];
        for (let x = 0; x <= w; x += 3) {
          const y =
            layer.y +
            Math.sin(x * layer.f + frame * layer.s) * layer.a +
            Math.sin(x * layer.f * 1.85 + frame * layer.s * 1.35) * layer.a * 0.38;
          crest.push({ x, y });
          ctx.lineTo(x, y);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fillStyle = layer.color;
        ctx.fill();
        ctx.beginPath();
        crest.forEach((pt, i) => (i ? ctx.lineTo(pt.x, pt.y) : ctx.moveTo(pt.x, pt.y)));
        ctx.strokeStyle = "rgba(210, 236, 244, 0.28)";
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }

      const whitecap = Math.min(1, Math.max(0, (wind - 8) / 12 + (waves - 1.4) / 3));
      if (whitecap > 0.05) {
        spawn(foam, Math.floor(18 + whitecap * 40), () => ({
          x: Math.random() * w,
          y: horizon + 20 + Math.random() * (h - horizon - 30),
          vx: 0.4 + wind * 0.04,
          vy: 0,
          life: Math.random(),
          size: 1 + Math.random() * 2.4,
        }));
        ctx.fillStyle = `rgba(236, 246, 250, ${0.25 + whitecap * 0.45})`;
        for (const bit of foam) {
          if (!reduced) {
            bit.x += bit.vx;
            bit.life += 0.01;
            if (bit.x > w + 8) bit.x = -8;
          }
          ctx.globalAlpha = 0.35 + Math.sin(bit.life * 6) * 0.25;
          ctx.fillRect(bit.x, bit.y + Math.sin(bit.x / 18 + frame / 12) * 3, bit.size * 3, 1.2);
        }
        ctx.globalAlpha = 1;
      }

      const windTo = ((p.windDir ?? 0) + 180) % 360;
      const rad = ((windTo - 90) * Math.PI) / 180;
      spawn(streaks, Math.floor(24 + wind * 3), () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: Math.cos(rad) * (0.8 + wind * 0.18),
        vy: Math.sin(rad) * (0.8 + wind * 0.18),
        life: Math.random() * 40,
        size: 8 + wind,
      }));
      ctx.strokeStyle = p.theme === "dagslys" ? "rgba(255,255,255,0.28)" : "rgba(190, 230, 240, 0.22)";
      ctx.lineWidth = 1;
      for (const s of streaks) {
        if (!reduced) {
          s.x += s.vx;
          s.y += s.vy;
          if (s.x < -20 || s.x > w + 20 || s.y < -20 || s.y > h + 20) {
            s.x = Math.random() * w;
            s.y = Math.random() * h;
          }
        }
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x - s.vx * 4, s.y - s.vy * 4);
        ctx.stroke();
      }

      const kind = precipKind(p.symbol, p.precip);
      if (kind !== "none") {
        spawn(drops, kind === "snow" ? 50 : 70, () => ({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: kind === "snow" ? 0.3 : Math.cos(rad) * 1.4,
          vy: kind === "snow" ? 0.8 : 4 + (p.precip ?? 0),
          life: 1,
          size: kind === "snow" ? 1.8 : 1.1,
        }));
        ctx.fillStyle = kind === "snow" ? "rgba(245,250,255,0.8)" : "rgba(190, 220, 235, 0.55)";
        for (const d of drops) {
          if (!reduced) {
            d.x += d.vx;
            d.y += d.vy;
            if (d.y > h) {
              d.y = -4;
              d.x = Math.random() * w;
            }
          }
          if (kind === "rain") {
            ctx.fillRect(d.x, d.y, 1, 8);
          } else {
            ctx.beginPath();
            ctx.arc(d.x, d.y, d.size, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      const pitch = Math.sin(frame / 16) * Math.min(10, 1.5 + waves * 2.4);
      const roll = Math.cos(frame / 21) * Math.min(8, waves * 1.8);
      drawBoat(w, horizon, pitch, roll, p.theme);

      if (fog > 0.05) {
        ctx.fillStyle = `rgba(210, 222, 228, ${Math.min(0.45, fog * 0.55)})`;
        ctx.fillRect(0, 0, w, h);
      }

      raf = requestAnimationFrame(paint);
    };

    const onVis = () => {
      running = document.visibilityState === "visible";
      if (running) raf = requestAnimationFrame(paint);
    };
    document.addEventListener("visibilitychange", onVis);
    raf = requestAnimationFrame(paint);

    return () => {
      running = false;
      cancelAnimationFrame(raf);
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  const beaufort = beaufortFromMs(props.windSpeed);
  const solar = solarState(props.lat, props.lon);

  return (
    <section className={`ocean-hero verdict-${props.verdict.level}`} data-testid="ocean-hero">
      <canvas ref={canvasRef} className="ocean-hero-canvas" aria-hidden="true" />
      <div className="ocean-hero-glass">
        <div className="ocean-hero-top">
          <div>
            <p className="hero-kicker">{solar.label} · {formatNbNumber(solar.elevation, 0)}°</p>
            <h2 className="hero-place">{props.placeName}</h2>
            <p className="hero-sub">
              {beaufort ? `${beaufort.name} · Beaufort ${beaufort.force}` : "Vind ukjent"} · fra {compassLabel(props.windDir)}
            </p>
          </div>
          <div className={`hero-badge ${props.verdict.level}`}>{props.verdict.title}</div>
        </div>
        <div className="hero-numbers">
          <div>
            <span>Vind</span>
            <strong>{formatNbNumber(props.windSpeed)}</strong>
            <em>m/s</em>
          </div>
          <div>
            <span>Bølger</span>
            <strong>{props.oceanAvailable ? formatNbNumber(props.waveHeight) : "–"}</strong>
            <em>{props.oceanAvailable ? "m" : "ingen data"}</em>
          </div>
          <div>
            <span>Retning</span>
            <strong>{compassLabel(props.windDir)}</strong>
            <em>{props.waveDir != null ? `sjø fra ${compassLabel(props.waveDir)}` : "vind"}</em>
          </div>
        </div>
        <p className="hero-verdict-copy">{props.verdict.summary} {props.verdict.worstParam}</p>
      </div>
    </section>
  );
}
