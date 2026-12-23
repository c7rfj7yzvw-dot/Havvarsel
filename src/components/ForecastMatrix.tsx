"use client";

import { formatNbNumber, osloHour, windTone } from "@/lib/format";
import type { HourlyPoint } from "@/lib/types";
import { DirArrow } from "./DirArrow";
import { WeatherSymbol } from "./WeatherSymbol";

type Props = {
  hourly: HourlyPoint[];
  oceanAvailable: boolean;
};

export function ForecastMatrix({ hourly, oceanAvailable }: Props) {
  const hours = hourly.slice(0, 24);
  return (
    <section className="forecast-matrix" data-testid="forecast-matrix">
      <h2>Time for time</h2>
      <div className="matrix-scroll">
        <table>
          <thead>
            <tr>
              <th>Tid</th>
              {hours.map((point, index) => (
                <th key={point.time}>{index === 0 ? "Nå" : String(osloHour(point.time)).padStart(2, "0")}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th>Vær</th>
              {hours.map((point) => (
                <td key={point.time}><WeatherSymbol symbol={point.symbol} size={20} /></td>
              ))}
            </tr>
            <tr>
              <th>Temp</th>
              {hours.map((point) => (
                <td key={point.time}>{formatNbNumber(point.airTemp, 0)}°</td>
              ))}
            </tr>
            <tr>
              <th>Vind</th>
              {hours.map((point) => (
                <td key={point.time} className={`tone-${windTone(point.windSpeed)}`}>{formatNbNumber(point.windSpeed)}</td>
              ))}
            </tr>
            <tr>
              <th>Pil</th>
              {hours.map((point) => (
                <td key={point.time}>
                  <DirArrow deg={point.windDir == null ? 0 : (point.windDir + 180) % 360} size={14} />
                </td>
              ))}
            </tr>
            <tr>
              <th>Kast</th>
              {hours.map((point) => (
                <td key={point.time} className={`tone-${windTone(point.windGust)}`}>{formatNbNumber(point.windGust)}</td>
              ))}
            </tr>
            <tr>
              <th>Bølge</th>
              {hours.map((point) => (
                <td key={point.time}>{oceanAvailable && point.waveHeight != null ? formatNbNumber(point.waveHeight) : "–"}</td>
              ))}
            </tr>
            <tr>
              <th>Regn</th>
              {hours.map((point) => (
                <td key={point.time}>{point.precip == null ? "–" : formatNbNumber(point.precip)}</td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}
