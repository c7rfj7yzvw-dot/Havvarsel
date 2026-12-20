"use client";

import { compassLabel } from "@/lib/beaufort";
import { formatNbNumber, osloHour, windTone } from "@/lib/format";
import type { HourlyPoint } from "@/lib/types";
import { WeatherSymbol } from "./WeatherSymbol";

type Props = {
  hourly: HourlyPoint[];
  oceanAvailable: boolean;
};

export function HourlyStrip({ hourly, oceanAvailable }: Props) {
  const hours = hourly.slice(0, 24);

  return (
    <section className="hourly-strip" data-testid="hourly-strip" aria-label="Time for time de neste 24 timene">
      <div className="hourly-strip-head">
        <h2>Neste 24 timer</h2>
        <p className="tiny">Sveip for vind, kast og bølge time for time</p>
      </div>
      <div className="hourly-scroller">
        {hours.map((point, index) => {
          const hour = osloHour(point.time);
          const tone = windTone(point.windSpeed);
          return (
            <article key={point.time} className={`hour-col ${index === 0 ? "now" : ""}`}>
              <div className="hour-time">{index === 0 ? "Nå" : String(hour).padStart(2, "0")}</div>
              <WeatherSymbol symbol={point.symbol} size={26} />
              <div className={`hour-wind tone-${tone}`}>{formatNbNumber(point.windSpeed)}</div>
              <div
                className="hour-arrow"
                style={{ transform: `rotate(${point.windDir ?? 0}deg)` }}
                title={`Vind fra ${compassLabel(point.windDir)}`}
                aria-label={`Vind fra ${compassLabel(point.windDir)}`}
              >
                ↑
              </div>
              <div className="hour-gust">{point.windGust == null ? "–" : formatNbNumber(point.windGust)}</div>
              <div className="hour-wave">{oceanAvailable && point.waveHeight != null ? `${formatNbNumber(point.waveHeight)} m` : "–"}</div>
            </article>
          );
        })}
      </div>
      <div className="hourly-legend tiny">
        <span>Vind m/s</span>
        <span>Pil = fra-retning</span>
        <span>Kast</span>
        <span>Bølge</span>
      </div>
    </section>
  );
}
