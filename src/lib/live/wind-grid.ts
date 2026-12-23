import { getJson } from "./http";

export type GridSample = {
  lat: number;
  lon: number;
  times: string[];
  windSpeed: Array<number | null>;
  windDir: Array<number | null>;
  airTemp: Array<number | null>;
  waveHeight: Array<number | null>;
  waveDir: Array<number | null>;
  currentSpeed: Array<number | null>;
  currentDir: Array<number | null>;
};

type CompactForecast = {
  properties?: {
    timeseries?: Array<{
      time: string;
      data?: { instant?: { details?: Record<string, number | undefined> } };
    }>;
  };
};

const cache = new Map<string, { savedAt: number; sample: GridSample }>();
const viewportCache = new Map<string, { savedAt: number; grid: GridSample[] }>();
const TTL = 20 * 60 * 1000;

function keyOf(lat: number, lon: number) {
  return `${lat.toFixed(2)},${lon.toFixed(2)}`;
}

function num(value: number | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

async function loadPoint(lat: number, lon: number, withOcean: boolean): Promise<GridSample> {
  const key = `${keyOf(lat, lon)}:${withOcean ? "o" : "w"}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.savedAt < TTL) return hit.sample;

  const forecast = await getJson<CompactForecast>(
    `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`,
  );
  const series = forecast.properties?.timeseries ?? [];
  const sample: GridSample = {
    lat,
    lon,
    times: series.map((entry) => entry.time),
    windSpeed: series.map((entry) => num(entry.data?.instant?.details?.wind_speed)),
    windDir: series.map((entry) => num(entry.data?.instant?.details?.wind_from_direction)),
    airTemp: series.map((entry) => num(entry.data?.instant?.details?.air_temperature)),
    waveHeight: series.map(() => null),
    waveDir: series.map(() => null),
    currentSpeed: series.map(() => null),
    currentDir: series.map(() => null),
  };

  if (withOcean) {
    try {
      const ocean = await getJson<CompactForecast>(
        `https://api.met.no/weatherapi/oceanforecast/2.0/complete?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`,
      );
      const oceanSeries = ocean.properties?.timeseries ?? [];
      sample.times.forEach((time, i) => {
        const t = new Date(time).getTime();
        let best: (typeof oceanSeries)[number] | null = null;
        let bestDt = Infinity;
        for (const entry of oceanSeries) {
          const dt = Math.abs(new Date(entry.time).getTime() - t);
          if (dt < bestDt) {
            bestDt = dt;
            best = entry;
          }
        }
        if (best && bestDt <= 90 * 60 * 1000) {
          const d = best.data?.instant?.details ?? {};
          sample.waveHeight[i] = num(d.sea_surface_wave_height);
          sample.waveDir[i] = num(d.sea_surface_wave_from_direction);
          sample.currentSpeed[i] = num(d.sea_water_speed);
          sample.currentDir[i] = num(d.sea_water_to_direction);
        }
      });
    } catch {
      // Leave ocean fields empty when the point is outside coverage.
    }
  }

  cache.set(key, { savedAt: Date.now(), sample });
  return sample;
}

function bucketKey(bounds: { south: number; west: number; north: number; east: number }, withOcean: boolean) {
  const round = (value: number) => (Math.round(value * 4) / 4).toFixed(2);
  return `${round(bounds.south)},${round(bounds.west)},${round(bounds.north)},${round(bounds.east)}:${withOcean ? "o" : "w"}`;
}

export async function loadWindGrid(
  bounds: { south: number; west: number; north: number; east: number },
  withOcean: boolean,
): Promise<GridSample[]> {
  const key = bucketKey(bounds, withOcean);
  const hit = viewportCache.get(key);
  if (hit && Date.now() - hit.savedAt < TTL) return hit.grid;

  const steps = 4;
  const lats = Array.from({ length: steps }, (_, i) => bounds.south + ((bounds.north - bounds.south) * i) / (steps - 1));
  const lons = Array.from({ length: steps }, (_, i) => bounds.west + ((bounds.east - bounds.west) * i) / (steps - 1));
  const points: Array<{ lat: number; lon: number }> = [];
  for (const lat of lats) {
    for (const lon of lons) points.push({ lat, lon });
  }
  const grid: GridSample[] = [];
  for (let i = 0; i < points.length; i += 3) {
    const batch = points.slice(i, i + 3);
    const settled = await Promise.allSettled(batch.map((point) => loadPoint(point.lat, point.lon, withOcean)));
    for (let j = 0; j < settled.length; j++) {
      const item = settled[j];
      if (item.status === "fulfilled") {
        grid.push(item.value);
        continue;
      }
      try {
        grid.push(await loadPoint(batch[j].lat, batch[j].lon, withOcean));
      } catch {
        // Keep going with the points that did load.
      }
    }
  }
  viewportCache.set(key, { savedAt: Date.now(), grid });
  return grid;
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

function sampleIdw(
  grid: GridSample[],
  lat: number,
  lon: number,
  timeIndex: number,
  field: "wind" | "wave" | "current" | "temp",
): { u: number; v: number; speed: number } | null {
  let wSum = 0;
  let u = 0;
  let v = 0;
  let speed = 0;
  for (const sample of grid) {
    const idx = Math.min(timeIndex, Math.max(0, sample.times.length - 1));
    let vec: { u: number; v: number; speed: number } | null = null;
    if (field === "wind") {
      const s = sample.windSpeed[idx];
      const dir = sample.windDir[idx];
      if (s != null && dir != null) vec = { ...uv(s, dir), speed: s };
    } else if (field === "temp") {
      const temp = sample.airTemp[idx];
      if (temp != null) vec = { u: 0, v: 0, speed: temp };
    } else if (field === "wave") {
      const s = sample.waveHeight[idx];
      const dir = sample.waveDir[idx];
      if (s != null && dir != null) vec = { ...uv(s, dir), speed: s };
    } else {
      const s = sample.currentSpeed[idx];
      const dir = sample.currentDir[idx];
      if (s != null && dir != null) {
        const rad = (dir * Math.PI) / 180;
        vec = { u: Math.sin(rad) * s, v: Math.cos(rad) * s, speed: s };
      }
    }
    if (!vec) continue;
    const dLat = sample.lat - lat;
    const dLon = sample.lon - lon;
    const w = 1 / Math.max(0.0008, dLat * dLat + dLon * dLon);
    wSum += w;
    u += vec.u * w;
    v += vec.v * w;
    speed += vec.speed * w;
  }
  if (!wSum) return null;
  return { u: u / wSum, v: v / wSum, speed: speed / wSum };
}

function uv(speed: number, fromDir: number) {
  const to = ((fromDir + 180) * Math.PI) / 180;
  return { u: Math.sin(to) * speed, v: Math.cos(to) * speed };
}

function samePoint(a: GridSample, b: GridSample) {
  return Math.abs(a.lat - b.lat) < 1e-6 && Math.abs(a.lon - b.lon) < 1e-6;
}

export function gridHasField(
  grid: GridSample[],
  field: "wind" | "wave" | "current" | "temp",
): boolean {
  return grid.some((sample) => {
    switch (field) {
      case "wind":
        return sample.windSpeed.some((value) => value != null);
      case "temp":
        return sample.airTemp.some((value) => value != null);
      case "wave":
        return sample.waveHeight.some((value) => value != null);
      case "current":
        return sample.currentSpeed.some((value) => value != null);
      default: {
        const exhaustive: never = field;
        return exhaustive;
      }
    }
  });
}

export function mergeOceanFields(base: GridSample[], extra: GridSample[]): GridSample[] {
  if (!extra.length) return base;
  return base.map((sample) => {
    const hit = extra.find((candidate) => samePoint(candidate, sample));
    if (!hit) return sample;
    return {
      ...sample,
      waveHeight: hit.waveHeight.some((value) => value != null) ? hit.waveHeight : sample.waveHeight,
      waveDir: hit.waveDir.some((value) => value != null) ? hit.waveDir : sample.waveDir,
      currentSpeed: hit.currentSpeed.some((value) => value != null) ? hit.currentSpeed : sample.currentSpeed,
      currentDir: hit.currentDir.some((value) => value != null) ? hit.currentDir : sample.currentDir,
    };
  });
}

export function sampleGrid(
  grid: GridSample[],
  lat: number,
  lon: number,
  timeIndex: number,
  field: "wind" | "wave" | "current" | "temp",
): { u: number; v: number; speed: number } | null {
  if (grid.length < 1) return null;
  const lats = [...new Set(grid.map((p) => p.lat))].sort((a, b) => a - b);
  const lons = [...new Set(grid.map((p) => p.lon))].sort((a, b) => a - b);
  if (lats.length < 2 || lons.length < 2 || grid.length < lats.length * lons.length) {
    return sampleIdw(grid, lat, lon, timeIndex, field);
  }

  const latClamped = Math.min(lats[lats.length - 1], Math.max(lats[0], lat));
  const lonClamped = Math.min(lons[lons.length - 1], Math.max(lons[0], lon));
  let i = 0;
  while (i < lats.length - 2 && latClamped > lats[i + 1]) i += 1;
  let j = 0;
  while (j < lons.length - 2 && lonClamped > lons[j + 1]) j += 1;

  const corners = [
    grid.find((p) => p.lat === lats[i] && p.lon === lons[j]),
    grid.find((p) => p.lat === lats[i] && p.lon === lons[j + 1]),
    grid.find((p) => p.lat === lats[i + 1] && p.lon === lons[j]),
    grid.find((p) => p.lat === lats[i + 1] && p.lon === lons[j + 1]),
  ];
  if (corners.some((c) => !c)) return sampleIdw(grid, lat, lon, timeIndex, field);

  const tx = (lonClamped - lons[j]) / Math.max(1e-6, lons[j + 1] - lons[j]);
  const ty = (latClamped - lats[i]) / Math.max(1e-6, lats[i + 1] - lats[i]);

  const vec = (sample: GridSample) => {
    const idx = Math.min(timeIndex, sample.times.length - 1);
    if (field === "wind") {
      const speed = sample.windSpeed[idx];
      const dir = sample.windDir[idx];
      if (speed == null || dir == null) return null;
      return { ...uv(speed, dir), speed };
    }
    if (field === "temp") {
      const temp = sample.airTemp[idx];
      if (temp == null) return null;
      return { u: 0, v: 0, speed: temp };
    }
    if (field === "wave") {
      const speed = sample.waveHeight[idx];
      const dir = sample.waveDir[idx];
      if (speed == null || dir == null) return null;
      return { ...uv(speed, dir), speed };
    }
    const speed = sample.currentSpeed[idx];
    const dir = sample.currentDir[idx];
    if (speed == null || dir == null) return null;
    const rad = (dir * Math.PI) / 180;
    return { u: Math.sin(rad) * speed, v: Math.cos(rad) * speed, speed };
  };

  const v00 = vec(corners[0]!);
  const v10 = vec(corners[1]!);
  const v01 = vec(corners[2]!);
  const v11 = vec(corners[3]!);
  if (!v00 || !v10 || !v01 || !v11) return sampleIdw(grid, lat, lon, timeIndex, field);
  const u = lerp(lerp(v00.u, v10.u, tx), lerp(v01.u, v11.u, tx), ty);
  const v = lerp(lerp(v00.v, v10.v, tx), lerp(v01.v, v11.v, tx), ty);
  if (field === "temp") {
    const speed = lerp(lerp(v00.speed, v10.speed, tx), lerp(v01.speed, v11.speed, tx), ty);
    return { u: 0, v: 0, speed };
  }
  return { u, v, speed: Math.hypot(u, v) };
}
