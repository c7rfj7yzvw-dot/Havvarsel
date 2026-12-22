"use client";

import { useEffect, useRef } from "react";
import { prefersReducedMotion } from "@/lib/solar";
import { sampleGrid, type GridSample } from "@/lib/live/wind-grid";

type Props = {
  enabled: boolean;
  mode: "wind" | "wave" | "current";
  grid: GridSample[];
  timeIndex: number;
  unproject: (x: number, y: number) => { lat: number; lon: number } | null;
};

type Particle = {
  x: number;
  y: number;
  age: number;
  life: number;
  px: number;
  py: number;
};

const PARTICLE_COUNT = 200;

function fieldStops(mode: Props["mode"]) {
  switch (mode) {
    case "current":
      return [
        [0, [20, 60, 90]],
        [0.3, [40, 160, 170]],
        [0.7, [210, 150, 70]],
      ] as Array<[number, number[]]>;
    case "wave":
      return [
        [0, [20, 70, 110]],
        [1, [40, 150, 140]],
        [2, [220, 160, 60]],
        [3.2, [200, 70, 140]],
      ] as Array<[number, number[]]>;
    case "wind":
      return [
        [0, [16, 48, 92]],
        [5, [30, 150, 170]],
        [10, [40, 160, 110]],
        [15, [220, 160, 50]],
        [20, [220, 110, 40]],
      ] as Array<[number, number[]]>;
    default: {
      const exhaustive: never = mode;
      return exhaustive;
    }
  }
}

function mixColor(speed: number, mode: Props["mode"], alpha: number) {
  const stops = fieldStops(mode);
  let i = 0;
  while (i < stops.length - 2 && speed > stops[i + 1][0]) i += 1;
  const a = stops[i];
  const b = stops[Math.min(stops.length - 1, i + 1)];
  const t = Math.min(1, Math.max(0, (speed - a[0]) / Math.max(0.001, b[0] - a[0])));
  const r = Math.round(a[1][0] + (b[1][0] - a[1][0]) * t);
  const g = Math.round(a[1][1] + (b[1][1] - a[1][1]) * t);
  const bl = Math.round(a[1][2] + (b[1][2] - a[1][2]) * t);
  return `rgba(${r}, ${g}, ${bl}, ${alpha})`;
}

function motionScale(mode: Props["mode"]) {
  switch (mode) {
    case "current":
      return 1.15;
    case "wave":
      return 0.95;
    case "wind":
      return 0.88;
    default: {
      const exhaustive: never = mode;
      return exhaustive;
    }
  }
}

function fitCanvas(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D) {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.max(1, Math.floor(rect.width * dpr));
  canvas.height = Math.max(1, Math.floor(rect.height * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function spawnParticle(): Particle {
  return {
    x: Math.random(),
    y: Math.random(),
    age: Math.random() * 18,
    life: 24 + Math.random() * 18,
    px: 0,
    py: 0,
  };
}

export function MapWindOverlay({ enabled, mode, grid, timeIndex, unproject }: Props) {
  const fieldRef = useRef<HTMLCanvasElement | null>(null);
  const trailRef = useRef<HTMLCanvasElement | null>(null);
  const live = useRef({ enabled, mode, grid, timeIndex, unproject });
  live.current = { enabled, mode, grid, timeIndex, unproject };

  useEffect(() => {
    const field = fieldRef.current;
    const trail = trailRef.current;
    if (!field || !trail) return;
    const fieldCtx = field.getContext("2d");
    const trailCtx = trail.getContext("2d");
    if (!fieldCtx || !trailCtx) return;

    let raf = 0;
    let lastMode = live.current.mode;
    let lastTime = live.current.timeIndex;
    const particles = Array.from({ length: PARTICLE_COUNT }, spawnParticle);

    const resize = () => {
      fitCanvas(field, fieldCtx);
      fitCanvas(trail, trailCtx);
      trailCtx.clearRect(0, 0, trail.clientWidth, trail.clientHeight);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(trail);

    const paint = () => {
      const state = live.current;
      const w = trail.clientWidth;
      const h = trail.clientHeight;
      fieldCtx.clearRect(0, 0, w, h);

      if (!state.enabled || state.grid.length < 4) {
        trailCtx.clearRect(0, 0, w, h);
        raf = requestAnimationFrame(paint);
        return;
      }

      if (state.mode !== lastMode || state.timeIndex !== lastTime) {
        trailCtx.clearRect(0, 0, w, h);
        lastMode = state.mode;
        lastTime = state.timeIndex;
      }

      const step = 18;
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          const latlon = state.unproject(x + step / 2, y + step / 2);
          const sample = latlon ? sampleGrid(state.grid, latlon.lat, latlon.lon, state.timeIndex, state.mode) : null;
          if (!sample) continue;
          fieldCtx.fillStyle = mixColor(sample.speed, state.mode, 0.26);
          fieldCtx.fillRect(x, y, step + 1, step + 1);
        }
      }
      fieldCtx.globalCompositeOperation = "destination-in";
      fieldCtx.fillStyle = "rgba(0, 0, 0, 0.88)";
      fieldCtx.fillRect(0, 0, w, h);
      fieldCtx.globalCompositeOperation = "source-over";

      const reduced = prefersReducedMotion();
      if (reduced) trailCtx.clearRect(0, 0, w, h);
      else {
        trailCtx.globalCompositeOperation = "destination-in";
        trailCtx.fillStyle = "rgba(0, 0, 0, 0.84)";
        trailCtx.fillRect(0, 0, w, h);
        trailCtx.globalCompositeOperation = "source-over";
      }

      trailCtx.lineCap = "round";
      trailCtx.lineJoin = "round";
      const scale = motionScale(state.mode);

      for (const p of particles) {
        const latlon = state.unproject(p.x * w, p.y * h);
        const sample = latlon ? sampleGrid(state.grid, latlon.lat, latlon.lon, state.timeIndex, state.mode) : null;
        const x = p.x * w;
        const y = p.y * h;
        if (!sample) continue;

        if (!reduced) {
          p.px = x;
          p.py = y;
          const mag = Math.hypot(sample.u, sample.v);
          const step = Math.max(1.05, mag * scale);
          const ux = mag > 0.05 ? sample.u / mag : 0;
          const vy = mag > 0.05 ? sample.v / mag : 0;
          p.x += (ux * step) / Math.max(w, 1);
          p.y -= (vy * step) / Math.max(h, 1);
          p.age += 1;
          if (p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1 || p.age > p.life) {
            const next = spawnParticle();
            p.x = next.x;
            p.y = next.y;
            p.age = 0;
            p.life = next.life;
            p.px = p.x * w;
            p.py = p.y * h;
            continue;
          }
        } else {
          p.px = x - sample.u * 1.2;
          p.py = y + sample.v * 1.2;
        }

        const fade = Math.min(1, p.age / 6) * Math.min(1, (p.life - p.age) / 8);
        const opacity = 0.7 + fade * 0.16;
        trailCtx.strokeStyle = mixColor(sample.speed, state.mode, opacity);
        trailCtx.lineWidth = state.mode === "current" ? 1.2 : 1.35;
        trailCtx.beginPath();
        trailCtx.moveTo(p.px, p.py);
        trailCtx.lineTo(p.x * w, p.y * h);
        trailCtx.stroke();
      }

      raf = requestAnimationFrame(paint);
    };

    raf = requestAnimationFrame(paint);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, []);

  return (
    <>
      <canvas ref={fieldRef} className={`map-wind-overlay ${enabled ? "on" : ""}`} aria-hidden="true" />
      <canvas ref={trailRef} className={`map-wind-overlay map-wind-trails ${enabled ? "on" : ""}`} aria-hidden="true" />
    </>
  );
}
