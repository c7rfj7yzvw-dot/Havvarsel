"use client";

import { useEffect, useRef, useState } from "react";
import { beaufortFromMs, compassLabel, msToKnots } from "@/lib/beaufort";
import { coordLabel, formatNbNumber, looksLikeCoordLabel } from "@/lib/format";
import { prefersReducedMotion, solarState } from "@/lib/solar";
import type { ThemeName, TripVerdict } from "@/lib/types";

type Props = {
  lat: number;
  lon: number;
  placeName: string;
  placeSource: "preset" | "gps" | "search" | "map" | "favorite";
  theme: ThemeName;
  windSpeed: number | null;
  windGust: number | null;
  windDir: number | null;
  waveHeight: number | null;
  waveDir: number | null;
  currentSpeed: number | null;
  currentDir: number | null;
  airTemp: number | null;
  seaTemp: number | null;
  precip: number | null;
  cloud: number | null;
  fog: number | null;
  symbol: string | null;
  oceanAvailable: boolean;
  verdict: TripVerdict;
};

type Particle = { x: number; y: number; vx: number; vy: number };

function precipKind(symbol: string | null, precip: number | null): "none" | "rain" | "sleet" | "snow" {
  if (!precip || precip <= 0) return "none";
  const code = (symbol ?? "").toLowerCase();
  if (code.includes("snow")) return "snow";
  if (code.includes("sleet")) return "sleet";
  return "rain";
}

function heroTitle(placeName: string, source: Props["placeSource"]): string {
  if (looksLikeCoordLabel(placeName)) return source === "gps" ? "Min posisjon" : "Valgt punkt";
  return placeName;
}

export function OceanHero(props: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    let running = true;
    let frame = 0;
    const streaks: Particle[] = [];
    const drops: Particle[] = [];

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

    const paint = () => {
      if (!running) return;
      const p = propsRef.current;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      const solar = solarState(p.lat, p.lon);
      const wind = p.windSpeed ?? 0;
      const cloud = (p.cloud ?? 40) / 100;
      const fog = (p.fog ?? 0) / 100;
      const reduced = prefersReducedMotion();
      if (!reduced) frame += 1;
      const waves = p.oceanAvailable ? (p.waveHeight ?? 0.4) : Math.min(0.8, wind / 18);

      const night = solar.elevation < -0.8;
      const dusk = solar.elevation >= -6 && solar.elevation < 6;
      const dayTheme = p.theme === "dagslys";
      const redNight = p.theme === "rodnatt";

      const skyTop = redNight ? "#050101" : night ? (dayTheme ? "#7fa3b6" : "#03080f") : dayTheme ? "#8eb9cf" : dusk ? "#16344c" : "#0b2a44";
      const skyMid = redNight ? "#120404" : night ? (dayTheme ? "#b7cdd8" : "#0a1c2c") : dayTheme ? "#c5dbe6" : dusk ? "#2a5470" : "#164866";
      const sea = redNight ? "#1a0606" : night ? (dayTheme ? "#6f97a6" : "#04141c") : dayTheme ? "#3d7d90" : "#072430";

      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, skyTop);
      sky.addColorStop(0.48, skyMid);
      sky.addColorStop(1, sea);
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      const horizonY = h * 0.58;
      const glow = ctx.createRadialGradient(w * 0.5, horizonY, 8, w * 0.5, horizonY, Math.max(w, h) * 0.72);
      if (night) {
        glow.addColorStop(0, dayTheme ? "rgba(180, 210, 230, 0.18)" : "rgba(70, 140, 170, 0.22)");
        glow.addColorStop(1, "rgba(0, 0, 0, 0)");
      } else if (dusk) {
        glow.addColorStop(0, "rgba(255, 186, 120, 0.28)");
        glow.addColorStop(0.45, "rgba(90, 150, 180, 0.12)");
        glow.addColorStop(1, "rgba(0, 0, 0, 0)");
      } else {
        glow.addColorStop(0, dayTheme ? "rgba(255, 248, 230, 0.42)" : "rgba(170, 220, 235, 0.22)");
        glow.addColorStop(1, "rgba(0, 0, 0, 0)");
      }
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      const meshA = ctx.createRadialGradient(w * 0.18, h * 0.22, 10, w * 0.18, h * 0.22, w * 0.55);
      meshA.addColorStop(0, night ? "rgba(90, 160, 190, 0.16)" : "rgba(255, 255, 255, 0.16)");
      meshA.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = meshA;
      ctx.fillRect(0, 0, w, h);

      const meshB = ctx.createRadialGradient(w * 0.86, h * 0.18, 8, w * 0.86, h * 0.18, w * 0.48);
      meshB.addColorStop(0, dusk ? "rgba(255, 170, 110, 0.16)" : "rgba(80, 170, 190, 0.12)");
      meshB.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = meshB;
      ctx.fillRect(0, 0, w, h);

      if (cloud > 0.15) {
        const veil = ctx.createLinearGradient(0, 0, 0, h * 0.55);
        veil.addColorStop(0, `rgba(${dayTheme ? "230,238,242" : "150,176,190"}, ${0.06 + cloud * 0.16})`);
        veil.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = veil;
        ctx.fillRect(0, 0, w, h * 0.55);
      }

      if (solar.auroraHint && !dayTheme && !redNight) {
        const aurora = ctx.createLinearGradient(0, 0, w, h * 0.4);
        aurora.addColorStop(0, "rgba(70, 220, 170, 0)");
        aurora.addColorStop(0.4, "rgba(80, 230, 180, 0.10)");
        aurora.addColorStop(0.7, "rgba(90, 160, 255, 0.08)");
        aurora.addColorStop(1, "rgba(70, 220, 170, 0)");
        ctx.fillStyle = aurora;
        ctx.fillRect(0, 0, w, h * 0.42);
      }

      const horizon = h * 0.52;
      const seaGrad = ctx.createLinearGradient(0, horizon, 0, h);
      seaGrad.addColorStop(0, redNight ? "#2a0808" : dayTheme ? "#4f8ea0" : "#0a3140");
      seaGrad.addColorStop(1, redNight ? "#0a0202" : dayTheme ? "#1d4e5e" : "#031018");
      ctx.fillStyle = seaGrad;
      ctx.fillRect(0, horizon, w, h - horizon);

      const amp = 4 + waves * 7 + wind * 0.25;
      const layers = [
        { y: horizon + 8, a: amp * 0.55, f: 0.012, s: 0.018 + wind * 0.0015, color: redNight ? "rgba(255,90,80,0.28)" : "rgba(150, 210, 224, 0.38)" },
        { y: horizon + 28, a: amp * 0.85, f: 0.016, s: 0.024 + wind * 0.0018, color: redNight ? "rgba(180,30,28,0.48)" : dayTheme ? "rgba(24, 84, 104, 0.42)" : "rgba(18, 92, 112, 0.62)" },
        { y: horizon + 58, a: amp * 1.15, f: 0.01, s: 0.03 + wind * 0.002, color: redNight ? "rgba(90,12,12,0.7)" : dayTheme ? "rgba(12, 52, 68, 0.55)" : "rgba(6, 36, 50, 0.82)" },
      ];
      for (const layer of layers) {
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let x = 0; x <= w; x += 4) {
          const y =
            layer.y +
            Math.sin(x * layer.f + frame * layer.s) * layer.a +
            Math.sin(x * layer.f * 1.7 + frame * layer.s * 1.3) * layer.a * 0.35;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fillStyle = layer.color;
        ctx.fill();
      }
      ctx.strokeStyle = redNight ? "rgba(255,120,110,0.28)" : "rgba(220, 240, 246, 0.22)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 4) {
        const y = horizon + Math.sin(x * 0.014 + frame * 0.02) * (2 + waves * 2);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      const windTo = ((p.windDir ?? 0) + 180) % 360;
      const rad = ((windTo - 90) * Math.PI) / 180;
      if (wind >= 6) {
        spawn(streaks, Math.floor(10 + wind * 1.4), () => ({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: Math.cos(rad) * (0.35 + wind * 0.08),
          vy: Math.sin(rad) * (0.35 + wind * 0.08),
        }));
        ctx.strokeStyle = dayTheme ? "rgba(255,255,255,0.18)" : "rgba(190, 230, 240, 0.14)";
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
          ctx.lineTo(s.x - s.vx * 5, s.y - s.vy * 5);
          ctx.stroke();
        }
      }

      const kind = precipKind(p.symbol, p.precip);
      if (kind !== "none") {
        spawn(drops, kind === "snow" ? 36 : 48, () => ({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: kind === "snow" ? 0.2 : Math.cos(rad) * 0.8,
          vy: kind === "snow" ? 0.55 : 3.2 + (p.precip ?? 0),
        }));
        ctx.fillStyle = kind === "snow" ? "rgba(245,250,255,0.55)" : "rgba(190, 220, 235, 0.32)";
        for (const d of drops) {
          if (!reduced) {
            d.x += d.vx;
            d.y += d.vy;
            if (d.y > h) {
              d.y = -4;
              d.x = Math.random() * w;
            }
          }
          if (kind === "rain") ctx.fillRect(d.x, d.y, 0.8, 7);
          else {
            ctx.beginPath();
            ctx.arc(d.x, d.y, kind === "snow" ? 1.2 : 1, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      if (fog > 0.05) {
        ctx.fillStyle = `rgba(210, 222, 228, ${Math.min(0.28, fog * 0.4)})`;
        ctx.fillRect(0, 0, w, h);
      }

      const shade = ctx.createLinearGradient(0, h * 0.62, 0, h);
      shade.addColorStop(0, "rgba(4, 10, 16, 0)");
      shade.addColorStop(1, dayTheme ? "rgba(16, 36, 48, 0.18)" : "rgba(3, 8, 14, 0.28)");
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, w, h);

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
  const title = heroTitle(props.placeName, props.placeSource);
  const tempLine = [
    `Luft ${formatNbNumber(props.airTemp)}°`,
    props.oceanAvailable ? `Sjø ${formatNbNumber(props.seaTemp)}°` : null,
    solar.label,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <section className={`ocean-hero verdict-${props.verdict.level}`} data-testid="ocean-hero">
      <canvas ref={canvasRef} className="ocean-hero-canvas" aria-hidden="true" />
      <div className="ocean-hero-fade" aria-hidden="true" />
      <div className="ocean-hero-glass">
        <div className="ocean-hero-top">
          <div>
            <p className="hero-kicker">{tempLine}</p>
            <h2 className="hero-place">{title}</h2>
            <p className="hero-coords">{coordLabel(props.lat, props.lon)}</p>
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
            <em>m/s · kast {formatNbNumber(props.windGust)}</em>
            <em>fra {compassLabel(props.windDir)}</em>
          </div>
          <div>
            <span>Bølger</span>
            <strong>{props.oceanAvailable ? formatNbNumber(props.waveHeight) : "–"}</strong>
            <em>{props.oceanAvailable ? `m · fra ${compassLabel(props.waveDir)}` : "ingen data"}</em>
            <em>
              {props.oceanAvailable
                ? `strøm ${formatNbNumber(msToKnots(props.currentSpeed), 1)} kn mot ${compassLabel(props.currentDir)}`
                : "utenfor ocean-dekning"}
            </em>
          </div>
        </div>

        <div className={`hero-verdict ${props.verdict.level}`}>
          <p className="hero-verdict-copy">
            {props.verdict.summary} {props.verdict.worstParam}
          </p>
          <button type="button" className="hero-details-toggle" onClick={() => setOpen((value) => !value)} aria-expanded={open}>
            {open ? "Skjul vurdering" : "Vis vurdering"}
          </button>
          {open && (
            <div className="hero-details">
              <p className="meta">{props.verdict.peakLabel}</p>
              <ul>
                {props.verdict.reasons.slice(0, 4).map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
              <p className="tiny">Vurderingen bruker dine personlige planleggingsgrenser, ikke offisielle sikkerhetskrav.</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
