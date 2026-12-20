import type { TideBundle, TideExtreme, TideSample } from "../types";
import { getText } from "./http";

function attr(tag: string, name: string): string | null {
  const match = tag.match(new RegExp(`${name}="([^"]*)"`));
  return match?.[1] ?? null;
}

function isoLocal(date: Date): string {
  const parts = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Oslo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

function parseWaterlevels(block: string, kind: TideSample["kind"]): TideSample[] {
  const samples: TideSample[] = [];
  const re = /<waterlevel\b([^>]*)\/?>/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(block))) {
    const tag = match[1];
    const value = Number(attr(tag, "value"));
    const time = attr(tag, "time");
    if (!time || !Number.isFinite(value)) continue;
    samples.push({ time, valueCm: value, kind });
  }
  return samples;
}

function nearestSample(samples: TideSample[], when: number): TideSample | null {
  if (!samples.length) return null;
  let best = samples[0];
  let bestDt = Math.abs(new Date(best.time).getTime() - when);
  for (const sample of samples) {
    const dt = Math.abs(new Date(sample.time).getTime() - when);
    if (dt < bestDt) {
      best = sample;
      bestDt = dt;
    }
  }
  return best;
}

function unavailable(reason: string): TideBundle {
  return {
    available: false,
    reason,
    unit: "cm",
    samples: [],
    extremes: [],
    currentCm: null,
    trend: "unknown",
    nextHigh: null,
    nextLow: null,
  };
}

export async function loadTide(lat: number, lon: number): Promise<TideBundle> {
  const now = new Date();
  const from = new Date(now.getTime() - 6 * 3600 * 1000);
  const to = new Date(now.getTime() + 48 * 3600 * 1000);
  const tabTo = new Date(now.getTime() + 72 * 3600 * 1000);
  const base = `https://vannstand.kartverket.no/tideapi.php?lat=${lat}&lon=${lon}&refcode=cd&lang=nb&tide_request=locationdata`;
  const curveUrl = `${base}&fromtime=${encodeURIComponent(isoLocal(from))}&totime=${encodeURIComponent(isoLocal(to))}&datatype=all&interval=60`;
  const tabUrl = `${base}&fromtime=${encodeURIComponent(isoLocal(from))}&totime=${encodeURIComponent(isoLocal(tabTo))}&datatype=tab`;

  try {
    const [curveXml, tabXml] = await Promise.all([getText(curveUrl), getText(tabUrl)]);

    if (curveXml.includes("<error>") || tabXml.includes("<error>")) {
      return unavailable("Kartverket tidevann svarte uten gyldig tidsvindu. Prøv å oppdatere.");
    }

    const nodata = curveXml.match(/<nodata\b[^>]*info="([^"]*)"/);
    if (nodata || tabXml.includes("<nodata")) {
      return unavailable(
        nodata?.[1]?.trim() ||
          "Kartverket har ikke vannstandsdata for dette området. Tidevann vises for kystnære punkt.",
      );
    }

    const locationTag = curveXml.match(/<location\b([^>]*)\/?>/);
    const stationName = locationTag ? attr(locationTag[1], "name") ?? undefined : undefined;
    const stationCode = locationTag ? attr(locationTag[1], "code") ?? undefined : undefined;

    const dataBlocks = [...curveXml.matchAll(/<data\b([^>]*)>([\s\S]*?)<\/data>/g)];
    const forecastBlock = dataBlocks.find((m) => attr(m[1], "type") === "forecast");
    const predictionBlock = dataBlocks.find((m) => attr(m[1], "type") === "prediction");
    const observationBlock = dataBlocks.find((m) => attr(m[1], "type") === "observation");

    const samples: TideSample[] = forecastBlock
      ? parseWaterlevels(forecastBlock[2], "forecast")
      : predictionBlock
        ? parseWaterlevels(predictionBlock[2], "prediction")
        : observationBlock
          ? parseWaterlevels(observationBlock[2], "obs")
          : [];

    const extremes: TideExtreme[] = [];
    const tabRe = /<waterlevel\b([^>]*)\/?>/g;
    let tabMatch: RegExpExecArray | null;
    while ((tabMatch = tabRe.exec(tabXml))) {
      const flag = attr(tabMatch[1], "flag");
      const time = attr(tabMatch[1], "time");
      const value = Number(attr(tabMatch[1], "value"));
      if (!time || !Number.isFinite(value)) continue;
      if (flag === "high" || flag === "low") {
        extremes.push({ time, valueCm: value, kind: flag });
      }
    }

    const nowMs = now.getTime();
    const current = nearestSample(samples, nowMs);
    const later = nearestSample(samples, nowMs + 60 * 60 * 1000);
    let trend: TideBundle["trend"] = "unknown";
    if (current && later) {
      if (later.valueCm - current.valueCm > 1) trend = "rising";
      else if (current.valueCm - later.valueCm > 1) trend = "falling";
    }

    const upcoming = extremes.filter((item) => new Date(item.time).getTime() >= nowMs - 15 * 60 * 1000);
    const nextHigh = upcoming.find((item) => item.kind === "high") ?? null;
    const nextLow = upcoming.find((item) => item.kind === "low") ?? null;

    return {
      available: samples.length > 0,
      reason: samples.length ? undefined : "Ingen tidevannspunkter ble returnert for dette stedet.",
      stationName,
      stationCode,
      reference: "Sjøkartnull (CD)",
      unit: "cm",
      samples,
      extremes,
      currentCm: current?.valueCm ?? null,
      trend,
      nextHigh,
      nextLow,
    };
  } catch {
    return unavailable("Kartverket tidevann kunne ikke hentes akkurat nå.");
  }
}
