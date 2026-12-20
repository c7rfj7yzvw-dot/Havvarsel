export type ThemeName = "nattbro" | "rodnatt" | "dagslys";

export type VerdictLevel = "go" | "obs" | "stay";

export type BoatPresetId = "sjark" | "kystsjark" | "fartoy" | "custom";

export type BoatLimits = {
  preset: BoatPresetId;
  maxWind: number;
  maxGust: number;
  maxWave: number;
  cruiseSpeedKn: number;
};

export type Place = {
  id: string;
  name: string;
  subtitle: string;
  lat: number;
  lon: number;
  source: "preset" | "gps" | "search" | "map" | "favorite";
};

export type FavoriteSpot = {
  id: string;
  name: string;
  lat: number;
  lon: number;
};

export type HourlyPoint = {
  time: string;
  windSpeed: number | null;
  windGust: number | null;
  windDir: number | null;
  airTemp: number | null;
  precip: number | null;
  pressure: number | null;
  humidity: number | null;
  fog: number | null;
  cloud: number | null;
  symbol: string | null;
  waveHeight: number | null;
  waveDir: number | null;
  wavePeriod: number | null;
  seaTemp: number | null;
  currentSpeed: number | null;
  currentDir: number | null;
};

export type PressureTrend = "rising" | "steady" | "falling" | "unknown";

export type AlertSeverity = "yellow" | "orange" | "red" | "unknown";

export type MarineAlert = {
  id: string;
  event: string;
  eventName: string;
  severity: AlertSeverity;
  awarenessLevel: string;
  area: string;
  title: string;
  description: string;
  instruction: string;
  consequences: string;
  geographicDomain: string;
  onset: string | null;
  expires: string | null;
  web: string | null;
};

export type TideSample = {
  time: string;
  valueCm: number;
  kind: "obs" | "forecast" | "prediction";
};

export type TideExtreme = {
  time: string;
  valueCm: number;
  kind: "high" | "low";
};

export type TideBundle = {
  available: boolean;
  reason?: string;
  stationName?: string;
  stationCode?: string;
  reference?: string;
  unit: "cm";
  samples: TideSample[];
  extremes: TideExtreme[];
  currentCm: number | null;
  trend: "rising" | "falling" | "unknown";
  nextHigh: TideExtreme | null;
  nextLow: TideExtreme | null;
};

export type OceanStatus = {
  available: boolean;
  reason?: string;
  updatedAt?: string;
  snappedLat?: number;
  snappedLon?: number;
};

export type MarineBundle = {
  lat: number;
  lon: number;
  fetchedAt: string;
  forecastUpdatedAt: string | null;
  ocean: OceanStatus;
  hourly: HourlyPoint[];
  alerts: MarineAlert[];
  tide: TideBundle;
  sources: {
    forecast: boolean;
    ocean: boolean;
    alerts: boolean;
    tide: boolean;
  };
};

export type Snapshot = {
  lat: number;
  lon: number;
  fetchedAt: string;
  windSpeed: number | null;
  windGust: number | null;
  windDir: number | null;
  waveHeight: number | null;
  currentSpeed: number | null;
  oceanAvailable: boolean;
  alertCount: number;
  worstAlert: AlertSeverity | null;
  verdict: "go" | "obs" | "stay" | null;
};

export type SearchHit = {
  name: string;
  subtitle: string;
  lat: number;
  lon: number;
  source: "kartverket" | "nominatim";
};

export type WeatherWindow = {
  start: string;
  end: string;
  hours: number;
  peakWind: number | null;
  peakGust: number | null;
  peakWave: number | null;
};

export type TripVerdict = {
  level: VerdictLevel;
  title: string;
  summary: string;
  worstParam: string;
  peakLabel: string;
  reasons: string[];
};

export type CachedMarine = {
  savedAt: string;
  place: Place;
  bundle: MarineBundle;
};
