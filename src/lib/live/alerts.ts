import { pointInGeometry } from "../geo";
import type { AlertSeverity, MarineAlert } from "../types";
import { getJson } from "./http";

type AlertFeature = {
  geometry?: { type?: string; coordinates?: unknown };
  when?: { interval?: string[] };
  properties?: Record<string, unknown>;
};

type AlertCollection = {
  features?: AlertFeature[];
};

function severityFrom(props: Record<string, unknown>): AlertSeverity {
  const color = String(props.riskMatrixColor ?? "").toLowerCase();
  const level = String(props.awareness_level ?? "").toLowerCase();
  if (color.includes("red") || level.includes("red") || level.startsWith("4") || level.startsWith("3; red")) return "red";
  if (color.includes("orange") || level.includes("orange") || level.startsWith("3")) return "orange";
  if (color.includes("yellow") || level.includes("yellow") || level.startsWith("2")) return "yellow";
  return "unknown";
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function mapAlert(feature: AlertFeature): MarineAlert {
  const p = feature.properties ?? {};
  const interval = feature.when?.interval ?? [];
  return {
    id: asString(p.id) || asString(p.title),
    event: asString(p.event),
    eventName: asString(p.eventAwarenessName) || asString(p.event) || "Farevarsel",
    severity: severityFrom(p),
    awarenessLevel: asString(p.awareness_level),
    area: asString(p.area),
    title: asString(p.title),
    description: asString(p.description),
    instruction: asString(p.instruction),
    consequences: asString(p.consequences),
    geographicDomain: asString(p.geographicDomain),
    onset: interval[0] ?? null,
    expires: interval[1] ?? null,
    web: asString(p.web) || null,
  };
}

export async function loadAlerts(lat: number, lon: number): Promise<MarineAlert[]> {
  const filteredUrl = `https://api.met.no/weatherapi/metalerts/2.0/current.json?lat=${lat}&lon=${lon}&lang=no`;
  try {
    const filtered = await getJson<AlertCollection>(filteredUrl);
    if (Array.isArray(filtered.features)) {
      return filtered.features.map(mapAlert);
    }
  } catch {
    // Fall through to full current.json + local geometry match.
  }

  const all = await getJson<AlertCollection>("https://api.met.no/weatherapi/metalerts/2.0/current.json?lang=no");
  return (all.features ?? [])
    .filter((feature) => pointInGeometry(lon, lat, feature.geometry))
    .map(mapAlert);
}
