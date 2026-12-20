import type { HourlyPoint } from "../types";
import { getJson } from "./http";

type InstantDetails = Record<string, number | undefined>;

type Timeseries = {
  time: string;
  data: {
    instant?: { details?: InstantDetails };
    next_1_hours?: { summary?: { symbol_code?: string }; details?: InstantDetails };
    next_6_hours?: { summary?: { symbol_code?: string }; details?: InstantDetails };
    next_12_hours?: { summary?: { symbol_code?: string }; details?: InstantDetails };
  };
};

type LocationForecast = {
  properties?: {
    meta?: { updated_at?: string };
    timeseries?: Timeseries[];
  };
};

function num(value: number | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export async function loadLocationForecast(lat: number, lon: number): Promise<{
  updatedAt: string | null;
  hourly: HourlyPoint[];
}> {
  const url = `https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=${lat}&lon=${lon}`;
  const raw = await getJson<LocationForecast>(url);
  const series = raw.properties?.timeseries ?? [];
  const hourly: HourlyPoint[] = series.map((entry) => {
    const instant = entry.data.instant?.details ?? {};
    const next1 = entry.data.next_1_hours;
    const next6 = entry.data.next_6_hours;
    const precip =
      num(next1?.details?.precipitation_amount) ?? num(next6?.details?.precipitation_amount);
    const symbol = next1?.summary?.symbol_code ?? next6?.summary?.symbol_code ?? entry.data.next_12_hours?.summary?.symbol_code ?? null;
    return {
      time: entry.time,
      windSpeed: num(instant.wind_speed),
      windGust: num(instant.wind_speed_of_gust),
      windDir: num(instant.wind_from_direction),
      airTemp: num(instant.air_temperature),
      precip,
      pressure: num(instant.air_pressure_at_sea_level),
      humidity: num(instant.relative_humidity),
      fog: num(instant.fog_area_fraction),
      cloud: num(instant.cloud_area_fraction),
      symbol,
      waveHeight: null,
      waveDir: null,
      wavePeriod: null,
      seaTemp: null,
      currentSpeed: null,
      currentDir: null,
    };
  });
  return {
    updatedAt: raw.properties?.meta?.updated_at ?? null,
    hourly,
  };
}
