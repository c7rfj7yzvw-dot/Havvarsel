"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { CHART_LAYERS } from "@/lib/constants";
import { MapWindOverlay } from "./MapWindOverlay";

type LayerId = keyof typeof CHART_LAYERS;

type Props = {
  lat: number;
  lon: number;
  layer: LayerId;
  onPick: (lat: number, lon: number) => void;
  windFlow: boolean;
  windDir: number | null;
  windSpeed: number | null;
  waveDir: number | null;
  currentDir: number | null;
};

export function SeaMap({
  lat,
  lon,
  layer,
  onPick,
  windFlow,
  windDir,
  windSpeed,
  waveDir,
  currentDir,
}: Props) {
  const ref = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const tileRef = useRef<L.TileLayer | null>(null);
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;

  useEffect(() => {
    if (!ref.current || mapRef.current) return;
    const map = L.map(ref.current, { zoomControl: true, attributionControl: true }).setView([lat, lon], 8);
    const tiles = L.tileLayer(CHART_LAYERS[layer].url, {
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
    mapRef.current = map;
    markerRef.current = marker;
    tileRef.current = tiles;
    const resize = () => map.invalidateSize();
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
    const map = mapRef.current;
    if (!map) return;
    if (tileRef.current) map.removeLayer(tileRef.current);
    tileRef.current = L.tileLayer(CHART_LAYERS[layer].url, {
      minZoom: 3,
      maxZoom: 18,
      attribution: "© Kartverket",
    }).addTo(map);
  }, [layer]);

  return (
    <div className="sea-map-stage">
      <div ref={ref} className="sea-map" data-testid="sea-map" />
      <MapWindOverlay
        enabled={windFlow}
        windDir={windDir}
        windSpeed={windSpeed}
        waveDir={waveDir}
        currentDir={currentDir}
      />
    </div>
  );
}
