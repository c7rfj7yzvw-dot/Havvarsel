"use client";

import { useEffect, useRef } from "react";
import { prefersReducedMotion } from "@/lib/solar";
import { gridHasField, sampleGrid, type GridSample } from "@/lib/live/wind-grid";
import { windyRgb, type WindyLayer } from "@/lib/windy-palette";

type Props = {
  enabled: boolean;
  mode: WindyLayer;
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

const PARTICLE_COUNT = 380;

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
    age: Math.random() * 16,
    life: 30 + Math.random() * 15,
    px: 0,
    py: 0,
  };
}

function layerValue(mode: WindyLayer, speed: number) {
  return mode === "current" ? speed * 1.94384 : speed;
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

    const scratch = document.createElement("canvas");
    const scratchCtx = scratch.getContext("2d");
    if (!scratchCtx) return;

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

    const paintField = (state: typeof live.current, w: number, h: number) => {
      const cols = Math.max(24, Math.ceil(w / 6));
      const rows = Math.max(24, Math.ceil(h / 6));
      scratch.width = cols;
      scratch.height = rows;
      const image = scratchCtx.createImageData(cols, rows);
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const latlon = state.unproject(((x + 0.5) / cols) * w, ((y + 0.5) / rows) * h);
          const sample = latlon ? sampleGrid(state.grid, latlon.lat, latlon.lon, state.timeIndex, state.mode) : null;
          const i = (y * cols + x) * 4;
          if (!sample) {
            image.data[i + 3] = 0;
            continue;
          }
          const [r, g, b] = windyRgb(state.mode, layerValue(state.mode, sample.speed));
          image.data[i] = r;
          image.data[i + 1] = g;
          image.data[i + 2] = b;
          image.data[i + 3] = 255;
        }
      }
      scratchCtx.putImageData(image, 0, 0);
      fieldCtx.clearRect(0, 0, w, h);
      fieldCtx.imageSmoothingEnabled = true;
      fieldCtx.imageSmoothingQuality = "high";
      fieldCtx.drawImage(scratch, 0, 0, w, h);
    };

    const paint = () => {
      const state = live.current;
      const w = trail.clientWidth;
      const h = trail.clientHeight;

      if (!state.enabled) {
        fieldCtx.clearRect(0, 0, w, h);
        trailCtx.clearRect(0, 0, w, h);
        raf = requestAnimationFrame(paint);
        return;
      }

      if (state.grid.length < 4 || !gridHasField(state.grid, state.mode)) {
        raf = requestAnimationFrame(paint);
        return;
      }

      if (state.mode !== lastMode || state.timeIndex !== lastTime) {
        trailCtx.clearRect(0, 0, w, h);
        lastMode = state.mode;
        lastTime = state.timeIndex;
      }

      paintField(state, w, h);

      const reduced = prefersReducedMotion();
      if (reduced || state.mode === "temp") trailCtx.clearRect(0, 0, w, h);
      else {
        trailCtx.globalCompositeOperation = "destination-in";
        trailCtx.fillStyle = "rgba(0, 0, 0, 0.88)";
        trailCtx.fillRect(0, 0, w, h);
        trailCtx.globalCompositeOperation = "source-over";
      }

      if (state.mode !== "temp") {
        trailCtx.lineCap = "round";
        trailCtx.lineJoin = "round";
        trailCtx.strokeStyle = "rgba(255, 255, 255, 0.88)";
        trailCtx.fillStyle = "rgba(255, 255, 255, 0.9)";
        trailCtx.lineWidth = 1.5;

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
            const step = Math.max(1.15, mag * (state.mode === "current" ? 1.35 : 0.95));
            const ux = mag > 0.04 ? sample.u / mag : 0;
            const vy = mag > 0.04 ? sample.v / mag : 0;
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
            p.px = x - sample.u * 1.4;
            p.py = y + sample.v * 1.4;
          }

          const nx = p.x * w;
          const ny = p.y * h;
          if (state.mode === "wind") {
            const mx = (p.px + nx) / 2;
            const my = (p.py + ny) / 2;
            trailCtx.beginPath();
            trailCtx.moveTo(p.px, p.py);
            trailCtx.quadraticCurveTo(mx, my, nx, ny);
            trailCtx.stroke();
          } else if (state.mode === "wave") {
            const ang = Math.atan2(-(sample.v), sample.u);
            trailCtx.save();
            trailCtx.translate(nx, ny);
            trailCtx.rotate(ang);
            trailCtx.beginPath();
            trailCtx.moveTo(-4.5, -2.4);
            trailCtx.lineTo(0, 0);
            trailCtx.lineTo(-4.5, 2.4);
            trailCtx.stroke();
            trailCtx.restore();
          } else {
            const ang = Math.atan2(-(sample.v), sample.u);
            trailCtx.save();
            trailCtx.translate(nx, ny);
            trailCtx.rotate(ang);
            trailCtx.beginPath();
            trailCtx.moveTo(-5, 0);
            trailCtx.lineTo(4, 0);
            trailCtx.lineTo(1.2, -2.2);
            trailCtx.moveTo(4, 0);
            trailCtx.lineTo(1.2, 2.2);
            trailCtx.stroke();
            trailCtx.restore();
          }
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

  return (
    <>
      <canvas ref={fieldRef} className={`map-wind-overlay map-color-field ${enabled ? "on" : ""}`} aria-hidden="true" />
      <canvas ref={trailRef} className={`map-wind-overlay map-wind-trails ${enabled ? "on" : ""}`} aria-hidden="true" />
    </>
  );
}
