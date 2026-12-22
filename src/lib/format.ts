const OSLO = "Europe/Oslo";

export function formatNbNumber(value: number | null | undefined, digits = 1): string {
  if (value == null || Number.isNaN(value)) return "–";
  return value.toLocaleString("nb-NO", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function formatOslo(
  iso: string | Date | null | undefined,
  options: Intl.DateTimeFormatOptions,
): string {
  if (!iso) return "–";
  const date = typeof iso === "string" ? new Date(iso) : iso;
  if (Number.isNaN(date.getTime())) return "–";
  return new Intl.DateTimeFormat("nb-NO", { timeZone: OSLO, ...options }).format(date);
}

export function formatClock(iso: string | Date | null | undefined): string {
  return formatOslo(iso, { hour: "2-digit", minute: "2-digit" });
}

export function formatDayShort(iso: string | Date | null | undefined): string {
  return formatOslo(iso, { weekday: "short", day: "numeric", month: "short" });
}

export function formatDayLong(iso: string | Date | null | undefined): string {
  return formatOslo(iso, { weekday: "long", day: "numeric", month: "long" });
}

export function formatUpdated(iso: string | Date | null | undefined): string {
  return formatOslo(iso, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function osloDateKey(iso: string): string {
  return formatOslo(iso, { year: "numeric", month: "2-digit", day: "2-digit" });
}

export function osloHour(iso: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: OSLO,
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  return Number(parts.find((p) => p.type === "hour")?.value ?? "0");
}

export function symbolLabel(code: string | null | undefined): string {
  if (!code) return "Ukjent";
  const base = code.replace(/_(day|night|polartwilight)$/i, "");
  const map: Record<string, string> = {
    clearsky: "Klarvær",
    fair: "Lettskyet",
    partlycloudy: "Delvis skyet",
    cloudy: "Skyet",
    fog: "Tåke",
    lightrain: "Lett regn",
    rain: "Regn",
    heavyrain: "Kraftig regn",
    lightrainshowers: "Lette regnbyger",
    rainshowers: "Regnbyger",
    heavyrainshowers: "Kraftige regnbyger",
    lightsleet: "Lett sludd",
    sleet: "Sludd",
    heavysleet: "Kraftig sludd",
    lightsnow: "Lett snø",
    snow: "Snø",
    heavysnow: "Kraftig snø",
    lightsnowshowers: "Lette snøbyger",
    snowshowers: "Snøbyger",
    rainandthunder: "Regn og torden",
    snowandthunder: "Snø og torden",
    sleetandthunder: "Sludd og torden",
  };
  return map[base] ?? base;
}

export function roundCoord(value: number): number {
  return Math.round(value * 10000) / 10000;
}

export function coordLabel(lat: number, lon: number, digits = 3): string {
  const ns = lat >= 0 ? "N" : "S";
  const ew = lon >= 0 ? "Ø" : "V";
  return `${Math.abs(lat).toFixed(digits)}°${ns} · ${Math.abs(lon).toFixed(digits)}°${ew}`;
}

export function looksLikeCoordLabel(name: string): boolean {
  return /^-?\d+(?:\.\d+)?°[NS]\s+·?\s*-?\d+(?:\.\d+)?°[ØVWE]$/i.test(name.trim());
}

export function windTone(speed: number | null | undefined): "calm" | "fresh" | "strong" | "gale" {
  if (speed == null || Number.isNaN(speed) || speed < 5.5) return "calm";
  if (speed < 10.8) return "fresh";
  if (speed < 17.2) return "strong";
  return "gale";
}
