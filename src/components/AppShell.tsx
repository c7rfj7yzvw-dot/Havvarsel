"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { compassLabel, msToKnots } from "@/lib/beaufort";
import { daylightBar, formatCountdown, moonInfo } from "@/lib/astro";
import { BOAT_PRESETS, COASTAL_PRESETS, DEFAULT_PLACE } from "@/lib/constants";
import { haversineKm } from "@/lib/geo";
import {
  coordLabel,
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
import { loadWindGrid, type GridSample } from "@/lib/live/wind-grid";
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
import { CompassRose } from "./CompassRose";
import { DirArrow } from "./DirArrow";
import { FishingWindows } from "./FishingWindows";
import { HourlyStrip } from "./HourlyStrip";
import { Meteogram } from "./Meteogram";
import { MoonDisc } from "./MoonDisc";
import { OceanHero } from "./OceanHero";
import { RegisterSW } from "./RegisterSW";
import { TideInstrument } from "./TideInstrument";
import { WeatherSymbol } from "./WeatherSymbol";

const SeaMap = dynamic(() => import("./SeaMap").then((mod) => mod.SeaMap), { ssr: false });

type View = "varsel" | "kart" | "tidevann" | "bat";

function NavIcon({ view }: { view: View }) {
  const common = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7 };
  switch (view) {
    case "varsel":
      return (
        <svg {...common} aria-hidden="true">
          <path d="M4 15c2-4 4-6 8-6s6 2 8 6" />
          <path d="M7 18h10" />
          <circle cx="12" cy="7" r="2.2" />
        </svg>
      );
    case "kart":
      return (
        <svg {...common} aria-hidden="true">
          <path d="M4 6.5 9 4.5l6 2 5-2v13l-5 2-6-2-5 2z" />
          <path d="M9 4.5v13M15 6.5v13" />
        </svg>
      );
    case "tidevann":
      return (
        <svg {...common} aria-hidden="true">
          <path d="M3 14c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 2-2 4-2" />
          <path d="M3 18c2 0 2-2 4-2s2 2 4 2 2-2 4-2 2 2 4 2 2-2 4-2" />
        </svg>
      );
    case "bat":
      return (
        <svg {...common} aria-hidden="true">
          <path d="M4 15h16l-2 4H6z" />
          <path d="M12 15V6l6 5" />
        </svg>
      );
    default: {
      const exhaustive: never = view;
      return exhaustive;
    }
  }
}
type Overlay = "wind" | "wave" | "current" | "off";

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

function legendStops(overlay: Overlay): string {
  switch (overlay) {
    case "wind":
      return "0 · 5 · 10 · 15 · 20+ m/s";
    case "wave":
      return "0 · 1 · 2 · 3+ m";
    case "current":
      return "0 · 0,3 · 0,7+ m/s";
    case "off":
      return "";
    default: {
      const exhaustive: never = overlay;
      return exhaustive;
    }
  }
}

export function AppShell() {
  const [theme, setTheme] = useState<ThemeName>("nattbro");
  const [view, setView] = useState<View>("varsel");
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
  const [overlay, setOverlay] = useState<Overlay>("wind");
  const [darkChart, setDarkChart] = useState(true);
  const [grid, setGrid] = useState<GridSample[]>([]);
  const [timeIndex, setTimeIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [routeMode, setRouteMode] = useState(false);
  const [route, setRoute] = useState<RouteWaypoint[]>([]);
  const [hud, setHud] = useState<{ lat: number; lon: number; bundle: MarineBundle | null; loading: boolean } | null>(null);
  const [placeOpen, setPlaceOpen] = useState(false);
  const viewportTimer = useRef<number | null>(null);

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
    window.scrollTo(0, 0);
  }, [view]);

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
  const hudVerdict =
    hud?.bundle?.hourly[0] != null ? hourVerdict(hud.bundle.hourly[0], limits, hud.bundle.ocean.available) : null;
  const hudVerdictLabel = hudVerdict === "go" ? "Gå ut" : hudVerdict === "obs" ? "Vær obs" : hudVerdict === "stay" ? "Bli i havn" : null;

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

  const onViewport = (bounds: { south: number; west: number; north: number; east: number }) => {
    if (viewportTimer.current) window.clearTimeout(viewportTimer.current);
    viewportTimer.current = window.setTimeout(() => {
      loadWindGrid(bounds, overlay === "wave" || overlay === "current")
        .then(setGrid)
        .catch(() => undefined);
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

  const navItems: Array<[View, string]> = [
    ["varsel", "Varsel"],
    ["kart", "Kart"],
    ["tidevann", "Tidevann"],
    ["bat", "Båt"],
  ];
  const nav = navItems.map(([id, label]) => (
    <button key={id} className={`nav-btn ${view === id ? "active" : ""}`} onClick={() => setView(id)}>
      <NavIcon view={id} />
      <span>{label}</span>
    </button>
  ));
  const isFavorite = favorites.some((spot) => Math.abs(spot.lat - place.lat) < 0.001 && Math.abs(spot.lon - place.lon) < 0.001);

  return (
    <div className={`app-shell view-${view}`}>
      <RegisterSW />
      <aside className="side-nav">
        <div className="brand">
          <div className="brand-mark">HV</div>
          <div>
            <h1>Havvarsel</h1>
            <p className="tiny">Sjøvær for fiskere</p>
          </div>
        </div>
        <div className="side-nav-links">{nav}</div>
      </aside>

      <div className="app-main">
        <header className="topbar slim-topbar">
          <button className="place-pill" onClick={() => setPlaceOpen(true)} aria-haspopup="dialog">
            <strong>{place.name}</strong>
            <span className="place-chevron" aria-hidden="true">⌄</span>
          </button>
          <div className="toolbar">
            <button className="icon-btn" onClick={locateGps} aria-label="Min posisjon">⌖</button>
            <button className={`icon-btn ${isFavorite ? "active" : ""}`} onClick={toggleFavorite} aria-label={isFavorite ? "Fjern favoritt" : "Lagre favoritt"}>
              {isFavorite ? "★" : "☆"}
            </button>
          </div>
        </header>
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

        <main className="main">
          {gpsNote && <div className="info-banner">{gpsNote}</div>}
          {offline && <div className="offline-banner">Frakoblet visning. Sist oppdatert {formatUpdated(bundle?.fetchedAt)}.</div>}
          {error && !offline && <div className="error-banner">{error}</div>}
          {loading && <div className="info-banner">Henter live sjøvær fra MET Norway og Kartverket…</div>}

          {view === "varsel" && bundle && verdict && (
            <>
              {bundle.alerts.length ? <AlertStrip alerts={bundle.alerts} /> : null}
              <OceanHero
                lat={place.lat}
                lon={place.lon}
                placeName={place.name}
                placeSource={place.source}
                theme={theme}
                windSpeed={liveNow?.windSpeed ?? null}
                windGust={liveNow?.windGust ?? null}
                windDir={liveNow?.windDir ?? null}
                waveHeight={liveNow?.waveHeight ?? null}
                waveDir={liveNow?.waveDir ?? null}
                currentSpeed={liveNow?.currentSpeed ?? null}
                currentDir={liveNow?.currentDir ?? null}
                airTemp={liveNow?.airTemp ?? null}
                seaTemp={liveNow?.seaTemp ?? null}
                precip={liveNow?.precip ?? null}
                cloud={liveNow?.cloud ?? null}
                fog={liveNow?.fog ?? null}
                symbol={liveNow?.symbol ?? null}
                oceanAvailable={bundle.ocean.available}
                verdict={verdict}
              />
              <FishingWindows hourly={bundle.hourly} limits={limits} oceanAvailable={bundle.ocean.available} />
              <HourlyStrip hourly={bundle.hourly} oceanAvailable={bundle.ocean.available} />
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
              <div className="hero-grid">
                <section className="panel">
                  <h2>Vind, bølge og strøm</h2>
                  <CompassRose
                    windDir={liveNow?.windDir ?? null}
                    windSpeed={liveNow?.windSpeed ?? null}
                    waveDir={liveNow?.waveDir ?? null}
                    waveHeight={liveNow?.waveHeight ?? null}
                    currentDir={liveNow?.currentDir ?? null}
                    currentSpeed={liveNow?.currentSpeed ?? null}
                  />
                </section>
                <Barometer hourly={bundle.hourly} trend={pressure?.trend ?? "unknown"} delta={pressure?.delta ?? null} />
              </div>
              <section className="panel">
                <h2>7-dagers maritim tabell</h2>
                <div className="day-legend tiny">
                  <span>Dag</span>
                  <span>Vind</span>
                  <span>Kast</span>
                  <span>Bølge</span>
                  <span>Regn</span>
                </div>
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
                      {open && (
                        <div className="table-scroll">
                          <table className="hour-table">
                            <thead>
                              <tr><th>Tid</th><th>Vind</th><th>Kast</th><th>Bølge</th><th>Regn</th><th>Trykk</th></tr>
                            </thead>
                            <tbody>
                              {points.filter((_, i) => i % 3 === 0).map((point) => (
                                <tr key={point.time}>
                                  <td>{formatClock(point.time)}</td>
                                  <td>
                                    {formatNbNumber(point.windSpeed)}
                                    <DirArrow deg={point.windDir == null ? 0 : (point.windDir + 180) % 360} size={12} />
                                  </td>
                                  <td>{formatNbNumber(point.windGust)}</td>
                                  <td>{point.waveHeight == null ? "–" : formatNbNumber(point.waveHeight)}</td>
                                  <td>{point.precip == null ? "–" : formatNbNumber(point.precip)}</td>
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
            </>
          )}

          {view === "kart" && (
            <section className="map-shell" data-testid="kart-view">
              <div className="map-float-tools">
                {([
                  ["wind", "Vind"],
                  ["wave", "Bølger"],
                  ["current", "Strøm"],
                  ["off", "Av"],
                ] as Array<[Overlay, string]>).map(([id, label]) => (
                  <button key={id} className={`chip ${overlay === id ? "active" : ""}`} onClick={() => setOverlay(id)}>
                    {label}
                  </button>
                ))}
                <button className={`chip ${darkChart ? "active" : ""}`} onClick={() => setDarkChart((v) => !v)}>
                  {darkChart ? "Mørkt sjøkart" : "Lyst sjøkart"}
                </button>
                <button className={`chip ${routeMode ? "active" : ""}`} onClick={() => setRouteMode((v) => !v)}>
                  Rutevær
                </button>
                {route.length > 0 && (
                  <button className="chip" onClick={() => setRoute([])}>Nullstill rute</button>
                )}
              </div>
              <SeaMap
                lat={place.lat}
                lon={place.lon}
                dark={darkChart}
                overlay={overlay}
                grid={grid}
                timeIndex={timeIndex}
                route={route}
                onPick={onMapPick}
                onViewport={onViewport}
              />
              {overlay !== "off" && (
                <div className={`map-legend ${overlay}`} data-testid="map-legend">
                  <i className="map-legend-bar" />
                  <span>{legendStops(overlay)}</span>
                </div>
              )}
              {hud && (
                <div className="map-hud" data-testid="map-hud">
                  <div className="map-hud-top">
                    <span>{coordLabel(hud.lat, hud.lon, 2)}</span>
                    {hudVerdict && hudVerdictLabel ? <span className={`hud-badge ${hudVerdict}`}>{hudVerdictLabel}</span> : null}
                    {hud.bundle && (
                      <button
                        className="btn btn-primary"
                        onClick={() => {
                          void pickCoords(hud.lat, hud.lon, "map");
                          setHud(null);
                          setView("varsel");
                        }}
                      >
                        Velg
                      </button>
                    )}
                  </div>
                  <div className="map-hud-sub">
                    {hud.loading
                      ? "Henter punktvarsel…"
                      : hud.bundle
                        ? `Vind ${formatNbNumber(hud.bundle.hourly[0]?.windSpeed)} m/s (kast ${formatNbNumber(hud.bundle.hourly[0]?.windGust)}) · Bølge ${hud.bundle.ocean.available ? `${formatNbNumber(hud.bundle.hourly[0]?.waveHeight)} m` : "–"} · Sjø ${formatNbNumber(hud.bundle.hourly[0]?.seaTemp)}°C`
                        : "Kunne ikke hente punktvarsel"}
                  </div>
                </div>
              )}
              {route.length >= 2 && (
                <div className="route-card">
                  <strong>Rutevær · {formatNbNumber(routePlan.totalNm)} nm</strong>
                  <div className="tiny">
                    ETA {routePlan.etaHours == null ? "–" : `${formatNbNumber(routePlan.etaHours, 1)} t`} ved {formatNbNumber(limits.cruiseSpeedKn, 1)} kn
                  </div>
                  {routePlan.legs.map((leg, i) => (
                    <div key={`${leg.from.lat}-${i}`} className={routePlan.roughest === i ? "route-leg rough" : "route-leg"}>
                      Etappe {i + 1}: {formatNbNumber(leg.distanceNm)} nm · vind {formatNbNumber(leg.windSpeed)} m/s
                      {leg.headwind != null ? ` · motvind ${formatNbNumber(leg.headwind)} m/s` : ""}
                      {leg.beamSea ? " · tverr sjø" : ""}
                      {leg.waveHeight != null ? ` · bølge ${formatNbNumber(leg.waveHeight)} m` : ""}
                    </div>
                  ))}
                </div>
              )}
              <div className="time-scrubber" data-testid="time-scrubber">
                <button className="btn" onClick={() => setPlaying((v) => !v)}>{playing ? "Pause" : "Spill"}</button>
                <input
                  type="range"
                  min={0}
                  max={47}
                  value={timeIndex}
                  onChange={(e) => setTimeIndex(Number(e.target.value))}
                  aria-label="Tidslinje 48 timer"
                />
                <span className="tiny">{bundle?.hourly[timeIndex] ? formatClock(bundle.hourly[timeIndex].time) : `+${timeIndex} t`}</span>
              </div>
            </section>
          )}

          {view === "tidevann" && bundle && (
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
                <div className="daylight-scale tiny"><span>00</span><span>06</span><span>12</span><span>18</span><span>24</span></div>
                <p className="tiny">{daylight.every((slot) => slot.phase === "polar-night" || slot.phase === "night") ? "Mørketid eller natt hele døgnet." : "Gult = dag, gråblått = skumring, mørkt = natt."}</p>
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

          {view === "bat" && (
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

          {view !== "kart" && view !== "bat" && (
            <p className="tiny">Kilder: MET Norway Locationforecast 2.0, Oceanforecast 2.0 og MetAlerts 2.0 · Kartverket sjøkart og tidevann · Stedsnavn fra Kartverket / OpenStreetMap.</p>
          )}
        </main>
      </div>

      <nav className="bottom-nav" aria-label="Hovedmeny">
        {nav}
      </nav>
    </div>
  );
}
