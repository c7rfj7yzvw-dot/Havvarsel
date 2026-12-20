import { getJson } from "./http";

export type GridSample = {
  lat: number;
  lon: number;
  times: string[];
  windSpeed: Array<number | null>;
  windDir: Array<number | null>;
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

export async function loadWindGrid(
  bounds: { south: number; west: number; north: number; east: number },
  withOcean: boolean,
): Promise<GridSample[]> {
  const lats = [bounds.south, (bounds.south + bounds.north) / 2, bounds.north];
  const lons = [bounds.west, (bounds.west + bounds.east) / 2, bounds.east];
  const jobs: Array<Promise<GridSample>> = [];
  for (const lat of lats) {
    for (const lon of lons) {
      jobs.push(loadPoint(lat, lon, withOcean));
    }
  }
  const settled = await Promise.allSettled(jobs);
  return settled.filter((item): item is PromiseFulfilledResult<GridSample> => item.status === "fulfilled").map((item) => item.value);
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

function uv(speed: number, fromDir: number) {
  const to = ((fromDir + 180) * Math.PI) / 180;
  return { u: Math.sin(to) * speed, v: Math.cos(to) * speed };
}

export function sampleGrid(
  grid: GridSample[],
  lat: number,
  lon: number,
  timeIndex: number,
  field: "wind" | "wave" | "current",
): { u: number; v: number; speed: number } | null {
  if (grid.length < 4) return null;
  const lats = [...new Set(grid.map((p) => p.lat))].sort((a, b) => a - b);
  const lons = [...new Set(grid.map((p) => p.lon))].sort((a, b) => a - b);
  if (lats.length < 2 || lons.length < 2) return null;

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
  if (corners.some((c) => !c)) return null;

  const tx = (lonClamped - lons[j]) / Math.max(1e-6, lons[j + 1] - lons[j]);
  const ty = (latClamped - lats[i]) / Math.max(1e-6, lats[i + 1] - lats[i]);

  const vec = (sample: GridSample) => {
    const idx = Math.min(timeIndex, sample.times.length - 1);
    if (field === "wind") {
      const speed = sample.windSpeed[idx];
      const dir = sample.windDir[idx];
      if (speed == null || dir == null) return null;
      return uv(speed, dir);
    }
    if (field === "wave") {
      const speed = sample.waveHeight[idx];
      const dir = sample.waveDir[idx];
      if (speed == null || dir == null) return null;
      return uv(speed, dir);
    }
    const speed = sample.currentSpeed[idx];
    const dir = sample.currentDir[idx];
    if (speed == null || dir == null) return null;
    const rad = (dir * Math.PI) / 180;
    return { u: Math.sin(rad) * speed, v: Math.cos(rad) * speed };
  };

  const v00 = vec(corners[0]!);
  const v10 = vec(corners[1]!);
  const v01 = vec(corners[2]!);
  const v11 = vec(corners[3]!);
  if (!v00 || !v10 || !v01 || !v11) return null;
  const u = lerp(lerp(v00.u, v10.u, tx), lerp(v01.u, v11.u, tx), ty);
  const v = lerp(lerp(v00.v, v10.v, tx), lerp(v01.v, v11.v, tx), ty);
  return { u, v, speed: Math.hypot(u, v) };
}
