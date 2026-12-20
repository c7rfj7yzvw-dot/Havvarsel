"use client";

import { formatClock, formatDayShort } from "@/lib/format";
import { hourVerdict } from "@/lib/metrics";
import type { BoatLimits, HourlyPoint } from "@/lib/types";

type Props = {
  hourly: HourlyPoint[];
  limits: BoatLimits;
  oceanAvailable: boolean;
};

export function FishingWindows({ hourly, limits, oceanAvailable }: Props) {
  const hours = hourly.slice(0, 72);
  const levels = hours.map((point) => hourVerdict(point, limits, oceanAvailable));

  let best: { start: number; end: number } | null = null;
  let runStart: number | null = null;
  for (let i = 0; i <= levels.length; i++) {
    if (i < levels.length && levels[i] === "go") {
      if (runStart == null) runStart = i;
    } else if (runStart != null) {
      if (!best || i - runStart > best.end - best.start) best = { start: runStart, end: i };
      runStart = null;
    }
  }

  const summary = best
    ? `${formatDayShort(hours[best.start].time)} ${formatClock(hours[best.start].time)} – ${formatDayShort(hours[best.end - 1].time)} ${formatClock(hours[best.end - 1].time)} · ${best.end - best.start} t`
    : "Ingen sammenhengende grønt vindu de neste tre døgnene.";

  return (
    <section className="panel windows-panel" data-testid="fishing-windows">
      <h2>Beste fiskervindu</h2>
      <p className="window-summary">
        {best ? <span className="window-kicker">Beste vindu</span> : null}
        <span>{summary}</span>
      </p>
      <div className="window-bar" role="img" aria-label="Go, obs og nei time for time">
        {levels.map((level, i) => (
          <span key={hours[i].time} className={`window-cell ${level}`} title={`${formatClock(hours[i].time)} · ${level}`} />
        ))}
      </div>
      <div className="legend tiny">
        <span><i className="swatch" style={{ background: "var(--go)" }} />Gå ut</span>
        <span><i className="swatch" style={{ background: "var(--obs)" }} />Vær obs</span>
        <span><i className="swatch" style={{ background: "var(--stop)" }} />Bli i havn</span>
      </div>
    </section>
  );
}
