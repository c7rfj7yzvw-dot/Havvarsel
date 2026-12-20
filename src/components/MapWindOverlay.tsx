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

function colorFor(speed: number, mode: Props["mode"]) {
  if (mode === "current") {
    if (speed < 0.15) return "rgba(120, 210, 220, 0.85)";
    if (speed < 0.4) return "rgba(80, 190, 170, 0.9)";
    return "rgba(224, 161, 90, 0.95)";
  }
  if (mode === "wave") {
    if (speed < 0.6) return "rgba(90, 200, 210, 0.85)";
    if (speed < 1.4) return "rgba(90, 170, 120, 0.9)";
    if (speed < 2.4) return "rgba(232, 184, 74, 0.95)";
    return "rgba(220, 90, 160, 0.95)";
  }
  if (speed < 3) return "rgba(94, 200, 212, 0.8)";
  if (speed < 6) return "rgba(70, 180, 170, 0.88)";
  if (speed < 9) return "rgba(90, 180, 90, 0.9)";
  if (speed < 13) return "rgba(232, 184, 74, 0.95)";
  if (speed < 17) return "rgba(224, 122, 47, 0.95)";
  return "rgba(214, 70, 160, 0.95)";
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
    const particles = Array.from({ length: 420 }, () => ({
      x: Math.random(),
      y: Math.random(),
      age: Math.random() * 40,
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
      ctx.globalCompositeOperation = "destination-in";
      ctx.fillStyle = "rgba(0, 0, 0, 0.86)";
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = "source-over";
      if (state.enabled && state.grid.length >= 4) {
        ctx.lineCap = "round";
        for (const p of particles) {
          const latlon = state.unproject(p.x * w, p.y * h);
          const sample = latlon ? sampleGrid(state.grid, latlon.lat, latlon.lon, state.timeIndex, state.mode) : null;
          if (!prefersReducedMotion() && sample) {
            const scale = state.mode === "current" ? 18 : state.mode === "wave" ? 10 : 7;
            p.x += (sample.u * scale) / Math.max(w, 1) * 0.35;
            p.y -= (sample.v * scale) / Math.max(h, 1) * 0.35;
            p.age += 1;
            if (p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1 || p.age > 70) {
              p.x = Math.random();
              p.y = Math.random();
              p.age = 0;
            }
          }
          if (!sample) continue;
          const x = p.x * w;
          const y = p.y * h;
          const len = 8 + Math.min(18, sample.speed * (state.mode === "current" ? 16 : 1.4));
          const mag = Math.hypot(sample.u, sample.v) || 1;
          ctx.strokeStyle = colorFor(sample.speed, state.mode);
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x - (sample.u / mag) * len, y + (sample.v / mag) * len);
          ctx.stroke();
        }
      } else {
        ctx.clearRect(0, 0, w, h);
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
