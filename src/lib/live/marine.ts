import { roundCoord } from "../format";
import type { HourlyPoint, MarineBundle, Snapshot } from "../types";
import { loadAlerts } from "./alerts";
import { loadLocationForecast } from "./forecast";
import { loadOceanForecast, mergeOcean } from "./ocean";
import { loadTide } from "./tide";

function densifyHourly(forecast: HourlyPoint[], oceanTimes: string[]): HourlyPoint[] {
  if (!forecast.length) return forecast;
  const byTime = new Map(forecast.map((p) => [p.time, p]));
  const times = new Set([...forecast.map((p) => p.time), ...oceanTimes]);
  const sortedForecast = [...forecast].sort((a, b) => a.time.localeCompare(b.time));

  const interpolate = (time: string): HourlyPoint => {
    const exact = byTime.get(time);
    if (exact) return exact;
    const t = new Date(time).getTime();
    let prev = sortedForecast[0];
    let next = sortedForecast[sortedForecast.length - 1];
    for (let i = 0; i < sortedForecast.length - 1; i++) {
      const a = new Date(sortedForecast[i].time).getTime();
      const b = new Date(sortedForecast[i + 1].time).getTime();
      if (t >= a && t <= b) {
        prev = sortedForecast[i];
        next = sortedForecast[i + 1];
        break;
      }
    }
    const span = new Date(next.time).getTime() - new Date(prev.time).getTime();
    const ratio = span <= 0 ? 0 : (t - new Date(prev.time).getTime()) / span;
    const mix = (a: number | null, b: number | null) => {
      if (a == null) return b;
      if (b == null) return a;
      return a + (b - a) * ratio;
    };
    return {
      time,
      windSpeed: mix(prev.windSpeed, next.windSpeed),
      windGust: mix(prev.windGust, next.windGust),
      windDir: prev.windDir,
      airTemp: mix(prev.airTemp, next.airTemp),
      precip: prev.precip,
      pressure: mix(prev.pressure, next.pressure),
      humidity: mix(prev.humidity, next.humidity),
      fog: mix(prev.fog, next.fog),
      cloud: mix(prev.cloud, next.cloud),
      symbol: prev.symbol,
      waveHeight: null,
      waveDir: null,
      wavePeriod: null,
      seaTemp: null,
      currentSpeed: null,
      currentDir: null,
    };
  };

  return [...times]
    .sort()
    .map((time) => interpolate(time))
    .filter((point) => {
      const t = new Date(point.time).getTime();
      const start = new Date(sortedForecast[0].time).getTime();
      const end = new Date(sortedForecast[sortedForecast.length - 1].time).getTime();
      return t >= start && t <= end;
    });
}

export async function loadMarineBundle(lat: number, lon: number): Promise<MarineBundle> {
  const roundedLat = roundCoord(lat);
  const roundedLon = roundCoord(lon);
  const [forecastResult, oceanResult, alertsResult, tideResult] = await Promise.allSettled([
    loadLocationForecast(roundedLat, roundedLon),
    loadOceanForecast(roundedLat, roundedLon),
    loadAlerts(roundedLat, roundedLon),
    loadTide(roundedLat, roundedLon),
  ]);

  if (forecastResult.status === "rejected") {
    throw forecastResult.reason instanceof Error
      ? forecastResult.reason
      : new Error("Kunne ikke hente Locationforecast.");
  }

  const forecast = forecastResult.value;
  const ocean =
    oceanResult.status === "fulfilled"
      ? oceanResult.value
      : {
          status: {
            available: false,
            reason: "Oceanforecast kunne ikke hentes akkurat nå.",
          },
          byTime: new Map(),
        };
  const alerts = alertsResult.status === "fulfilled" ? alertsResult.value : [];
  const tide =
    tideResult.status === "fulfilled"
      ? tideResult.value
      : {
          available: false,
          reason: "Kartverket tidevann kunne ikke hentes akkurat nå.",
          unit: "cm" as const,
          samples: [],
          extremes: [],
          currentCm: null,
          trend: "unknown" as const,
          nextHigh: null,
          nextLow: null,
        };

  const oceanTimes = [...ocean.byTime.keys()];
  const hourly = mergeOcean(densifyHourly(forecast.hourly, oceanTimes), ocean);

  return {
    lat: roundedLat,
    lon: roundedLon,
    fetchedAt: new Date().toISOString(),
    forecastUpdatedAt: forecast.updatedAt,
    ocean: ocean.status,
    hourly,
    alerts,
    tide,
    sources: {
      forecast: true,
      ocean: ocean.status.available,
      alerts: alertsResult.status === "fulfilled",
      tide: tide.available,
    },
  };
}

export async function loadSnapshot(lat: number, lon: number): Promise<Snapshot> {
  const bundle = await loadMarineBundle(lat, lon);
  const now = bundle.hourly[0];
  const severityRank = { red: 3, orange: 2, yellow: 1, unknown: 0 } as const;
  const worst = bundle.alerts.reduce<Snapshot["worstAlert"]>((acc, alert) => {
    if (!acc) return alert.severity;
    return severityRank[alert.severity] > severityRank[acc] ? alert.severity : acc;
  }, null);
  return {
    lat: bundle.lat,
    lon: bundle.lon,
    fetchedAt: bundle.fetchedAt,
    windSpeed: now?.windSpeed ?? null,
    windGust: now?.windGust ?? null,
    windDir: now?.windDir ?? null,
    waveHeight: now?.waveHeight ?? null,
    currentSpeed: now?.currentSpeed ?? null,
    oceanAvailable: bundle.ocean.available,
    alertCount: bundle.alerts.length,
    worstAlert: worst,
    verdict: null,
  };
}
