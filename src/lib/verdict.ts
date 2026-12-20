import { formatClock, formatNbNumber } from "./format";
import type { BoatLimits, HourlyPoint, MarineAlert, TripVerdict, VerdictLevel } from "./types";

function peakInHorizon(hourly: HourlyPoint[], hours: number, key: keyof HourlyPoint): { value: number; time: string } | null {
  const end = Date.now() + hours * 3600 * 1000;
  let best: { value: number; time: string } | null = null;
  for (const point of hourly) {
    const t = new Date(point.time).getTime();
    if (t > end) break;
    const value = point[key];
    if (typeof value !== "number") continue;
    if (!best || value > best.value) best = { value, time: point.time };
  }
  return best;
}

function worse(a: VerdictLevel, b: VerdictLevel): VerdictLevel {
  const rank = { go: 0, obs: 1, stay: 2 };
  return rank[a] >= rank[b] ? a : b;
}

export function assessTrip(
  hourly: HourlyPoint[],
  alerts: MarineAlert[],
  limits: BoatLimits,
  oceanAvailable: boolean,
): TripVerdict {
  const now = hourly[0];
  const reasons: string[] = [];
  let level: VerdictLevel = "go";
  let worstParam = "Forholdene ligger innenfor dine grenser";
  let peakLabel = "Ingen topp over grensen de neste 12 timene";

  const severeAlert = alerts.find((alert) => alert.severity === "red" || alert.severity === "orange");
  const yellowAlert = alerts.find((alert) => alert.severity === "yellow");
  if (severeAlert) {
    level = "stay";
    worstParam = `${severeAlert.eventName} · ${severeAlert.area}`;
    peakLabel = severeAlert.onset ? `Gjelder fra ${formatClock(severeAlert.onset)}` : "Aktivt farevarsel";
    reasons.push(`Offisielt farevarsel: ${severeAlert.eventName} (${severeAlert.awarenessLevel}).`);
  } else if (yellowAlert) {
    level = worse(level, "obs");
    worstParam = `${yellowAlert.eventName} · ${yellowAlert.area}`;
    peakLabel = yellowAlert.description || "Gult farevarsel for området";
    reasons.push(`Gult farevarsel: ${yellowAlert.eventName} i ${yellowAlert.area}.`);
  }

  const checks: Array<{
    key: "windSpeed" | "windGust" | "waveHeight";
    label: string;
    limit: number;
    unit: string;
    available: boolean;
  }> = [
    { key: "windSpeed", label: "Vind", limit: limits.maxWind, unit: "m/s", available: true },
    { key: "windGust", label: "Kast", limit: limits.maxGust, unit: "m/s", available: true },
    { key: "waveHeight", label: "Bølger", limit: limits.maxWave, unit: "m", available: oceanAvailable },
  ];

  let worstRatio = 0;
  for (const check of checks) {
    if (!check.available) {
      reasons.push("Bølgehøyde mangler for dette punktet og inngår ikke i vurderingen.");
      continue;
    }
    const current = now?.[check.key] ?? null;
    const peak = peakInHorizon(hourly, 12, check.key);
    if (typeof current === "number") {
      const ratio = current / check.limit;
      if (ratio > worstRatio) {
        worstRatio = ratio;
        worstParam = `${check.label} ${formatNbNumber(current)}\u00a0${check.unit} mot grense ${formatNbNumber(check.limit)}\u00a0${check.unit}`;
      }
      if (current > check.limit) {
        level = "stay";
        reasons.push(`${check.label} er ${formatNbNumber(current)} ${check.unit}, over din grense på ${formatNbNumber(check.limit)} ${check.unit}.`);
      } else if (current >= check.limit * 0.85) {
        level = worse(level, "obs");
        reasons.push(`${check.label} nærmer seg grensen (${formatNbNumber(current)} / ${formatNbNumber(check.limit)} ${check.unit}).`);
      }
    }
    if (peak && peak.value > check.limit) {
      level = worse(level, peak.time === now?.time ? "stay" : "obs");
      peakLabel = `${check.label} topper ${formatNbNumber(peak.value)} ${check.unit} kl. ${formatClock(peak.time)}`;
      reasons.push(`${check.label} ventes å nå ${formatNbNumber(peak.value)} ${check.unit} kl. ${formatClock(peak.time)}.`);
    } else if (peak && peakLabel.startsWith("Ingen")) {
      peakLabel = `${check.label} topper ${formatNbNumber(peak.value)} ${check.unit} kl. ${formatClock(peak.time)}`;
    }
  }

  if (!reasons.length) {
    reasons.push("Vind, kast og bølger ligger under dine personlige planleggingsgrenser.");
  }

  const title = level === "go" ? "Gå ut" : level === "obs" ? "Vær obs" : "Bli i havn";
  const summary =
    level === "go"
      ? "Nåværet er innenfor båtprofilen din."
      : level === "obs"
        ? "Forholdene krever ekstra vurdering før avgang."
        : "Nåværet eller aktive varsler tilsier at du bør bli i havn.";

  return { level, title, summary, worstParam, peakLabel, reasons };
}
