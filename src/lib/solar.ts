export type SolarPhase = "day" | "civil" | "nautical" | "night" | "polar-night" | "midnight-sun";

export type SolarState = {
  elevation: number;
  phase: SolarPhase;
  label: string;
  auroraHint: boolean;
};

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function solarElevation(lat: number, lon: number, date = new Date()): number {
  const start = Date.UTC(date.getUTCFullYear(), 0, 0);
  const day = (date.getTime() - start) / 86400000;
  const gamma = ((2 * Math.PI) / 365) * (day - 1 + (date.getUTCHours() - 12) / 24);
  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));
  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);
  const timeOffset = eqTime + 4 * lon;
  const tst = date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60 + timeOffset;
  const hourAngle = tst / 4 - 180;
  const latR = toRad(lat);
  const cosZenith =
    Math.sin(latR) * Math.sin(decl) + Math.cos(latR) * Math.cos(decl) * Math.cos(toRad(hourAngle));
  const zenith = Math.acos(Math.min(1, Math.max(-1, cosZenith)));
  return 90 - (zenith * 180) / Math.PI;
}

export function solarState(lat: number, lon: number, date = new Date()): SolarState {
  const elevation = solarElevation(lat, lon, date);
  const noon = solarElevation(lat, lon, new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 12, 0, 0)));
  const midnight = solarElevation(lat, lon, new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 0, 0, 0)));
  let phase: SolarPhase = "day";
  if (noon < -0.8) phase = "polar-night";
  else if (midnight > -0.8) phase = "midnight-sun";
  else if (elevation >= 6) phase = "day";
  else if (elevation >= -0.8) phase = "civil";
  else if (elevation >= -12) phase = "nautical";
  else phase = "night";

  const labels: Record<SolarPhase, string> = {
    day: "Dagslys",
    civil: "Borgerlig tussmørke",
    nautical: "Nautisk tussmørke",
    night: "Natt",
    "polar-night": "Mørketid",
    "midnight-sun": "Midnattssol",
  };

  const month = date.getUTCMonth();
  const winter = month >= 9 || month <= 2;
  const auroraHint = lat >= 66 && winter && elevation < -4;

  return { elevation, phase, label: labels[phase], auroraHint };
}

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
