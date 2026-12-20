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

export function MapWindOverlay({ enabled, mode, grid, timeIndex, unproject }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const live = useRef({ enabled, mode, grid, timeIndex, unproject });
  live.current = { enabled, mode, grid, timeIndex, unproject };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    const particles = Array.from({ length: 280 }, () => ({
      x: Math.random(),
      y: Math.random(),
      age: Math.random() * 40,
      px: 0,
      py: 0,
    }));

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
      const state = live.current;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      ctx.clearRect(0, 0, w, h);
      if (state.enabled && state.grid.length >= 4) {
        const step = 16;
        for (let y = 0; y < h; y += step) {
          for (let x = 0; x < w; x += step) {
            const latlon = state.unproject(x + step / 2, y + step / 2);
            const sample = latlon ? sampleGrid(state.grid, latlon.lat, latlon.lon, state.timeIndex, state.mode) : null;
            if (!sample) continue;
            ctx.fillStyle = fieldColor(sample.speed, state.mode);
            ctx.fillRect(x, y, step + 1, step + 1);
          }
        }

        ctx.globalCompositeOperation = "destination-in";
        ctx.fillStyle = "rgba(0, 0, 0, 0.92)";
        ctx.fillRect(0, 0, w, h);
        ctx.globalCompositeOperation = "source-over";

        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        for (const p of particles) {
          const latlon = state.unproject(p.x * w, p.y * h);
          const sample = latlon ? sampleGrid(state.grid, latlon.lat, latlon.lon, state.timeIndex, state.mode) : null;
          const x = p.x * w;
          const y = p.y * h;
          if (!prefersReducedMotion() && sample) {
            const scale = state.mode === "current" ? 14 : state.mode === "wave" ? 8 : 6;
            p.px = x;
            p.py = y;
            p.x += (sample.u * scale) / Math.max(w, 1) * 0.42;
            p.y -= (sample.v * scale) / Math.max(h, 1) * 0.42;
            p.age += 1;
            if (p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1 || p.age > 64) {
              p.x = Math.random();
              p.y = Math.random();
              p.age = 0;
              p.px = p.x * w;
              p.py = p.y * h;
            }
          }
          if (!sample) continue;
          const nx = p.x * w;
          const ny = p.y * h;
          const mx = (p.px + nx) / 2 + sample.v * 0.8;
          const my = (p.py + ny) / 2 - sample.u * 0.8;
          ctx.strokeStyle = "rgba(236, 250, 255, 0.92)";
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(p.px, p.py);
          ctx.quadraticCurveTo(mx, my, nx, ny);
          ctx.stroke();
        }
      }
      raf = requestAnimationFrame(paint);
    };
    raf = requestAnimationFrame(paint);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, []);

  return <canvas ref={canvasRef} className={`map-wind-overlay ${enabled ? "on" : ""}`} aria-hidden="true" />;
}
