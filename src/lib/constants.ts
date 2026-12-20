import type { BoatLimits, BoatPresetId, Place } from "./types";

export const APP_NAME = "Havvarsel";
export const APP_VERSION = "1.0.0";
export const MET_USER_AGENT =
  "Havvarsel/1.0 https://github.com/hans-fredrik-hansen/havvarsel (sjoevaer for fiskere; kontakt via repo)";

export const DEFAULT_PLACE: Place = {
  id: "preset-svolvaer",
  name: "Svolvær",
  subtitle: "Lofoten · Nordland",
  lat: 68.2342,
  lon: 14.5683,
  source: "preset",
};

export const COASTAL_PRESETS: Place[] = [
  {
    id: "preset-kristiansand",
    name: "Kristiansand",
    subtitle: "Skagerrak · Agder",
    lat: 58.1467,
    lon: 7.9956,
    source: "preset",
  },
  {
    id: "preset-stavanger",
    name: "Stavanger",
    subtitle: "Jæren / Boknafjorden",
    lat: 58.97,
    lon: 5.7331,
    source: "preset",
  },
  {
    id: "preset-bergen",
    name: "Bergen",
    subtitle: "Vestland · Byfjorden",
    lat: 60.3913,
    lon: 5.3221,
    source: "preset",
  },
  {
    id: "preset-stad",
    name: "Stad",
    subtitle: "Stadhavet · Vestland",
    lat: 62.1865,
    lon: 5.098,
    source: "preset",
  },
  {
    id: "preset-alesund",
    name: "Ålesund",
    subtitle: "Sunnmøre",
    lat: 62.4722,
    lon: 6.1549,
    source: "preset",
  },
  {
    id: "preset-bodo",
    name: "Bodø",
    subtitle: "Salten · Vestfjorden",
    lat: 67.2804,
    lon: 14.4049,
    source: "preset",
  },
  DEFAULT_PLACE,
  {
    id: "preset-rost",
    name: "Røst",
    subtitle: "Ytterst i Lofoten",
    lat: 67.517,
    lon: 12.116,
    source: "preset",
  },
  {
    id: "preset-tromso",
    name: "Tromsø",
    subtitle: "Troms · Malangen",
    lat: 69.6492,
    lon: 18.9553,
    source: "preset",
  },
  {
    id: "preset-hammerfest",
    name: "Hammerfest",
    subtitle: "Sørøya / Vest-Finnmark",
    lat: 70.6634,
    lon: 23.6821,
    source: "preset",
  },
  {
    id: "preset-soroya",
    name: "Sørøya",
    subtitle: "Hasvik · fiskebankene",
    lat: 70.487,
    lon: 22.15,
    source: "preset",
  },
  {
    id: "preset-honningsvag",
    name: "Honningsvåg",
    subtitle: "Nordkapp · Finnmark",
    lat: 70.9821,
    lon: 25.9704,
    source: "preset",
  },
  {
    id: "preset-vardo",
    name: "Vardø",
    subtitle: "Øst-Finnmark · Barentshavet",
    lat: 70.3705,
    lon: 31.1107,
    source: "preset",
  },
];

export const BOAT_PRESETS: Record<Exclude<BoatPresetId, "custom">, BoatLimits> = {
  sjark: { preset: "sjark", maxWind: 10, maxGust: 14, maxWave: 1.5, cruiseSpeedKn: 8 },
  kystsjark: { preset: "kystsjark", maxWind: 12, maxGust: 17, maxWave: 2.2, cruiseSpeedKn: 9 },
  fartoy: { preset: "fartoy", maxWind: 15, maxGust: 20, maxWave: 3.0, cruiseSpeedKn: 11 },
};

export const DEFAULT_LIMITS: BoatLimits = { ...BOAT_PRESETS.sjark };

export const STORAGE_KEYS = {
  theme: "havvarsel.theme",
  favorites: "havvarsel.favorites",
  limits: "havvarsel.limits",
  lastPlace: "havvarsel.lastPlace",
  cache: "havvarsel.cache",
} as const;

export const CHART_LAYERS = {
  sjokartraster: {
    id: "sjokartraster",
    label: "Sjøkart",
    url: "https://cache.kartverket.no/v1/wmts/1.0.0/sjokartraster/default/webmercator/{z}/{y}/{x}.png",
  },
  topo: {
    id: "topo",
    label: "Landkart",
    url: "https://cache.kartverket.no/v1/wmts/1.0.0/topo/default/webmercator/{z}/{y}/{x}.png",
  },
  toporaster: {
    id: "toporaster",
    label: "Turkart",
    url: "https://cache.kartverket.no/v1/wmts/1.0.0/toporaster/default/webmercator/{z}/{y}/{x}.png",
  },
} as const;
