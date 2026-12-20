import type { BoatLimits, HourlyPoint, WeatherWindow } from "./types";

function withinLimits(point: HourlyPoint, limits: BoatLimits, oceanAvailable: boolean): boolean {
  if (point.windSpeed != null && point.windSpeed > limits.maxWind) return false;
  if (point.windGust != null && point.windGust > limits.maxGust) return false;
  if (oceanAvailable && point.waveHeight != null && point.waveHeight > limits.maxWave) return false;
  return point.windSpeed != null;
}

function hoursBetween(a: string, b: string): number {
  return Math.max(1, Math.round((new Date(b).getTime() - new Date(a).getTime()) / 3600000));
}

export function findWeatherWindows(
  hourly: HourlyPoint[],
  limits: BoatLimits,
  oceanAvailable: boolean,
  minHours = 3,
): WeatherWindow[] {
  const horizonEnd = Date.now() + 10 * 24 * 3600 * 1000;
  const series = hourly.filter((point) => new Date(point.time).getTime() <= horizonEnd);
  const windows: WeatherWindow[] = [];
  let startIdx: number | null = null;

  const closeWindow = (endIdx: number) => {
    if (startIdx == null) return;
    const slice = series.slice(startIdx, endIdx + 1);
    const start = slice[0].time;
    const last = slice[slice.length - 1].time;
    const step = slice.length > 1 ? hoursBetween(slice[0].time, slice[1].time) : 1;
    const end = new Date(new Date(last).getTime() + step * 3600000).toISOString();
    const hours = hoursBetween(start, end);
    if (hours >= minHours) {
      windows.push({
        start,
        end,
        hours,
        peakWind: maxOf(slice.map((p) => p.windSpeed)),
        peakGust: maxOf(slice.map((p) => p.windGust)),
        peakWave: maxOf(slice.map((p) => p.waveHeight)),
      });
    }
    startIdx = null;
  };

  for (let i = 0; i < series.length; i++) {
    if (withinLimits(series[i], limits, oceanAvailable)) {
      if (startIdx == null) startIdx = i;
    } else if (startIdx != null) {
      closeWindow(i - 1);
    }
  }
  if (startIdx != null) closeWindow(series.length - 1);

  return windows
    .sort((a, b) => b.hours - a.hours || (a.peakWind ?? 99) - (b.peakWind ?? 99))
    .slice(0, 8);
}

function maxOf(values: Array<number | null>): number | null {
  const nums = values.filter((v): v is number => typeof v === "number");
  return nums.length ? Math.max(...nums) : null;
}

export function pressureTrend(hourly: HourlyPoint[]): {
  trend: "rising" | "steady" | "falling" | "unknown";
  delta: number | null;
  current: number | null;
} {
  const current = hourly[0]?.pressure ?? null;
  if (current == null) return { trend: "unknown", delta: null, current };
  const target = Date.now() + 3 * 3600 * 1000;
  const later = hourly.reduce<HourlyPoint | null>((best, point) => {
    if (point.pressure == null) return best;
    if (!best) return point;
    const bestDt = Math.abs(new Date(best.time).getTime() - target);
    const dt = Math.abs(new Date(point.time).getTime() - target);
    return dt < bestDt ? point : best;
  }, null);
  if (!later?.pressure) return { trend: "unknown", delta: null, current };
  const delta = later.pressure - current;
  if (delta >= 1) return { trend: "rising", delta, current };
  if (delta <= -1) return { trend: "falling", delta, current };
  return { trend: "steady", delta, current };
}
