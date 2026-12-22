"use client";

import { useEffect, useRef, useState } from "react";
import { beaufortFromMs, compassLabel, msToKnots } from "@/lib/beaufort";
import { coordLabel, formatNbNumber, looksLikeCoordLabel } from "@/lib/format";
import { prefersReducedMotion, solarState } from "@/lib/solar";
import type { ThemeName, TripVerdict } from "@/lib/types";
import { DirArrow } from "./DirArrow";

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

type Drop = { x: number; y: number; vx: number; vy: number };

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

function flowDeg(fromDir: number | null): number {
  return fromDir == null ? 0 : (fromDir + 180) % 360;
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
    const drops: Drop[] = [];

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

    const paint = () => {
      if (!running) return;
      const p = propsRef.current;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      const solar = solarState(p.lat, p.lon);
      const cloud = (p.cloud ?? 40) / 100;
      const fog = (p.fog ?? 0) / 100;
      const reduced = prefersReducedMotion();
      if (!reduced) frame += 1;

      const night = solar.elevation < -0.8;
      const dusk = solar.elevation >= -6 && solar.elevation < 6;
      const dayTheme = p.theme === "dagslys";
      const redNight = p.theme === "rodnatt";
      const polar = solar.phase === "polar-night" || solar.elevation < -6;

      const skyTop = redNight ? "#050101" : polar ? (dayTheme ? "#6d8798" : "#0a1230") : night ? (dayTheme ? "#7fa3b6" : "#07101c") : dayTheme ? "#8eb9cf" : dusk ? "#1a3148" : "#0c2c46";
      const skyMid = redNight ? "#120404" : polar ? (dayTheme ? "#9bb0bc" : "#24325c") : night ? (dayTheme ? "#b7cdd8" : "#122033") : dayTheme ? "#c5dbe6" : dusk ? "#3a4d62" : "#1a4a68";
      const seaDeep = redNight ? "#0a0202" : dayTheme ? "#1d4e5e" : "#041820";

      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, skyTop);
      sky.addColorStop(0.46, skyMid);
      sky.addColorStop(1, seaDeep);
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      const horizon = h * 0.56;
      const glowX = dusk ? w * 0.72 : w * 0.5;
      const glow = ctx.createRadialGradient(glowX, horizon, 6, glowX, horizon, Math.max(w, h) * 0.78);
      if (redNight) {
        glow.addColorStop(0, "rgba(255, 70, 60, 0.16)");
        glow.addColorStop(1, "rgba(0,0,0,0)");
      } else if (polar) {
        glow.addColorStop(0, dayTheme ? "rgba(186, 210, 226, 0.34)" : "rgba(112, 132, 210, 0.42)");
        glow.addColorStop(0.38, dayTheme ? "rgba(120, 150, 170, 0.12)" : "rgba(48, 68, 128, 0.2)");
        glow.addColorStop(1, "rgba(0,0,0,0)");
      } else if (dusk) {
        glow.addColorStop(0, "rgba(255, 176, 104, 0.34)");
        glow.addColorStop(0.38, "rgba(120, 92, 88, 0.12)");
        glow.addColorStop(1, "rgba(0,0,0,0)");
      } else if (night) {
        glow.addColorStop(0, dayTheme ? "rgba(180, 210, 230, 0.16)" : "rgba(86, 128, 168, 0.2)");
        glow.addColorStop(1, "rgba(0,0,0,0)");
      } else {
        glow.addColorStop(0, dayTheme ? "rgba(255, 248, 230, 0.4)" : "rgba(176, 214, 228, 0.22)");
        glow.addColorStop(1, "rgba(0,0,0,0)");
      }
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      const veilA = ctx.createRadialGradient(w * 0.16, h * 0.18, 8, w * 0.16, h * 0.18, w * 0.5);
      veilA.addColorStop(0, polar ? "rgba(92, 118, 188, 0.14)" : "rgba(255,255,255,0.1)");
      veilA.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = veilA;
      ctx.fillRect(0, 0, w, h);

      if (solar.auroraHint && !dayTheme && !redNight) {
        const aurora = ctx.createLinearGradient(0, 0, w, h * 0.38);
        aurora.addColorStop(0, "rgba(70, 220, 170, 0)");
        aurora.addColorStop(0.45, "rgba(80, 230, 180, 0.09)");
        aurora.addColorStop(0.75, "rgba(90, 160, 255, 0.07)");
        aurora.addColorStop(1, "rgba(70, 220, 170, 0)");
        ctx.fillStyle = aurora;
        ctx.fillRect(0, 0, w, h * 0.4);
      }

      if (cloud > 0.12) {
        const veil = ctx.createLinearGradient(0, 0, 0, horizon);
        veil.addColorStop(0, `rgba(${dayTheme ? "230,238,242" : "150,176,190"}, ${0.05 + cloud * 0.14})`);
        veil.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = veil;
        ctx.fillRect(0, 0, w, horizon);
      }

      const seaGrad = ctx.createLinearGradient(0, horizon, 0, h);
      seaGrad.addColorStop(0, redNight ? "#240808" : dayTheme ? "#4a8798" : polar ? "#0c2230" : "#0a2a38");
      seaGrad.addColorStop(1, seaDeep);
      ctx.fillStyle = seaGrad;
      ctx.fillRect(0, horizon, w, h - horizon);

      const spec = ctx.createLinearGradient(0, horizon - 22, 0, horizon + 42);
      spec.addColorStop(0, "rgba(255,255,255,0)");
      spec.addColorStop(0.46, redNight ? "rgba(255,120,110,0.22)" : dusk ? "rgba(255, 196, 140, 0.3)" : polar ? "rgba(156, 176, 230, 0.28)" : "rgba(196, 226, 236, 0.28)");
      spec.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = spec;
      ctx.fillRect(0, horizon - 22, w, 64);

      const shimmer = reduced ? 0 : Math.sin(frame * 0.012) * 1.4;
      for (let i = 0; i < 8; i++) {
        const y = horizon + 6 + i * 7 + shimmer * (i % 2 === 0 ? 1 : -0.6);
        const alpha = (redNight ? 0.1 : 0.14) * (1 - i / 9);
        ctx.fillStyle = redNight ? `rgba(255, 120, 110, ${alpha})` : polar ? `rgba(168, 190, 230, ${alpha})` : `rgba(206, 232, 240, ${alpha})`;
        ctx.fillRect(0, y, w, 1.35);
      }

      const kind = precipKind(p.symbol, p.precip);
      if (kind !== "none") {
        while (drops.length < (kind === "snow" ? 28 : 36)) {
          drops.push({
            x: Math.random() * w,
            y: Math.random() * h,
            vx: kind === "snow" ? 0.15 : 0.35,
            vy: kind === "snow" ? 0.45 : 2.4,
          });
        }
        ctx.fillStyle = kind === "snow" ? "rgba(245,250,255,0.38)" : "rgba(190, 220, 235, 0.2)";
        for (const d of drops) {
          if (!reduced) {
            d.x += d.vx;
            d.y += d.vy;
            if (d.y > h) {
              d.y = -4;
              d.x = Math.random() * w;
            }
          }
          if (kind === "rain") ctx.fillRect(d.x, d.y, 0.7, 5);
          else {
            ctx.beginPath();
            ctx.arc(d.x, d.y, 1.05, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      if (fog > 0.05) {
        ctx.fillStyle = `rgba(210, 222, 228, ${Math.min(0.26, fog * 0.38)})`;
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
            <strong className="hero-metric">
              {formatNbNumber(props.windSpeed)}
              <DirArrow deg={flowDeg(props.windDir)} size={22} title={`Vind fra ${compassLabel(props.windDir)}`} />
            </strong>
            <em>m/s · kast {formatNbNumber(props.windGust)}</em>
            <em>fra {compassLabel(props.windDir)}</em>
          </div>
          <div>
            <span>Bølger</span>
            <strong className="hero-metric">
              {props.oceanAvailable ? formatNbNumber(props.waveHeight) : "–"}
              {props.oceanAvailable && <DirArrow deg={flowDeg(props.waveDir)} size={22} title={`Bølger fra ${compassLabel(props.waveDir)}`} />}
            </strong>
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
