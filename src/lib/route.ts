import { haversineKm } from "./geo";
import type { HourlyPoint } from "./types";

export type RouteWaypoint = { lat: number; lon: number };

export type RouteLeg = {
  from: RouteWaypoint;
  to: RouteWaypoint;
  distanceNm: number;
  bearing: number;
  headwind: number | null;
  beamSea: boolean;
  waveHeight: number | null;
  windSpeed: number | null;
  rough: boolean;
};

export function bearingDeg(a: RouteWaypoint, b: RouteWaypoint): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const y = Math.sin(toRad(b.lon - a.lon)) * Math.cos(toRad(b.lat));
  const x =
    Math.cos(toRad(a.lat)) * Math.sin(toRad(b.lat)) -
    Math.sin(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.cos(toRad(b.lon - a.lon));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export function distanceNm(a: RouteWaypoint, b: RouteWaypoint): number {
  return haversineKm(a.lat, a.lon, b.lat, b.lon) / 1.852;
}

export function buildRoute(
  points: RouteWaypoint[],
  cruiseSpeedKn: number,
  sample: HourlyPoint | undefined,
): { legs: RouteLeg[]; totalNm: number; etaHours: number | null; roughest: number | null } {
  const legs: RouteLeg[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const from = points[i];
    const to = points[i + 1];
    const bearing = bearingDeg(from, to);
    const windDir = sample?.windDir ?? null;
    const windSpeed = sample?.windSpeed ?? null;
    const waveDir = sample?.waveDir ?? null;
    const waveHeight = sample?.waveHeight ?? null;
    let headwind: number | null = null;
    if (windDir != null && windSpeed != null) {
      const windTo = (windDir + 180) % 360;
      const rel = ((windTo - bearing + 540) % 360) - 180;
      headwind = windSpeed * Math.cos((rel * Math.PI) / 180) * -1;
    }
    const beamSea =
      waveDir != null && Math.abs((((waveDir - bearing + 540) % 360) - 180)) > 50 && Math.abs((((waveDir - bearing + 540) % 360) - 180)) < 130;
    const rough = (windSpeed ?? 0) >= 10 || (waveHeight ?? 0) >= 1.5 || (headwind ?? 0) >= 8;
    legs.push({
      from,
      to,
      distanceNm: distanceNm(from, to),
      bearing,
      headwind,
      beamSea,
      waveHeight,
      windSpeed,
      rough,
    });
  }
  const totalNm = legs.reduce((sum, leg) => sum + leg.distanceNm, 0);
  const etaHours = cruiseSpeedKn > 0 ? totalNm / cruiseSpeedKn : null;
  let roughest: number | null = null;
  let worst = -1;
  legs.forEach((leg, i) => {
    const score = (leg.windSpeed ?? 0) + (leg.waveHeight ?? 0) * 4 + Math.max(0, leg.headwind ?? 0);
    if (score > worst) {
      worst = score;
      roughest = i;
    }
  });
  return { legs, totalNm, etaHours, roughest };
}
