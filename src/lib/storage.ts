import { DEFAULT_LIMITS, DEFAULT_PLACE, STORAGE_KEYS } from "./constants";
import type { BoatLimits, CachedMarine, FavoriteSpot, Place, ThemeName } from "./types";

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(key, JSON.stringify(value));
}

export function loadTheme(): ThemeName {
  const value = readJson<ThemeName | null>(STORAGE_KEYS.theme, null);
  return value === "dagslys" || value === "rodnatt" ? value : "nattbro";
}

export function saveTheme(theme: ThemeName): void {
  writeJson(STORAGE_KEYS.theme, theme);
}

export function loadLimits(): BoatLimits {
  const value = readJson<BoatLimits | null>(STORAGE_KEYS.limits, null);
  if (!value) return { ...DEFAULT_LIMITS };
  return {
    preset: value.preset ?? "custom",
    maxWind: Number(value.maxWind) || DEFAULT_LIMITS.maxWind,
    maxGust: Number(value.maxGust) || DEFAULT_LIMITS.maxGust,
    maxWave: Number(value.maxWave) || DEFAULT_LIMITS.maxWave,
    cruiseSpeedKn: Number(value.cruiseSpeedKn) || DEFAULT_LIMITS.cruiseSpeedKn,
  };
}

export function saveLimits(limits: BoatLimits): void {
  writeJson(STORAGE_KEYS.limits, limits);
}

export function loadFavorites(): FavoriteSpot[] {
  return readJson<FavoriteSpot[]>(STORAGE_KEYS.favorites, []);
}

export function saveFavorites(spots: FavoriteSpot[]): void {
  writeJson(STORAGE_KEYS.favorites, spots);
}

export function loadLastPlace(): Place {
  return readJson<Place>(STORAGE_KEYS.lastPlace, DEFAULT_PLACE);
}

export function saveLastPlace(place: Place): void {
  writeJson(STORAGE_KEYS.lastPlace, place);
}

export function loadCache(): CachedMarine | null {
  return readJson<CachedMarine | null>(STORAGE_KEYS.cache, null);
}

export function saveCache(cache: CachedMarine): void {
  writeJson(STORAGE_KEYS.cache, cache);
}
