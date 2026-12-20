import type { HourlyPoint, OceanStatus } from "../types";
import { getJson } from "./http";

type OceanForecast = {
  geometry?: { coordinates?: number[] };
  properties?: {
    meta?: { updated_at?: string; error?: string };
    timeseries?: Array<{
      time: string;
      data?: { instant?: { details?: Record<string, number | undefined> } };
    }>;
  };
};

export type OceanSeries = {
  status: OceanStatus;
  byTime: Map<string, Pick<HourlyPoint, "waveHeight" | "waveDir" | "wavePeriod" | "seaTemp" | "currentSpeed" | "currentDir">>;
};

function num(value: number | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export async function loadOceanForecast(lat: number, lon: number): Promise<OceanSeries> {
  const url = `https://api.met.no/weatherapi/oceanforecast/2.0/complete?lat=${lat}&lon=${lon}`;
  try {
    const raw = await getJson<OceanForecast>(url);
    const error = raw.properties?.meta?.error;
    const series = raw.properties?.timeseries ?? [];
    if (error || series.length === 0) {
      return {
        status: {
          available: false,
          reason:
            "Oceanforecast har ingen sjødata for dette punktet. Velg et punkt i sjøen eller nærmere kysten — verdiene blir ikke anslått.",
        },
        byTime: new Map(),
      };
    }
    const byTime: OceanSeries["byTime"] = new Map();
    for (const entry of series) {
      const d = entry.data?.instant?.details ?? {};
      byTime.set(entry.time, {
        waveHeight: num(d.sea_surface_wave_height),
        waveDir: num(d.sea_surface_wave_from_direction),
        wavePeriod: num(d.sea_surface_wave_period) ?? num(d.sea_surface_wave_period_at_variance_spectral_density_maximum),
        seaTemp: num(d.sea_water_temperature),
        currentSpeed: num(d.sea_water_speed),
        currentDir: num(d.sea_water_to_direction),
      });
    }
    const coords = raw.geometry?.coordinates;
    return {
      status: {
        available: true,
        updatedAt: raw.properties?.meta?.updated_at,
        snappedLon: coords?.[0],
        snappedLat: coords?.[1],
      },
      byTime,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Ukjent feil";
    if (message.includes("422") || message.toLowerCase().includes("status 422")) {
      return {
        status: {
          available: false,
          reason: "Punktet ligger utenfor dekningsområdet til MET Oceanforecast 2.0.",
        },
        byTime: new Map(),
      };
    }
    throw err;
  }
}

export function mergeOcean(hourly: HourlyPoint[], ocean: OceanSeries): HourlyPoint[] {
  if (!ocean.status.available) return hourly;
  return hourly.map((point) => {
    const exact = ocean.byTime.get(point.time);
    if (exact) return { ...point, ...exact };
    const t = new Date(point.time).getTime();
    let best: { dt: number; value: NonNullable<ReturnType<OceanSeries["byTime"]["get"]>> } | null = null;
    for (const [time, value] of ocean.byTime) {
      const dt = Math.abs(new Date(time).getTime() - t);
      if (!best || dt < best.dt) best = { dt, value };
    }
    if (best && best.dt <= 90 * 60 * 1000) {
      return { ...point, ...best.value };
    }
    return point;
  });
}
