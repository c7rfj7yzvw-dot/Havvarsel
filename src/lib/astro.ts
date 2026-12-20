import { solarElevation, solarState } from "./solar";

export type MoonInfo = {
  phase: number;
  name: string;
  illumination: number;
  tideKind: "spring" | "neap" | "mellom";
};

export function moonInfo(date = new Date()): MoonInfo {
  const synodic = 29.530588853;
  const knownNew = Date.UTC(2000, 0, 6, 18, 14, 0);
  const days = (date.getTime() - knownNew) / 86400000;
  const phase = ((days % synodic) + synodic) % synodic / synodic;
  const illumination = (1 - Math.cos(phase * 2 * Math.PI)) / 2;
  let name = "Nymåne";
  if (phase >= 0.03 && phase < 0.22) name = "Voksende månesigd";
  else if (phase >= 0.22 && phase < 0.28) name = "Første kvarter";
  else if (phase >= 0.28 && phase < 0.47) name = "Voksende måne";
  else if (phase >= 0.47 && phase < 0.53) name = "Fullmåne";
  else if (phase >= 0.53 && phase < 0.72) name = "Minkende måne";
  else if (phase >= 0.72 && phase < 0.78) name = "Siste kvarter";
  else if (phase >= 0.78 && phase < 0.97) name = "Minkende månesigd";

  const nearSpring = phase < 0.08 || phase > 0.92 || (phase > 0.42 && phase < 0.58);
  const nearNeap = (phase > 0.2 && phase < 0.3) || (phase > 0.7 && phase < 0.8);
  return {
    phase,
    name,
    illumination,
    tideKind: nearSpring ? "spring" : nearNeap ? "neap" : "mellom",
  };
}

export function daylightBar(lat: number, lon: number, date = new Date()) {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  return Array.from({ length: 24 }, (_, hour) => {
    const t = new Date(start.getTime() + hour * 3600000);
    const elevation = solarElevation(lat, lon, t);
    const state = solarState(lat, lon, t);
    return { hour, elevation, phase: state.phase, label: state.label };
  });
}

export function formatCountdown(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "–";
  const delta = new Date(iso).getTime() - now;
  if (!Number.isFinite(delta)) return "–";
  const abs = Math.abs(delta);
  const hours = Math.floor(abs / 3600000);
  const minutes = Math.round((abs % 3600000) / 60000);
  const label = `${hours} t ${minutes} min`;
  return delta >= 0 ? `om ${label}` : `${label} siden`;
}
