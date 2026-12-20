"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { CHART_LAYERS } from "@/lib/constants";
import type { GridSample } from "@/lib/live/wind-grid";
import type { RouteWaypoint } from "@/lib/route";
import { MapWindOverlay } from "./MapWindOverlay";

type Props = {
  lat: number;
  lon: number;
  dark: boolean;
  overlay: "wind" | "wave" | "current" | "off";
  grid: GridSample[];
  timeIndex: number;
  route: RouteWaypoint[];
  onPick: (lat: number, lon: number) => void;
  onViewport: (bounds: { south: number; west: number; north: number; east: number }) => void;
};

export function SeaMap({ lat, lon, dark, overlay, grid, timeIndex, route, onPick, onViewport }: Props) {
  const ref = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const tileRef = useRef<L.TileLayer | null>(null);
  const routeRef = useRef<L.Polyline | null>(null);
  const onPickRef = useRef(onPick);
  const onViewportRef = useRef(onViewport);
  onPickRef.current = onPick;
  onViewportRef.current = onViewport;

  const emitViewport = () => {
    const map = mapRef.current;
    if (!map) return;
    const b = map.getBounds();
    onViewportRef.current({ south: b.getSouth(), west: b.getWest(), north: b.getNorth(), east: b.getEast() });
  };

  useEffect(() => {
    if (!ref.current || mapRef.current) return;
    const map = L.map(ref.current, { zoomControl: false, attributionControl: false }).setView([lat, lon], 8);
    const tiles = L.tileLayer(CHART_LAYERS.sjokartraster.url, {
      minZoom: 3,
      maxZoom: 18,
      attribution: "© Kartverket",
    }).addTo(map);
    const marker = L.marker([lat, lon], {
      icon: L.divIcon({ className: "sea-marker", iconSize: [18, 18], iconAnchor: [9, 9] }),
    }).addTo(map);
    map.on("click", (event: L.LeafletMouseEvent) => {
      onPickRef.current(event.latlng.lat, event.latlng.lng);
    });
    map.on("moveend", emitViewport);
    mapRef.current = map;
    markerRef.current = marker;
    tileRef.current = tiles;
    const resize = () => {
      map.invalidateSize();
      emitViewport();
    };
    setTimeout(resize, 80);
    window.addEventListener("resize", resize);
    return () => {
      window.removeEventListener("resize", resize);
      map.remove();
      mapRef.current = null;
    };
    // Map is created once; later updates happen in dedicated effects.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker) return;
    marker.setLatLng([lat, lon]);
  }, [lat, lon]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (routeRef.current) {
      map.removeLayer(routeRef.current);
      routeRef.current = null;
    }
    if (route.length >= 2) {
      routeRef.current = L.polyline(
        route.map((p) => [p.lat, p.lon] as [number, number]),
        { color: "#d4b15a", weight: 3 },
      ).addTo(map);
    }
  }, [route]);

  const unproject = (x: number, y: number) => {
    const map = mapRef.current;
    const stage = ref.current;
    if (!map || !stage) return null;
    const rect = stage.getBoundingClientRect();
    const point = map.containerPointToLatLng([x, y]);
    void rect;
    return { lat: point.lat, lon: point.lng };
  };

  return (
    <div className={`sea-map-stage ${dark ? "dark-chart" : ""}`}>
      <div ref={ref} className="sea-map" data-testid="sea-map" />
      <div className="map-zoom">
        <button type="button" aria-label="Zoom inn" onClick={() => mapRef.current?.zoomIn()}>+</button>
        <button type="button" aria-label="Zoom ut" onClick={() => mapRef.current?.zoomOut()}>−</button>
      </div>
      <MapWindOverlay
        enabled={overlay !== "off"}
        mode={overlay === "off" ? "wind" : overlay}
        grid={grid}
        timeIndex={timeIndex}
        unproject={unproject}
      />
    </div>
  );
}
