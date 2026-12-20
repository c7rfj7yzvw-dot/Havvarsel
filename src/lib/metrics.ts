import { formatNbNumber } from "./format";
import type { HourlyPoint } from "./types";

export type SeaState = {
  periodAvailable: boolean;
  periodLabel: string;
  character: string;
  chopLabel: string;
  steepness: number | null;
  note: string;
};

export type IcingRisk = {
  level: "none" | "light" | "moderate" | "heavy";
  label: string;
  predictor: number | null;
  guidance: string;
};

export type WindAgainstCurrent = {
  active: boolean;
  angle: number | null;
  label: string;
  detail: string;
};

function angleDiff(a: number, b: number): number {
  const d = Math.abs((((a - b) % 360) + 360) % 360);
  return d > 180 ? 360 - d : d;
}

export function seaState(point: HourlyPoint | undefined, oceanAvailable: boolean): SeaState {
  if (!oceanAvailable || point?.waveHeight == null) {
    return {
      periodAvailable: false,
      periodLabel: "–",
      character: "Ingen bølgedata",
      chopLabel: "–",
      steepness: null,
      note: "Oceanforecast har ingen sjødata for dette punktet.",
    };
  }

  const hs = point.waveHeight;
  const wind = point.windSpeed ?? 0;
  const expectedWindSea = 0.0246 * wind * wind;
  const period = point.wavePeriod;

  if (period != null && period > 0) {
    const wavelength = (9.81 * period * period) / (2 * Math.PI);
    const steepness = hs / wavelength;
    const chopLabel = steepness >= 0.04 ? "Krapp sjø" : steepness >= 0.025 ? "Middels bratt" : "Lang sjø";
    return {
      periodAvailable: true,
      periodLabel: `${formatNbNumber(period)} s`,
      character: chopLabel,
      chopLabel,
      steepness,
      note: `Bølgebratthet ${formatNbNumber(steepness, 3)} fra signifikant høyde og periode.`,
    };
  }

  let character = "Blandet sjø";
  let chopLabel = "Blandet";
  if (wind >= 8 && hs <= expectedWindSea * 1.15 && hs >= 0.4) {
    character = "Vindsjø";
    chopLabel = "Krapp sjø";
  } else if (hs >= Math.max(0.8, expectedWindSea * 1.45)) {
    character = "Dønning / lang sjø";
    chopLabel = "Lang sjø";
  } else if (wind < 5 && hs < 0.6) {
    character = "Smul sjø";
    chopLabel = "Rolig";
  }

  return {
    periodAvailable: false,
    periodLabel: "Ikke i Oceanforecast 2.0",
    character,
    chopLabel,
    steepness: null,
    note: `MET Oceanforecast 2.0 oppgir ikke bølgeperiode. Karakteren bygger på signifikant høyde ${formatNbNumber(hs)} m og vind ${formatNbNumber(wind)} m/s.`,
  };
}

export function windAgainstCurrent(point: HourlyPoint | undefined, oceanAvailable: boolean): WindAgainstCurrent {
  if (!oceanAvailable || point?.windDir == null || point.currentDir == null || point.currentSpeed == null) {
    return { active: false, angle: null, label: "–", detail: "Mangler vind- eller strømretning." };
  }
  const angle = angleDiff(point.windDir, point.currentDir);
  const active = point.currentSpeed >= 0.2 && angle <= 50;
  return {
    active,
    angle,
    label: active ? "Vind mot strøm" : "Ikke motstrøm",
    detail: active
      ? `Vinden kommer fra samme kant som strømmen går (${formatNbNumber(point.currentSpeed, 2)} m/s). Krappere sjø i sund og bakker.`
      : `Vinkel mellom vind fra og strøm mot er ${formatNbNumber(angle, 0)}°.`,
  };
}

export function icingRisk(point: HourlyPoint | undefined, oceanAvailable: boolean): IcingRisk {
  if (!point || point.airTemp == null || point.windSpeed == null || !oceanAvailable || point.seaTemp == null) {
    return {
      level: "none",
      label: "Ukjent",
      predictor: null,
      guidance: "Isingsrisiko krever lufttemperatur, sjøtemperatur og vind.",
    };
  }
  const tf = -1.8;
  const denom = 1 + 0.3 * (point.seaTemp - tf);
  const predictor = denom === 0 ? 0 : (point.windSpeed * (tf - point.airTemp)) / denom;
  if (point.airTemp > -2 || predictor <= 0) {
    return {
      level: "none",
      label: "Ingen",
      predictor,
      guidance: "Ingen sprøyteising når lufta er mildere enn −2 °C.",
    };
  }
  if (predictor < 22.4) {
    return { level: "light", label: "Lett", predictor, guidance: "Lett ising mulig på rigg og rekke. Hold utkikk og slå av sjøsprøyt." };
  }
  if (predictor < 53.3) {
    return { level: "moderate", label: "Moderat", predictor, guidance: "Moderat ising. Reduser fart, fjern is og vurder å søke le." };
  }
  return { level: "heavy", label: "Kraftig", predictor, guidance: "Kraftig ising. Stabilitet kan svekkes raskt. Søk havn eller le." };
}

export function hourVerdict(
  point: HourlyPoint,
  limits: { maxWind: number; maxGust: number; maxWave: number },
  oceanAvailable: boolean,
): "go" | "obs" | "stay" {
  const wind = point.windSpeed ?? 0;
  const gust = point.windGust;
  const wave = oceanAvailable ? point.waveHeight : null;
  if (wind > limits.maxWind || (gust != null && gust > limits.maxGust) || (wave != null && wave > limits.maxWave)) return "stay";
  if (wind >= limits.maxWind * 0.85 || (gust != null && gust >= limits.maxGust * 0.85) || (wave != null && wave >= limits.maxWave * 0.85)) {
    return "obs";
  }
  return "go";
}
