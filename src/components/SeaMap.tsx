"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { CHART_LAYERS } from "@/lib/constants";
import type { GridSample } from "@/lib/live/wind-grid";
import type { RouteWaypoint } from "@/lib/route";
import type { WindyLayer } from "@/lib/windy-palette";
import { MapWindOverlay } from "./MapWindOverlay";

type Props = {
  lat: number;
  lon: number;
  pinLat: number;
  pinLon: number;
  chartStrong: boolean;
  overlay: WindyLayer;
  grid: GridSample[];
  timeIndex: number;
  route: RouteWaypoint[];
  onPick: (lat: number, lon: number) => void;
  onViewport: (bounds: { south: number; west: number; north: number; east: number }) => void;
  onPinScreen?: (point: { x: number; y: number } | null) => void;
};

export function SeaMap({
  lat,
  lon,
  pinLat,
  pinLon,
  chartStrong,
  overlay,
  grid,
  timeIndex,
  route,
  onPick,
  onViewport,
  onPinScreen,
}: Props) {
  const ref = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const pinRef = useRef<L.Marker | null>(null);
  const routeRef = useRef<L.Polyline | null>(null);
  const onPickRef = useRef(onPick);
  const onViewportRef = useRef(onViewport);
  const onPinScreenRef = useRef(onPinScreen);
  onPickRef.current = onPick;
  onViewportRef.current = onViewport;
  onPinScreenRef.current = onPinScreen;

  const emitViewport = () => {
    const map = mapRef.current;
    if (!map) return;
    const b = map.getBounds();
    onViewportRef.current({ south: b.getSouth(), west: b.getWest(), north: b.getNorth(), east: b.getEast() });
    emitPin();
  };

  const emitPin = () => {
    const map = mapRef.current;
    const pin = pinRef.current;
    if (!map || !pin || !onPinScreenRef.current) return;
    const point = map.latLngToContainerPoint(pin.getLatLng());
    onPinScreenRef.current({ x: point.x, y: point.y });
  };

  useEffect(() => {
    if (!ref.current || mapRef.current) return;
    const map = L.map(ref.current, { zoomControl: false, attributionControl: false }).setView([lat, lon], 8);
    L.tileLayer(CHART_LAYERS.sjokartraster.url, {
      minZoom: 3,
      maxZoom: 18,
      attribution: "© Kartverket",
    }).addTo(map);
    const marker = L.marker([lat, lon], {
      icon: L.divIcon({ className: "sea-marker", iconSize: [18, 18], iconAnchor: [9, 9] }),
    }).addTo(map);
    const pin = L.marker([pinLat, pinLon], {
      icon: L.divIcon({ className: "windy-pin", iconSize: [22, 22], iconAnchor: [11, 11] }),
    }).addTo(map);
    map.on("click", (event: L.LeafletMouseEvent) => {
      onPickRef.current(event.latlng.lat, event.latlng.lng);
    });
    map.on("moveend", emitViewport);
    map.on("move", emitPin);
    mapRef.current = map;
    markerRef.current = marker;
    pinRef.current = pin;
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
    map.panTo([lat, lon]);
  }, [lat, lon]);

  useEffect(() => {
    pinRef.current?.setLatLng([pinLat, pinLon]);
    emitPin();
  }, [pinLat, pinLon]);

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
        { color: "#ffe08a", weight: 3 },
      ).addTo(map);
    }
  }, [route]);

  const unproject = (x: number, y: number) => {
    const map = mapRef.current;
    if (!map) return null;
    const point = map.containerPointToLatLng([x, y]);
    return { lat: point.lat, lon: point.lng };
  };

  return (
    <div className={`sea-map-stage ${chartStrong ? "chart-strong" : "chart-vivid"}`}>
      <div ref={ref} className="sea-map" data-testid="sea-map" />
      <div className="map-zoom">
        <button type="button" aria-label="Zoom inn" onClick={() => mapRef.current?.zoomIn()}>+</button>
        <button type="button" aria-label="Zoom ut" onClick={() => mapRef.current?.zoomOut()}>−</button>
      </div>
      <MapWindOverlay
        enabled
        mode={overlay}
        grid={grid}
        timeIndex={timeIndex}
        unproject={unproject}
      />
    </div>
  );
}
