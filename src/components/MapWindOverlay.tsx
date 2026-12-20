"use client";

import { useEffect, useRef } from "react";
import { prefersReducedMotion } from "@/lib/solar";

type Props = {
  enabled: boolean;
  windDir: number | null;
  windSpeed: number | null;
  waveDir: number | null;
  currentDir: number | null;
};

export function MapWindOverlay({ enabled, windDir, windSpeed, waveDir, currentDir }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const live = useRef({ enabled, windDir, windSpeed, waveDir, currentDir });
  live.current = { enabled, windDir, windSpeed, waveDir, currentDir };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    const particles = Array.from({ length: 90 }, () => ({
      x: Math.random(),
      y: Math.random(),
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
      if (state.enabled && state.windDir != null) {
        const to = ((state.windDir + 180) * Math.PI) / 180;
        const speed = 0.0018 + (state.windSpeed ?? 0) * 0.00035;
        const vx = Math.sin(to) * speed;
        const vy = -Math.cos(to) * speed;
        ctx.lineCap = "round";
        for (const p of particles) {
          if (!prefersReducedMotion()) {
            p.x += vx;
            p.y += vy;
            if (p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1) {
              p.x = Math.random();
              p.y = Math.random();
            }
          }
          const x = p.x * w;
          const y = p.y * h;
          ctx.strokeStyle = "rgba(6, 28, 40, 0.45)";
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x - vx * w * 22, y - vy * h * 22);
          ctx.stroke();
          ctx.strokeStyle = "rgba(230, 250, 255, 0.92)";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x - vx * w * 22, y - vy * h * 22);
          ctx.stroke();
        }

        const cx = w * 0.5;
        const cy = h * 0.5;
        const ring = (deg: number | null, color: string, radius: number) => {
          if (deg == null) return;
          const rad = ((deg - 90) * Math.PI) / 180;
          ctx.strokeStyle = color;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(cx, cy, radius, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(rad) * radius, cy + Math.sin(rad) * radius);
          ctx.stroke();
        };
        ring(state.windDir, "rgba(79, 210, 224, 0.9)", 34);
        ring(state.waveDir, "rgba(122, 162, 255, 0.85)", 48);
        ring(state.currentDir, "rgba(224, 161, 90, 0.9)", 62);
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
