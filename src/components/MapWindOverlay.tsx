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
  px: number;
  py: number;
};

function fieldColor(speed: number, mode: Props["mode"]) {
  const stops =
    mode === "current"
      ? [
          [0, [20, 60, 90]],
          [0.3, [40, 160, 170]],
          [0.7, [210, 150, 70]],
        ]
      : mode === "wave"
        ? [
            [0, [20, 70, 110]],
            [1, [40, 150, 140]],
            [2, [220, 160, 60]],
            [3.2, [200, 70, 140]],
          ]
        : [
            [0, [16, 48, 92]],
            [4, [30, 150, 170]],
            [8, [40, 160, 110]],
            [12, [220, 160, 50]],
            [16, [220, 110, 40]],
            [22, [190, 50, 140]],
          ];
  let i = 0;
  while (i < stops.length - 2 && speed > (stops[i + 1][0] as number)) i += 1;
  const a = stops[i];
  const b = stops[Math.min(stops.length - 1, i + 1)];
  const t = Math.min(1, Math.max(0, (speed - (a[0] as number)) / Math.max(0.001, (b[0] as number) - (a[0] as number))));
  const ca = a[1] as number[];
  const cb = b[1] as number[];
  const r = Math.round(ca[0] + (cb[0] - ca[0]) * t);
  const g = Math.round(ca[1] + (cb[1] - ca[1]) * t);
  const bl = Math.round(ca[2] + (cb[2] - ca[2]) * t);
  return `rgba(${r}, ${g}, ${bl}, 0.28)`;
}

function motionScale(mode: Props["mode"]) {
  switch (mode) {
    case "current":
      return 0.9;
    case "wave":
      return 0.62;
    case "wind":
      return 0.52;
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
    const particles: Particle[] = Array.from({ length: 280 }, () => ({
      x: Math.random(),
      y: Math.random(),
      age: Math.random() * 50,
      px: 0,
      py: 0,
    }));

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

      const step = 16;
      for (let y = 0; y < h; y += step) {
        for (let x = 0; x < w; x += step) {
          const latlon = state.unproject(x + step / 2, y + step / 2);
          const sample = latlon ? sampleGrid(state.grid, latlon.lat, latlon.lon, state.timeIndex, state.mode) : null;
          if (!sample) continue;
          fieldCtx.fillStyle = fieldColor(sample.speed, state.mode);
          fieldCtx.fillRect(x, y, step + 1, step + 1);
        }
      }
      fieldCtx.globalCompositeOperation = "destination-in";
      fieldCtx.fillStyle = "rgba(0, 0, 0, 0.92)";
      fieldCtx.fillRect(0, 0, w, h);
      fieldCtx.globalCompositeOperation = "source-over";

      const reduced = prefersReducedMotion();
      if (reduced) trailCtx.clearRect(0, 0, w, h);
      else {
        trailCtx.globalCompositeOperation = "destination-out";
        trailCtx.fillStyle = "rgba(0, 0, 0, 0.11)";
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
          p.x += (sample.u * scale) / Math.max(w, 1);
          p.y -= (sample.v * scale) / Math.max(h, 1);
          p.age += 1;
          if (p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1 || p.age > 72) {
            p.x = Math.random();
            p.y = Math.random();
            p.age = 0;
            p.px = p.x * w;
            p.py = p.y * h;
            continue;
          }
        } else {
          p.px = x - sample.u * 1.8;
          p.py = y + sample.v * 1.8;
        }

        const nx = p.x * w;
        const ny = p.y * h;
        const mx = (p.px + nx) / 2 + sample.v * 0.35;
        const my = (p.py + ny) / 2 - sample.u * 0.35;
        const alpha = Math.min(0.96, 0.5 + sample.speed / 26);
        trailCtx.strokeStyle = `rgba(236, 250, 255, ${alpha})`;
        trailCtx.lineWidth = state.mode === "current" ? 1.5 : 1.85;
        trailCtx.beginPath();
        trailCtx.moveTo(p.px, p.py);
        trailCtx.quadraticCurveTo(mx, my, nx, ny);
        trailCtx.stroke();
        trailCtx.fillStyle = `rgba(255, 255, 255, ${Math.min(1, alpha + 0.08)})`;
        trailCtx.beginPath();
        trailCtx.arc(nx, ny, state.mode === "current" ? 1.05 : 1.2, 0, Math.PI * 2);
        trailCtx.fill();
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
