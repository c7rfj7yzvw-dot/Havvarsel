"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { beaufortFromMs, compassLabel, msToKnots } from "@/lib/beaufort";
import { BOAT_PRESETS, CHART_LAYERS, COASTAL_PRESETS, DEFAULT_PLACE } from "@/lib/constants";
import {
  coordLabel,
  formatClock,
  formatDayLong,
  formatDayShort,
  formatNbNumber,
  formatUpdated,
  looksLikeCoordLabel,
  osloDateKey,
  roundCoord,
  symbolLabel,
} from "@/lib/format";
import { loadMarineBundle, loadSnapshot } from "@/lib/live/marine";
import { reversePlace, searchPlaces } from "@/lib/live/search";
import {
  loadCache,
  loadFavorites,
  loadLastPlace,
  loadLimits,
  loadTheme,
  saveCache,
  saveFavorites,
  saveLastPlace,
  saveLimits,
  saveTheme,
} from "@/lib/storage";
import type {
  BoatLimits,
  BoatPresetId,
  FavoriteSpot,
  HourlyPoint,
  MarineBundle,
  Place,
  SearchHit,
  Snapshot,
  ThemeName,
} from "@/lib/types";
import { assessTrip } from "@/lib/verdict";
import { findWeatherWindows, pressureTrend } from "@/lib/windows";
import { AlertStrip } from "./AlertStrip";
import { Barometer } from "./Barometer";
import { CompassRose } from "./CompassRose";
import { WaveChart, WindChart } from "./Charts";
import { HourlyStrip } from "./HourlyStrip";
import { OceanHero } from "./OceanHero";
import { RegisterSW } from "./RegisterSW";
import { TideInstrument } from "./TideInstrument";

const SeaMap = dynamic(() => import("./SeaMap").then((mod) => mod.SeaMap), { ssr: false });

type View = "bro" | "kart" | "dogn" | "vindu" | "bat";
type LayerId = keyof typeof CHART_LAYERS;

function groupDays(hourly: HourlyPoint[]) {
  const map = new Map<string, HourlyPoint[]>();
  for (const point of hourly) {
    const key = osloDateKey(point.time);
    const list = map.get(key) ?? [];
    list.push(point);
    map.set(key, list);
  }
  return [...map.entries()].slice(0, 10);
}

function maxNum(values: Array<number | null>): number | null {
  const nums = values.filter((v): v is number => typeof v === "number");
  return nums.length ? Math.max(...nums) : null;
}

function minNum(values: Array<number | null>): number | null {
  const nums = values.filter((v): v is number => typeof v === "number");
  return nums.length ? Math.min(...nums) : null;
}

export function AppShell() {
  const [theme, setTheme] = useState<ThemeName>("nattbro");
  const [view, setView] = useState<View>("bro");
  const [place, setPlace] = useState<Place>(DEFAULT_PLACE);
  const [bundle, setBundle] = useState<MarineBundle | null>(null);
  const [limits, setLimits] = useState<BoatLimits>(BOAT_PRESETS.sjark);
  const [favorites, setFavorites] = useState<FavoriteSpot[]>([]);
  const [snapshots, setSnapshots] = useState<Record<string, Snapshot>>({});
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [gpsNote, setGpsNote] = useState<string | null>(null);
  const [layer, setLayer] = useState<LayerId>("sjokartraster");
  const [openDay, setOpenDay] = useState<string | null>(null);
  const [windFlow, setWindFlow] = useState(true);

  const applyPlace = useCallback((next: Place) => {
    setPlace(next);
    saveLastPlace(next);
  }, []);

  const loadMarine = useCallback(async (next: Place) => {
    setLoading(true);
    setError(null);
    try {
      const data = await loadMarineBundle(roundCoord(next.lat), roundCoord(next.lon));
      setBundle(data);
      setOffline(false);
      saveCache({ savedAt: new Date().toISOString(), place: next, bundle: data });
    } catch (err) {
      const cached = loadCache();
      if (cached?.bundle) {
        setBundle(cached.bundle);
        setOffline(true);
        setError("Nettverk mangler. Viser sist lagrede varsel.");
      } else {
        setError(err instanceof Error ? err.message : "Kunne ikke hente sjøværet.");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const storedTheme = loadTheme();
    setTheme(storedTheme);
    document.documentElement.dataset.theme = storedTheme;
    setLimits(loadLimits());
    setFavorites(loadFavorites());
    const last = loadLastPlace();
    setPlace(last);
    const cached = loadCache();
    if (cached?.bundle) setBundle(cached.bundle);
    if (looksLikeCoordLabel(last.name) || last.source === "gps") {
      reversePlace(last.lat, last.lon)
        .then((hit) => {
          if (!hit?.name) {
            if (last.source === "gps") {
              setPlace((current) =>
                current.id === last.id ? { ...current, name: "Min posisjon", subtitle: current.subtitle || "GPS" } : current,
              );
            }
            return;
          }
          const next = {
            ...last,
            name: hit.name,
            subtitle: last.source === "gps" ? `Min posisjon · ${hit.subtitle}` : hit.subtitle,
          };
          setPlace((current) => (current.id === last.id ? next : current));
          saveLastPlace(next);
        })
        .catch(() => undefined);
    }
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    void loadMarine(place);
  }, [place, loadMarine]);

  useEffect(() => {
    if (query.trim().length < 2) {
      setHits([]);
      return;
    }
    const handle = window.setTimeout(() => {
      searchPlaces(query.trim())
        .then((found) => setHits(found))
        .catch(() => setHits([]));
    }, 280);
    return () => window.clearTimeout(handle);
  }, [query]);

  useEffect(() => {
    if (!favorites.length) {
      setSnapshots({});
      return;
    }
    let cancelled = false;
    Promise.all(
      favorites.map(async (spot) => {
        const data = await loadSnapshot(spot.lat, spot.lon);
        return [spot.id, data] as const;
      }),
    )
      .then((entries) => {
        if (!cancelled) setSnapshots(Object.fromEntries(entries));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [favorites]);

  const now = bundle?.hourly[0];
  const verdict = useMemo(
    () => (bundle ? assessTrip(bundle.hourly, bundle.alerts, limits, bundle.ocean.available) : null),
    [bundle, limits],
  );
  const windows = useMemo(
    () => (bundle ? findWeatherWindows(bundle.hourly, limits, bundle.ocean.available) : []),
    [bundle, limits],
  );
  const pressure = bundle ? pressureTrend(bundle.hourly) : null;
  const days = bundle ? groupDays(bundle.hourly) : [];
  const beaufort = beaufortFromMs(now?.windSpeed ?? null);

  const pickCoords = async (lat: number, lon: number, source: Place["source"] = "map") => {
    let name = source === "gps" ? "Min posisjon" : "Valgt punkt";
    let subtitle = source === "gps" ? "GPS" : "Valgt punkt i sjøkartet";
    try {
      const hit = await reversePlace(lat, lon);
      if (hit?.name) {
        name = hit.name;
        subtitle = source === "gps" ? `Min posisjon · ${hit.subtitle}` : hit.subtitle;
      }
    } catch {
      // Keep the fallback title; coordinates stay in the metadata line.
    }
    applyPlace({
      id: `${source}-${lat.toFixed(4)}-${lon.toFixed(4)}`,
      name,
      subtitle,
      lat,
      lon,
      source,
    });
    if (source !== "map") setView("bro");
  };

  const useGps = () => {
    if (!navigator.geolocation) {
      setGpsNote("GPS er ikke tilgjengelig i denne nettleseren. Velg havn eller punkt i kartet.");
      return;
    }
    setGpsNote("Henter posisjon…");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsNote(null);
        void pickCoords(pos.coords.latitude, pos.coords.longitude, "gps");
      },
      () => {
        setGpsNote("Fant ikke GPS-posisjon. Bruk søk, forvalg eller sjøkartet.");
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
    );
  };

  const toggleFavorite = () => {
    const exists = favorites.find((spot) => Math.abs(spot.lat - place.lat) < 0.001 && Math.abs(spot.lon - place.lon) < 0.001);
    const next = exists
      ? favorites.filter((spot) => spot.id !== exists.id)
      : [...favorites, { id: `fav-${Date.now()}`, name: place.name, lat: place.lat, lon: place.lon }];
    setFavorites(next);
    saveFavorites(next);
  };

  const updateLimits = (next: BoatLimits) => {
    setLimits(next);
    saveLimits(next);
  };

  const applyPreset = (preset: Exclude<BoatPresetId, "custom">) => {
    updateLimits({ ...BOAT_PRESETS[preset] });
  };

  return (
    <div className="app-shell">
      <RegisterSW />
      <header className="topbar">
        <div className="brand-row">
          <div className="brand">
            <div className="brand-mark">HV</div>
            <div>
              <h1>Havvarsel</h1>
              <p className="tiny">Sjøvær for fiskere · hele kysten</p>
            </div>
          </div>
          <div className="toolbar">
            <button className="btn" onClick={() => setTheme(theme === "nattbro" ? "dagslys" : "nattbro")}>
              {theme === "nattbro" ? "Dagslys" : "Nattbro"}
            </button>
            <button className="btn btn-primary" onClick={useGps}>Min posisjon</button>
          </div>
        </div>
        <div className="place-row">
          <div>
            <div className="place-name">{place.name}</div>
            <div className="meta">{place.subtitle} · {coordLabel(place.lat, place.lon)}</div>
            <div className="tiny">
              Sist oppdatert {formatUpdated(bundle?.fetchedAt)} · Europe/Oslo
              {bundle?.forecastUpdatedAt ? ` · MET ${formatUpdated(bundle.forecastUpdatedAt)}` : ""}
            </div>
          </div>
          <div className="toolbar">
            <button className="btn" onClick={toggleFavorite}>
              {favorites.some((spot) => Math.abs(spot.lat - place.lat) < 0.001 && Math.abs(spot.lon - place.lon) < 0.001)
                ? "Fjern favoritt"
                : "Lagre favoritt"}
            </button>
            <div className="desktop-nav">
              {([
                ["bro", "Bro"],
                ["kart", "Sjøkart"],
                ["dogn", "10 døgn"],
                ["vindu", "Værvindu"],
                ["bat", "Båtprofil"],
              ] as Array<[View, string]>).map(([id, label]) => (
                <button key={id} className={`btn ${view === id ? "btn-primary" : ""}`} onClick={() => setView(id)}>
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="toolbar" style={{ marginTop: 10 }}>
          <div className="search-wrap">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Søk havn, fjord, øy eller sted"
              aria-label="Søk etter sted"
            />
            {hits.length > 0 && (
              <div className="search-hits">
                {hits.map((hit) => (
                  <button
                    key={`${hit.source}-${hit.name}-${hit.lat}`}
                    onClick={() => {
                      applyPlace({
                        id: `search-${hit.lat}-${hit.lon}`,
                        name: hit.name,
                        subtitle: hit.subtitle,
                        lat: hit.lat,
                        lon: hit.lon,
                        source: "search",
                      });
                      setQuery("");
                      setHits([]);
                    }}
                  >
                    <strong>{hit.name}</strong>
                    <div className="tiny">{hit.subtitle}</div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="chip-row">
          {COASTAL_PRESETS.map((preset) => (
            <button
              key={preset.id}
              className={`chip ${place.id === preset.id ? "active" : ""}`}
              onClick={() => applyPlace(preset)}
            >
              {preset.name}
            </button>
          ))}
        </div>
      </header>

      <main className="main">
        {gpsNote && <div className="info-banner">{gpsNote}</div>}
        {offline && <div className="offline-banner">Frakoblet visning. Sist oppdatert {formatUpdated(bundle?.fetchedAt)}.</div>}
        {error && !offline && <div className="error-banner">{error}</div>}
        {loading && <div className="info-banner">Henter live sjøvær fra MET Norway og Kartverket…</div>}

        {bundle?.alerts.length ? <AlertStrip alerts={bundle.alerts} /> : null}

        {favorites.length > 0 && (
          <section className="panel">
            <h2>Favoritter · sammenligning</h2>
            <div className="fav-strip">
              {favorites.map((spot) => {
                const snap = snapshots[spot.id];
                return (
                  <button
                    key={spot.id}
                    className={`fav-card ${Math.abs(spot.lat - place.lat) < 0.001 ? "active" : ""}`}
                    onClick={() =>
                      applyPlace({
                        id: spot.id,
                        name: spot.name,
                        subtitle: "Favoritt",
                        lat: spot.lat,
                        lon: spot.lon,
                        source: "favorite",
                      })
                    }
                  >
                    <strong>{spot.name}</strong>
                    <div className="tiny">
                      {formatNbNumber(snap?.windSpeed)} m/s · {snap?.oceanAvailable ? `${formatNbNumber(snap.waveHeight)} m` : "ingen bølgedata"}
                    </div>
                    <div className="tiny">{snap?.alertCount ? `${snap.alertCount} varsel` : "Ingen varsel"}</div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {view === "bro" && bundle && verdict && (
          <>
            <OceanHero
              lat={place.lat}
              lon={place.lon}
              placeName={place.name}
              placeSource={place.source}
              theme={theme}
              windSpeed={now?.windSpeed ?? null}
              windGust={now?.windGust ?? null}
              windDir={now?.windDir ?? null}
              waveHeight={now?.waveHeight ?? null}
              waveDir={now?.waveDir ?? null}
              currentSpeed={now?.currentSpeed ?? null}
              currentDir={now?.currentDir ?? null}
              airTemp={now?.airTemp ?? null}
              seaTemp={now?.seaTemp ?? null}
              precip={now?.precip ?? null}
              cloud={now?.cloud ?? null}
              fog={now?.fog ?? null}
              symbol={now?.symbol ?? null}
              oceanAvailable={bundle.ocean.available}
              verdict={verdict}
            />
            <HourlyStrip hourly={bundle.hourly} oceanAvailable={bundle.ocean.available} />
            <div className="hero-grid">
              <section className="panel">
                <h2>Vind, bølge og strøm</h2>
                <CompassRose
                  windDir={now?.windDir ?? null}
                  windSpeed={now?.windSpeed ?? null}
                  waveDir={now?.waveDir ?? null}
                  waveHeight={now?.waveHeight ?? null}
                  currentDir={now?.currentDir ?? null}
                  currentSpeed={now?.currentSpeed ?? null}
                />
              </section>
              <Barometer hourly={bundle.hourly} trend={pressure?.trend ?? "unknown"} delta={pressure?.delta ?? null} />
            </div>
            <section className="panel">
              <h2>Nå på feltet</h2>
              <div className="stat-grid">
                <div className="stat"><div className="label">Vind</div><div className="value">{formatNbNumber(now?.windSpeed)} m/s</div><div className="sub">{beaufort?.name} · fra {compassLabel(now?.windDir)}</div></div>
                <div className="stat"><div className="label">Kast</div><div className="value">{formatNbNumber(now?.windGust)} m/s</div><div className="sub">Grense {formatNbNumber(limits.maxGust)} m/s</div></div>
                <div className="stat"><div className="label">Bølger</div><div className="value">{bundle.ocean.available ? `${formatNbNumber(now?.waveHeight)} m` : "–"}</div><div className="sub">{bundle.ocean.available ? `fra ${compassLabel(now?.waveDir)}` : "Ingen ocean-dekning"}</div></div>
                <div className="stat"><div className="label">Sjøtemperatur</div><div className="value">{bundle.ocean.available ? `${formatNbNumber(now?.seaTemp)} °C` : "–"}</div><div className="sub">Luft {formatNbNumber(now?.airTemp)} °C</div></div>
                <div className="stat"><div className="label">Havstrøm</div><div className="value">{bundle.ocean.available ? `${formatNbNumber(msToKnots(now?.currentSpeed), 1)} kn` : "–"}</div><div className="sub">{formatNbNumber(now?.currentSpeed, 2)} m/s mot {compassLabel(now?.currentDir)}</div></div>
                <div className="stat"><div className="label">Lufttrykk</div><div className="value">{formatNbNumber(now?.pressure, 0)} hPa</div><div className="sub">{pressure?.trend === "rising" ? "Stigende" : pressure?.trend === "falling" ? "Fallende" : pressure?.trend === "steady" ? "Stabilt" : "–"} {pressure?.delta != null ? `${pressure.delta > 0 ? "+" : ""}${formatNbNumber(pressure.delta)} / 3 t` : ""}</div></div>
                <div className="stat"><div className="label">Nedbør</div><div className="value">{formatNbNumber(now?.precip)} mm</div><div className="sub">{symbolLabel(now?.symbol)}</div></div>
                <div className="stat"><div className="label">Tåke / fukt</div><div className="value">{formatNbNumber(now?.fog, 0)} %</div><div className="sub">Fukt {formatNbNumber(now?.humidity, 0)} % · sky {formatNbNumber(now?.cloud, 0)} %</div></div>
                <div className="stat"><div className="label">Tidevann</div><div className="value">{bundle.tide.available ? `${formatNbNumber(bundle.tide.currentCm, 0)} cm` : "–"}</div><div className="sub">{bundle.tide.available ? (bundle.tide.trend === "rising" ? "Stigende mot flo" : bundle.tide.trend === "falling" ? "Fallende mot fjære" : "Stabilt") : bundle.tide.reason}</div></div>
              </div>
            </section>
            {!bundle.ocean.available && <div className="info-banner">{bundle.ocean.reason}</div>}
            <WindChart hourly={bundle.hourly} limits={limits} oceanAvailable={bundle.ocean.available} />
            <WaveChart hourly={bundle.hourly} limits={limits} available={bundle.ocean.available} reason={bundle.ocean.reason} />
            <TideInstrument tide={bundle.tide} />
          </>
        )}

        {view === "kart" && (
          <section className="panel map-panel">
            <div className="map-toolbar">
              <div>
                <h2>Kartverket sjøkart</h2>
                <p className="tiny">Trykk i kartet for sjøvær på nøyaktig posisjon, også på bankene.</p>
              </div>
              <div className="toolbar">
                {(Object.keys(CHART_LAYERS) as LayerId[]).map((id) => (
                  <button key={id} className={`chip ${layer === id ? "active" : ""}`} onClick={() => setLayer(id)}>
                    {CHART_LAYERS[id].label}
                  </button>
                ))}
                <button className={`chip ${windFlow ? "active" : ""}`} onClick={() => setWindFlow((value) => !value)}>
                  {windFlow ? "Vindstrøm på" : "Vindstrøm av"}
                </button>
              </div>
            </div>
            <SeaMap
              lat={place.lat}
              lon={place.lon}
              layer={layer}
              onPick={(lat, lon) => void pickCoords(lat, lon, "map")}
              windFlow={windFlow}
              windDir={now?.windDir ?? null}
              windSpeed={now?.windSpeed ?? null}
              waveDir={now?.waveDir ?? null}
              currentDir={now?.currentDir ?? null}
            />
            {bundle && (
              <div className="map-toolbar">
                <div className="stat-grid" style={{ width: "100%" }}>
                  <div className="stat"><div className="label">Vind</div><div className="value">{formatNbNumber(now?.windSpeed)} m/s</div><div className="sub">{beaufort?.name ?? "–"} · fra {compassLabel(now?.windDir)}</div></div>
                  <div className="stat"><div className="label">Bølger</div><div className="value">{bundle.ocean.available ? `${formatNbNumber(now?.waveHeight)} m` : "–"}</div><div className="sub">{bundle.ocean.available ? `fra ${compassLabel(now?.waveDir)}` : "Ingen ocean-dekning"}</div></div>
                  <div className="stat"><div className="label">Turvurdering</div><div className="value">{verdict?.title ?? "–"}</div><div className="sub">{coordLabel(place.lat, place.lon)}</div></div>
                </div>
              </div>
            )}
          </section>
        )}

        {view === "dogn" && bundle && (
          <section className="panel">
            <h2>10-dagers sjøvarsel</h2>
            {days.map(([key, points]) => {
              const open = openDay === key;
              return (
                <div className="day-card" key={key}>
                  <button className="day-head" onClick={() => setOpenDay(open ? null : key)}>
                    <strong>{formatDayLong(points[0].time)}</strong>
                    <span>Vind {formatNbNumber(maxNum(points.map((p) => p.windSpeed)))} m/s · kast {formatNbNumber(maxNum(points.map((p) => p.windGust)))}</span>
                    <span>Bølger {bundle.ocean.available ? `${formatNbNumber(maxNum(points.map((p) => p.waveHeight)))} m` : "–"} · {formatNbNumber(minNum(points.map((p) => p.airTemp)))}–{formatNbNumber(maxNum(points.map((p) => p.airTemp)))} °C</span>
                  </button>
                  {open && (
                    <div className="table-scroll">
                      <table className="hour-table">
                        <thead>
                          <tr>
                            <th>Tid</th><th>Vær</th><th>Vind</th><th>Kast</th><th>Retn.</th><th>Bølge</th><th>Temp</th><th>Nedbør</th><th>Trykk</th>
                          </tr>
                        </thead>
                        <tbody>
                          {points.map((point) => (
                            <tr key={point.time}>
                              <td>{formatClock(point.time)}</td>
                              <td>{symbolLabel(point.symbol)}</td>
                              <td>{formatNbNumber(point.windSpeed)}</td>
                              <td>{formatNbNumber(point.windGust)}</td>
                              <td>
                                <span className="dir-arrow" style={{ transform: `rotate(${point.windDir ?? 0}deg)` }}>↑</span> {compassLabel(point.windDir)}
                              </td>
                              <td>{point.waveHeight == null ? "–" : formatNbNumber(point.waveHeight)}</td>
                              <td>{formatNbNumber(point.airTemp)}</td>
                              <td>{formatNbNumber(point.precip)}</td>
                              <td>{formatNbNumber(point.pressure, 0)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        )}

        {view === "vindu" && (
          <section className="panel">
            <h2>Beste værvindu</h2>
            <p className="meta">Sammenhengende perioder på minst tre timer der vind, kast og bølger holder seg under dine grenser de neste 7–10 dagene. MET oppgir kast bare de første døgnene; senere vinduer bruker vind og bølger når kast mangler.</p>
            <div className="limits-grid" style={{ marginTop: 12 }}>
              {windows.length === 0 && <div className="info-banner">Ingen sammenhengende værvindu innenfor grensene i perioden.</div>}
              {windows.map((window) => (
                <article className="window-card" key={`${window.start}-${window.end}`}>
                  <strong>{formatDayShort(window.start)} {formatClock(window.start)} – {formatDayShort(window.end)} {formatClock(window.end)}</strong>
                  <div className="window-meta tiny">
                    <span>{window.hours} timer</span>
                    <span>Maks vind {formatNbNumber(window.peakWind)} m/s</span>
                    <span>Maks kast {window.peakGust == null ? "ikke i langtidsvarsel" : `${formatNbNumber(window.peakGust)} m/s`}</span>
                    <span>Maks bølge {window.peakWave == null ? "utenfor ocean-perioden" : `${formatNbNumber(window.peakWave)} m`}</span>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {view === "bat" && (
          <section className="panel">
            <h2>Båtprofil og personlige grenser</h2>
            <p className="meta">Dette er dine egne planleggingsgrenser for turvurdering og værvindu. De er ikke offisielle sikkerhetsgrenser.</p>
            <div className="preset-row" style={{ margin: "12px 0" }}>
              <button className={`chip ${limits.preset === "sjark" ? "active" : ""}`} onClick={() => applyPreset("sjark")}>Sjark (&lt; 11 m)</button>
              <button className={`chip ${limits.preset === "kystsjark" ? "active" : ""}`} onClick={() => applyPreset("kystsjark")}>Kystsjark (11–15 m)</button>
              <button className={`chip ${limits.preset === "fartoy" ? "active" : ""}`} onClick={() => applyPreset("fartoy")}>Fartøy (15 m+)</button>
            </div>
            <div className="limits-grid">
              <label>Maks vind {formatNbNumber(limits.maxWind)} m/s
                <input type="range" min={4} max={25} step={0.5} value={limits.maxWind} onChange={(e) => updateLimits({ ...limits, preset: "custom", maxWind: Number(e.target.value) })} />
              </label>
              <label>Maks kast {formatNbNumber(limits.maxGust)} m/s
                <input type="range" min={6} max={30} step={0.5} value={limits.maxGust} onChange={(e) => updateLimits({ ...limits, preset: "custom", maxGust: Number(e.target.value) })} />
              </label>
              <label>Maks bølgehøyde {formatNbNumber(limits.maxWave)} m
                <input type="range" min={0.5} max={6} step={0.1} value={limits.maxWave} onChange={(e) => updateLimits({ ...limits, preset: "custom", maxWave: Number(e.target.value) })} />
              </label>
            </div>
          </section>
        )}

        <p className="tiny">Kilder: MET Norway Locationforecast 2.0, Oceanforecast 2.0 og MetAlerts 2.0 · Kartverket sjøkart og tidevann · Stedsnavn fra Kartverket / OpenStreetMap.</p>
      </main>

      <nav className="bottom-nav" aria-label="Hovedmeny">
        {([
          ["bro", "Bro"],
          ["kart", "Kart"],
          ["dogn", "Døgn"],
          ["vindu", "Vindu"],
          ["bat", "Båt"],
        ] as Array<[View, string]>).map(([id, label]) => (
          <button key={id} className={`nav-btn ${view === id ? "active" : ""}`} onClick={() => setView(id)}>
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}
