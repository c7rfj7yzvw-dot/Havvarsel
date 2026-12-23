"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { compassLabel, msToKnots } from "@/lib/beaufort";
import { daylightBar, formatCountdown, moonInfo } from "@/lib/astro";
import { BOAT_PRESETS, COASTAL_PRESETS, DEFAULT_PLACE } from "@/lib/constants";
import { haversineKm } from "@/lib/geo";
import {
  formatClock,
  formatDayShort,
  formatNbNumber,
  formatUpdated,
  looksLikeCoordLabel,
  osloDateKey,
  roundCoord,
} from "@/lib/format";
import { loadMarineBundle, loadSnapshot } from "@/lib/live/marine";
import { reversePlace, searchPlaces } from "@/lib/live/search";
import { gridHasField, loadWindGrid, mergeOceanFields, type GridSample } from "@/lib/live/wind-grid";
import { windyScaleGradient, windyScaleLabels, type WindyLayer } from "@/lib/windy-palette";
import { hourVerdict, icingRisk, seaState, windAgainstCurrent } from "@/lib/metrics";
import { buildRoute, type RouteWaypoint } from "@/lib/route";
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
  FavoriteSpot,
  HourlyPoint,
  MarineBundle,
  Place,
  SearchHit,
  Snapshot,
  ThemeName,
} from "@/lib/types";
import { assessTrip } from "@/lib/verdict";
import { pressureTrend } from "@/lib/windows";
import { AlertStrip } from "./AlertStrip";
import { Barometer } from "./Barometer";
import { DirArrow } from "./DirArrow";
import { FishingWindows } from "./FishingWindows";
import { ForecastMatrix } from "./ForecastMatrix";
import { Meteogram } from "./Meteogram";
import { MoonDisc } from "./MoonDisc";
import { RegisterSW } from "./RegisterSW";
import { TideInstrument } from "./TideInstrument";
import { WeatherSymbol } from "./WeatherSymbol";

const SeaMap = dynamic(() => import("./SeaMap").then((mod) => mod.SeaMap), { ssr: false });

type Sheet = "varsel" | "fiskervindu" | "tidevann" | "bat";

function groupDays(hourly: HourlyPoint[]) {
  const map = new Map<string, HourlyPoint[]>();
  for (const point of hourly) {
    const key = osloDateKey(point.time);
    const list = map.get(key) ?? [];
    list.push(point);
    map.set(key, list);
  }
  return [...map.entries()].slice(0, 7);
}

function maxNum(values: Array<number | null>): number | null {
  const nums = values.filter((v): v is number => typeof v === "number");
  return nums.length ? Math.max(...nums) : null;
}

function sumNum(values: Array<number | null>): number | null {
  const nums = values.filter((v): v is number => typeof v === "number");
  return nums.length ? nums.reduce((acc, value) => acc + value, 0) : null;
}

function nearestPresets(place: Place, count = 3): Place[] {
  return [...COASTAL_PRESETS]
    .filter((preset) => haversineKm(place.lat, place.lon, preset.lat, preset.lon) > 8)
    .sort((a, b) => haversineKm(place.lat, place.lon, a.lat, a.lon) - haversineKm(place.lat, place.lon, b.lat, b.lon))
    .slice(0, count);
}

function tideRateCmH(samples: MarineBundle["tide"]["samples"], now = Date.now()): number | null {
  if (samples.length < 2) return null;
  let idx = 0;
  let best = Infinity;
  samples.forEach((sample, i) => {
    const dt = Math.abs(new Date(sample.time).getTime() - now);
    if (dt < best) {
      best = dt;
      idx = i;
    }
  });
  const a = samples[Math.max(0, idx - 1)];
  const b = samples[Math.min(samples.length - 1, idx + 1)];
  const hours = (new Date(b.time).getTime() - new Date(a.time).getTime()) / 3600000;
  if (!hours) return null;
  return (b.valueCm - a.valueCm) / hours;
}

function osloNowFraction(date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Oslo",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? "0");
  return (hour + minute / 60) / 24;
}

function timelineLabel(iso: string | undefined): string {
  if (!iso) return "–";
  return `${formatDayShort(iso)} · ${formatClock(iso)}`;
}

export function AppShell() {
  const [theme, setTheme] = useState<ThemeName>("nattbro");
  const [sheet, setSheet] = useState<Sheet | null>(null);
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
  const [openDay, setOpenDay] = useState<string | null>(null);
  const [overlay, setOverlay] = useState<WindyLayer>("wind");
  const [chartStrong, setChartStrong] = useState(false);
  const [pinScreen, setPinScreen] = useState<{ x: number; y: number } | null>(null);
  const [alertOpen, setAlertOpen] = useState(false);
  const [grid, setGrid] = useState<GridSample[]>([]);
  const [timeIndex, setTimeIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [routeMode, setRouteMode] = useState(false);
  const [route, setRoute] = useState<RouteWaypoint[]>([]);
  const [hud, setHud] = useState<{ lat: number; lon: number; bundle: MarineBundle | null; loading: boolean } | null>(null);
  const [placeOpen, setPlaceOpen] = useState(false);
  const viewportTimer = useRef<number | null>(null);
  const gridRequest = useRef(0);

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

  const refreshGrid = useCallback((bounds: { south: number; west: number; north: number; east: number }) => {
    const requestId = ++gridRequest.current;
    void loadWindGrid(bounds, false)
      .then((next) => {
        if (requestId !== gridRequest.current) return;
        setGrid((current) => mergeOceanFields(next, current));
      })
      .catch(() => undefined);
    void loadWindGrid(bounds, true)
      .then((next) => {
        if (requestId !== gridRequest.current) return;
        setGrid(next);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const span = 0.9;
    refreshGrid({
      south: place.lat - span,
      north: place.lat + span,
      west: place.lon - span * 1.7,
      east: place.lon + span * 1.7,
    });
  }, [place.lat, place.lon, refreshGrid]);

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
    const spots = favorites.length
      ? favorites
      : [
          { id: place.id, name: place.name, lat: place.lat, lon: place.lon },
          ...nearestPresets(place).map((preset) => ({ id: preset.id, name: preset.name, lat: preset.lat, lon: preset.lon })),
        ];
    if (!spots.length) {
      setSnapshots({});
      return;
    }
    let cancelled = false;
    Promise.all(
      spots.map(async (spot) => {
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
  }, [favorites, place]);

  useEffect(() => {
    if (!playing) return;
    const handle = window.setInterval(() => {
      setTimeIndex((value) => (value + 1) % 48);
    }, 700);
    return () => window.clearInterval(handle);
  }, [playing]);

  const liveNow = bundle?.hourly[0];
  const verdict = useMemo(
    () => (bundle ? assessTrip(bundle.hourly, bundle.alerts, limits, bundle.ocean.available) : null),
    [bundle, limits],
  );
  const pressure = bundle ? pressureTrend(bundle.hourly) : null;
  const days = bundle ? groupDays(bundle.hourly) : [];
  const sea = seaState(liveNow, bundle?.ocean.available ?? false);
  const against = windAgainstCurrent(liveNow, bundle?.ocean.available ?? false);
  const icing = icingRisk(liveNow, bundle?.ocean.available ?? false);
  const moon = moonInfo();
  const daylight = daylightBar(place.lat, place.lon);
  const routePlan = buildRoute(route, limits.cruiseSpeedKn, liveNow);
  const compareSpots = favorites.length
    ? favorites
    : [
        { id: place.id, name: place.name, lat: place.lat, lon: place.lon },
        ...nearestPresets(place).map((preset) => ({ id: preset.id, name: preset.name, lat: preset.lat, lon: preset.lon })),
      ];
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
      // Keep fallback title.
    }
    applyPlace({
      id: `${source}-${lat.toFixed(4)}-${lon.toFixed(4)}`,
      name,
      subtitle,
      lat,
      lon,
      source,
    });
  };

  const locateGps = () => {
    if (!navigator.geolocation) {
      setGpsNote("GPS er ikke tilgjengelig i denne nettleseren.");
      return;
    }
    setGpsNote("Henter posisjon…");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsNote(null);
        void pickCoords(pos.coords.latitude, pos.coords.longitude, "gps");
      },
      () => setGpsNote("Fant ikke GPS-posisjon."),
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

  const oceanPending = (overlay === "wave" || overlay === "current") && !gridHasField(grid, overlay);

  const onViewport = (bounds: { south: number; west: number; north: number; east: number }) => {
    if (viewportTimer.current) window.clearTimeout(viewportTimer.current);
    viewportTimer.current = window.setTimeout(() => {
      refreshGrid(bounds);
    }, 700);
  };

  const onMapPick = (lat: number, lon: number) => {
    if (routeMode) {
      setRoute((current) => (current.length >= 5 ? current : [...current, { lat, lon }]));
      return;
    }
    setHud({ lat, lon, bundle: null, loading: true });
    loadMarineBundle(roundCoord(lat), roundCoord(lon))
      .then((data) => setHud({ lat, lon, bundle: data, loading: false }))
      .catch(() => setHud({ lat, lon, bundle: null, loading: false }));
  };

  const sheetTabs: Array<[Sheet, string]> = [
    ["varsel", "Varsel"],
    ["fiskervindu", "Fiskervindu"],
    ["tidevann", "Tidevann"],
    ["bat", "Båt"],
  ];
  const isFavorite = favorites.some((spot) => Math.abs(spot.lat - place.lat) < 0.001 && Math.abs(spot.lon - place.lon) < 0.001);
  const pinLat = hud?.lat ?? place.lat;
  const pinLon = hud?.lon ?? place.lon;
  const pinPoint = hud?.bundle?.hourly[Math.min(timeIndex, (hud.bundle.hourly.length || 1) - 1)] ?? liveNow;
  const pinVerdict = pinPoint ? hourVerdict(pinPoint, limits, hud?.bundle?.ocean.available ?? bundle?.ocean.available ?? false) : null;
  const activeAlert = bundle?.alerts[0] ?? null;
  const layerButtons: Array<[WindyLayer, string]> = [
    ["wind", "Vind"],
    ["wave", "Bølger"],
    ["current", "Strøm"],
    ["temp", "Temp"],
  ];


  return (
    <div className={`app-shell windy-shell ${sheet ? "sheet-open" : ""}`}>
      <RegisterSW />
      <SeaMap
        lat={place.lat}
        lon={place.lon}
        pinLat={pinLat}
        pinLon={pinLon}
        chartStrong={chartStrong}
        overlay={overlay}
        grid={grid}
        timeIndex={timeIndex}
        route={route}
        onPick={onMapPick}
        onViewport={onViewport}
        onPinScreen={setPinScreen}
      />

      <div className="windy-top">
        <button className="windy-search" onClick={() => setPlaceOpen(true)} aria-haspopup="dialog">
          <span aria-hidden="true">⌕</span>
          <strong>{place.name}</strong>
          <em>{formatNbNumber(liveNow?.windSpeed)} m/s</em>
        </button>
        <button className="icon-btn" onClick={locateGps} aria-label="Min posisjon">⌖</button>
        <button className={`icon-btn ${isFavorite ? "active" : ""}`} onClick={toggleFavorite} aria-label={isFavorite ? "Fjern favoritt" : "Lagre favoritt"}>
          {isFavorite ? "★" : "☆"}
        </button>
      </div>

      {activeAlert && (
        <button className={`windy-alert ${activeAlert.severity}`} onClick={() => setAlertOpen((value) => !value)}>
          ⚠ {activeAlert.eventName} · {activeAlert.area} ›
        </button>
      )}
      {alertOpen && activeAlert && (
        <div className="windy-alert-detail">
          <AlertStrip alerts={bundle?.alerts ?? []} />
        </div>
      )}

      <div className="windy-rail" aria-label="Kartlag">
        {layerButtons.map(([id, label]) => (
          <button key={id} className={`rail-btn ${overlay === id ? "active" : ""}`} onClick={() => setOverlay(id)}>
            <span>{label}</span>
          </button>
        ))}
        <button className={`rail-btn ${chartStrong ? "active" : ""}`} onClick={() => setChartStrong((value) => !value)}>
          <span>Sjøkart</span>
        </button>
        <button className={`rail-btn ${routeMode ? "active" : ""}`} onClick={() => setRouteMode((value) => !value)}>
          <span>Rute</span>
        </button>
      </div>

      {pinScreen && (
        <div className="windy-pin-badge" style={{ left: pinScreen.x + 16, top: Math.max(72, pinScreen.y - 42) }}>
          <i className={`day-dot ${pinVerdict ?? "obs"}`} />
          <span>
            {hud?.loading
              ? "Henter…"
              : `${formatNbNumber(pinPoint?.windSpeed)} m/s · ${pinPoint?.waveHeight == null ? "–" : `${formatNbNumber(pinPoint.waveHeight)} m`}`}
          </span>
        </div>
      )}

      {oceanPending && (
        <div className="windy-ocean-wait" role="status">
          {overlay === "wave" ? "Henter bølger…" : "Henter strøm…"}
        </div>
      )}

      {route.length >= 2 && (
        <div className="windy-route">
          <strong>Rutevær · {formatNbNumber(routePlan.totalNm)} nm</strong>
          <span className="tiny">ETA {routePlan.etaHours == null ? "–" : `${formatNbNumber(routePlan.etaHours, 1)} t`}</span>
          {route.length > 0 && <button className="chip" onClick={() => setRoute([])}>Nullstill</button>}
        </div>
      )}

      <div className="windy-dock">
        <div className="windy-scale" data-testid="map-legend">
          <i style={{ background: windyScaleGradient(overlay) }} />
          <span>{windyScaleLabels(overlay)}</span>
        </div>
        <div className="time-scrubber" data-testid="time-scrubber">
          <button className="btn" onClick={() => setPlaying((value) => !value)}>{playing ? "Pause" : "▶"}</button>
          <input
            type="range"
            min={0}
            max={47}
            value={timeIndex}
            onChange={(e) => setTimeIndex(Number(e.target.value))}
            aria-label="Tidslinje 48 timer"
          />
          <span className="tiny">{timelineLabel(bundle?.hourly[timeIndex]?.time)}</span>
        </div>
        <nav className="windy-tabs" aria-label="Varselskuffer">
          {sheetTabs.map(([id, label]) => (
            <button key={id} className={`sheet-tab ${sheet === id ? "active" : ""}`} onClick={() => setSheet(sheet === id ? null : id)}>
              {label}
            </button>
          ))}
        </nav>
      </div>

      {placeOpen && (
        <div className="place-sheet" role="dialog" aria-label="Stedsvelger">
          <div className="place-sheet-card">
            <div className="brand-row">
              <strong>Stedsvelger</strong>
              <button className="btn" onClick={() => setPlaceOpen(false)}>Lukk</button>
            </div>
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
                        setPlaceOpen(false);
                      }}
                    >
                      <strong>{hit.name}</strong>
                      <div className="tiny">{hit.subtitle}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button className="btn btn-primary" onClick={() => { locateGps(); setPlaceOpen(false); }}>Min posisjon</button>
            {favorites.length > 0 && (
              <div className="chip-row">
                {favorites.map((spot) => (
                  <button
                    key={spot.id}
                    className="chip"
                    onClick={() => {
                      applyPlace({ id: spot.id, name: spot.name, subtitle: "Favoritt", lat: spot.lat, lon: spot.lon, source: "favorite" });
                      setPlaceOpen(false);
                    }}
                  >
                    {spot.name}
                  </button>
                ))}
              </div>
            )}
            <div className="chip-row">
              {COASTAL_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  className={`chip ${place.id === preset.id ? "active" : ""}`}
                  onClick={() => {
                    applyPlace(preset);
                    setPlaceOpen(false);
                  }}
                >
                  {preset.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {sheet && (
        <section className="windy-sheet" data-testid="windy-sheet">
          <div className="sheet-handle" />
          <div className="brand-row">
            <strong>{sheetTabs.find(([id]) => id === sheet)?.[1]}</strong>
            <button className="btn" onClick={() => setSheet(null)} aria-label="Lukk">✕</button>
          </div>
          <div className="sheet-body">
            {gpsNote && <div className="info-banner">{gpsNote}</div>}
            {offline && <div className="offline-banner">Frakoblet visning. Sist oppdatert {formatUpdated(bundle?.fetchedAt)}.</div>}
            {error && !offline && <div className="error-banner">{error}</div>}
            {loading && <div className="info-banner">Henter live sjøvær fra MET Norway og Kartverket…</div>}

            {sheet === "varsel" && bundle && verdict && (
              <>
                <p className="meta">{verdict.title} · {verdict.summary}</p>
                <ForecastMatrix hourly={bundle.hourly} oceanAvailable={bundle.ocean.available} />
                <Meteogram hourly={bundle.hourly} oceanAvailable={bundle.ocean.available} />
                <section className="panel">
                  <h2>Dekksmetrikker</h2>
                  <div className="stat-grid deck-grid">
                    <div className="stat">
                      <div className="label">Sprøyteising</div>
                      <div className={`metric-badge icing-${icing.level}`}>{icing.label}</div>
                      <div className="sub">{icing.guidance}</div>
                    </div>
                    <div className="stat">
                      <div className="label">Vind mot strøm</div>
                      <div className={`metric-badge ${against.active ? "warn" : "ok"}`}>{against.label}</div>
                      <div className="sub">{against.detail}</div>
                    </div>
                    <div className="stat">
                      <div className="label">Krapp sjø</div>
                      <div className="value">{sea.chopLabel}</div>
                      <div className="sub">{sea.periodLabel} · {sea.character}</div>
                    </div>
                    <div className="stat">
                      <div className="label">Havstrøm</div>
                      <div className="value">{bundle.ocean.available ? `${formatNbNumber(msToKnots(liveNow?.currentSpeed), 1)} kn` : "–"}</div>
                      <div className="sub">{formatNbNumber(liveNow?.currentSpeed, 2)} m/s mot {compassLabel(liveNow?.currentDir)}</div>
                    </div>
                    <div className="stat">
                      <div className="label">Sjøtemp</div>
                      <div className="value">{bundle.ocean.available ? `${formatNbNumber(liveNow?.seaTemp)} °C` : "–"}</div>
                      <div className="sub">Luft {formatNbNumber(liveNow?.airTemp)} °C</div>
                    </div>
                    <div className="stat">
                      <div className="label">Lufttrykk og trend</div>
                      <div className="value">{formatNbNumber(liveNow?.pressure, 0)} hPa</div>
                      <div className="sub">{pressure?.trend === "rising" ? "Stigende" : pressure?.trend === "falling" ? "Fallende" : "Stabilt"}</div>
                    </div>
                  </div>
                  <p className="chart-note">{sea.note}</p>
                </section>
                <Barometer hourly={bundle.hourly} trend={pressure?.trend ?? "unknown"} delta={pressure?.delta ?? null} />
                <section className="panel">
                  <h2>7-dagers maritim tabell</h2>
                  {days.map(([key, points]) => {
                    const open = openDay === key;
                    const mid = points[Math.min(points.length - 1, Math.floor(points.length / 2))] ?? points[0];
                    const dayLevel = points.reduce<"go" | "obs" | "stay">((worst, point) => {
                      const level = hourVerdict(point, limits, bundle.ocean.available);
                      if (worst === "stay" || level === "stay") return "stay";
                      if (worst === "obs" || level === "obs") return "obs";
                      return "go";
                    }, "go");
                    const rain = sumNum(points.map((point) => point.precip));
                    return (
                      <div className="day-card" key={key}>
                        <button className="day-head" onClick={() => setOpenDay(open ? null : key)}>
                          <span className={`day-dot ${dayLevel}`} aria-hidden="true" />
                          <WeatherSymbol symbol={mid.symbol} size={22} />
                          <strong>{formatDayShort(points[0].time)}</strong>
                          <span className="day-wind">
                            {formatNbNumber(maxNum(points.map((p) => p.windSpeed)))}
                            <DirArrow deg={mid.windDir == null ? 0 : (mid.windDir + 180) % 360} size={13} />
                          </span>
                          <span>{formatNbNumber(maxNum(points.map((p) => p.windGust)))}</span>
                          <span>{bundle.ocean.available ? `${formatNbNumber(maxNum(points.map((p) => p.waveHeight)))} m` : "–"}</span>
                          <span>{rain == null ? "–" : `${formatNbNumber(rain)} mm`}</span>
                        </button>
                      </div>
                    );
                  })}
                </section>
              </>
            )}

            {sheet === "fiskervindu" && bundle && verdict && (
              <>
                <FishingWindows hourly={bundle.hourly} limits={limits} oceanAvailable={bundle.ocean.available} />
                <section className="panel">
                  <h2>Båtvurdering</h2>
                  <p>{verdict.summary} {verdict.worstParam}</p>
                  <ul>
                    {verdict.reasons.slice(0, 4).map((reason) => (
                      <li key={reason}>{reason}</li>
                    ))}
                  </ul>
                </section>
              </>
            )}

            {sheet === "tidevann" && bundle && (
              <>
                <TideInstrument tide={bundle.tide} />
                <section className="panel">
                  <h2>Neste flo og fjære</h2>
                  <div className="stat-grid tide-stat-grid">
                    <div className="stat"><div className="label">Neste flo</div><div className="value">{bundle.tide.nextHigh ? formatClock(bundle.tide.nextHigh.time) : "–"}</div><div className="sub">{formatCountdown(bundle.tide.nextHigh?.time)}</div></div>
                    <div className="stat"><div className="label">Neste fjære</div><div className="value">{bundle.tide.nextLow ? formatClock(bundle.tide.nextLow.time) : "–"}</div><div className="sub">{formatCountdown(bundle.tide.nextLow?.time)}</div></div>
                    <div className="stat"><div className="label">Tidevannsforskjell</div><div className="value">{bundle.tide.available ? `${formatNbNumber((bundle.tide.nextHigh?.valueCm ?? 0) - (bundle.tide.nextLow?.valueCm ?? 0), 0)} cm` : "–"}</div><div className="sub">{bundle.tide.stationName ?? "Kartverket"}</div></div>
                    <div className="stat">
                      <div className="label">Nåværende nivå</div>
                      <div className="value">{bundle.tide.available ? `${formatNbNumber(bundle.tide.currentCm, 0)} cm` : "–"}</div>
                      <div className="sub">
                        {bundle.tide.trend === "rising" ? "Stigende" : bundle.tide.trend === "falling" ? "Fallende" : "Stabilt"}
                        {tideRateCmH(bundle.tide.samples) != null ? ` · ${formatNbNumber(tideRateCmH(bundle.tide.samples), 0)} cm/t` : ""}
                      </div>
                    </div>
                  </div>
                </section>
                <section className="panel" data-testid="moon-panel">
                  <h2>Månefase og dagslys</h2>
                  <div className="moon-row">
                    <MoonDisc phase={moon.phase} illumination={moon.illumination} />
                    <div>
                      <p>{moon.name} · {formatNbNumber(moon.illumination * 100, 0)} % belyst</p>
                      <p className="meta">{moon.tideKind === "spring" ? "Springflo" : moon.tideKind === "neap" ? "Nippflo" : "Mellom spring og nipp"}</p>
                    </div>
                  </div>
                  <div className="daylight-wrap">
                    <div className="daylight-bar" aria-label="Dagslys, skumring og mørketid">
                      {daylight.map((slot) => (
                        <span key={slot.hour} className={`daylight-cell ${slot.phase}`} title={`${slot.hour}:00 ${slot.label}`} />
                      ))}
                    </div>
                    <span className="daylight-now" style={{ left: `${osloNowFraction() * 100}%` }}>Nå</span>
                  </div>
                </section>
                <section className="panel" data-testid="grounds-table">
                  <h2>Sammenlign felt og havner</h2>
                  {favorites.length === 0 && <p className="meta">Viser dette stedet og tre nærmeste kyststeder. Lagrede favoritter vises her.</p>}
                  <div className="table-scroll">
                    <table className="hour-table">
                      <thead>
                        <tr><th>Sted</th><th>Vind</th><th>Kast</th><th>Bølge</th><th>Strøm</th><th>Varsel</th></tr>
                      </thead>
                      <tbody>
                        {compareSpots.map((spot) => {
                          const snap = snapshots[spot.id];
                          return (
                            <tr key={spot.id}>
                              <td>
                                <button className="linkish" onClick={() => applyPlace({ id: spot.id, name: spot.name, subtitle: favorites.length ? "Favoritt" : "Sammenligning", lat: spot.lat, lon: spot.lon, source: favorites.length ? "favorite" : "preset" })}>
                                  {spot.name}
                                </button>
                              </td>
                              <td>{formatNbNumber(snap?.windSpeed)}</td>
                              <td>{formatNbNumber(snap?.windGust)}</td>
                              <td>{snap?.oceanAvailable ? formatNbNumber(snap.waveHeight) : "–"}</td>
                              <td>{snap?.currentSpeed == null ? "–" : formatNbNumber(snap.currentSpeed, 2)}</td>
                              <td>{snap?.alertCount ? `${snap.alertCount} varsel` : "Ingen"}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              </>
            )}

            {sheet === "bat" && (
              <>
                <section className="panel">
                  <h2>Båtprofil</h2>
                  <div className="preset-row boat-presets">
                    <button className={`chip ${limits.preset === "sjark" ? "active" : ""}`} onClick={() => updateLimits({ ...BOAT_PRESETS.sjark })}>Sjark</button>
                    <button className={`chip ${limits.preset === "kystsjark" ? "active" : ""}`} onClick={() => updateLimits({ ...BOAT_PRESETS.kystsjark })}>Kystsjark</button>
                    <button className={`chip ${limits.preset === "fartoy" ? "active" : ""}`} onClick={() => updateLimits({ ...BOAT_PRESETS.fartoy })}>Fartøy</button>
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
                    <label>Marsjfart {formatNbNumber(limits.cruiseSpeedKn, 1)} kn
                      <input type="range" min={4} max={18} step={0.5} value={limits.cruiseSpeedKn} onChange={(e) => updateLimits({ ...limits, preset: "custom", cruiseSpeedKn: Number(e.target.value) })} />
                    </label>
                  </div>
                </section>
                <section className="panel">
                  <h2>Tema</h2>
                  <div className="theme-cards">
                    <button className={`theme-card nattbro ${theme === "nattbro" ? "active" : ""}`} onClick={() => setTheme("nattbro")}>
                      <span className="theme-preview" />
                      <strong>Nattbro</strong>
                      <em>Mørk bro</em>
                    </button>
                    <button className={`theme-card rodnatt ${theme === "rodnatt" ? "active" : ""}`} onClick={() => setTheme("rodnatt")}>
                      <span className="theme-preview" />
                      <strong>Rødt nattlys</strong>
                      <em>Natt på brua</em>
                    </button>
                    <button className={`theme-card dagslys ${theme === "dagslys" ? "active" : ""}`} onClick={() => setTheme("dagslys")}>
                      <span className="theme-preview" />
                      <strong>Dagslys</strong>
                      <em>Høy kontrast</em>
                    </button>
                  </div>
                </section>
                <section className="panel">
                  <h2>Kilder</h2>
                  <p className="tiny source-note">MET Norway Locationforecast 2.0, Oceanforecast 2.0 og MetAlerts 2.0 · Kartverket sjøkart og tidevann · Stedsnavn fra Kartverket / OpenStreetMap.</p>
                </section>
              </>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
