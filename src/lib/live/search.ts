import type { SearchHit } from "../types";
import { getJson } from "./http";

const PREFERRED_TYPES = [
  "by",
  "tettsted",
  "fiskevær",
  "havn",
  "kai",
  "øy",
  "øygruppe",
  "fjord",
  "hav",
  "vik",
  "sund",
  "våg",
  "nes i sjø",
  "banke",
  "kommune",
];

const NOISY_TYPES = ["eiendom", "adressenavn", "gard", "bruk", "kirke", "enebolig", "tårn"];

type StedsnavnResponse = {
  navn?: Array<{
    skrivemåte?: string;
    navneobjekttype?: string;
    representasjonspunkt?: { nord?: number; øst?: number };
    kommuner?: Array<{ kommunenavn?: string }>;
    fylker?: Array<{ fylkesnavn?: string }>;
  }>;
};

function rankHit(name: string, typeName: string, query: string): number {
  const n = name.toLowerCase();
  const q = query.toLowerCase();
  const t = typeName.toLowerCase();
  const nameScore = n === q ? 0 : n.startsWith(q) ? 10 : n.includes(q) ? 20 : 40;
  const typeScore = PREFERRED_TYPES.findIndex((item) => t.includes(item));
  const noise = NOISY_TYPES.some((item) => t.includes(item)) ? 30 : 0;
  return nameScore + (typeScore === -1 ? 15 : typeScore) + noise;
}

export async function searchPlaces(query: string): Promise<SearchHit[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  const hits: SearchHit[] = [];
  try {
    const exactUrl = `https://ws.geonorge.no/stedsnavn/v1/navn?sok=${encodeURIComponent(q)}&utkoordsys=4258&treffPerSide=20`;
    const fuzzyUrl = `https://ws.geonorge.no/stedsnavn/v1/navn?sok=${encodeURIComponent(q)}&fuzzy=true&utkoordsys=4258&treffPerSide=20`;
    const exact = await getJson<StedsnavnResponse>(exactUrl);
    const fuzzy = (exact.navn?.length ?? 0) >= 5 ? exact : await getJson<StedsnavnResponse>(fuzzyUrl);
    const merged = [...(exact.navn ?? []), ...(fuzzy.navn ?? [])];
    const ranked = merged.sort(
      (a, b) => rankHit(a.skrivemåte ?? "", a.navneobjekttype ?? "", q) - rankHit(b.skrivemåte ?? "", b.navneobjekttype ?? "", q),
    );
    for (const item of ranked) {
      const lat = item.representasjonspunkt?.nord;
      const lon = item.representasjonspunkt?.øst;
      if (!item.skrivemåte || lat == null || lon == null) continue;
      const kommune = item.kommuner?.[0]?.kommunenavn;
      const fylke = item.fylker?.[0]?.fylkesnavn;
      hits.push({
        name: item.skrivemåte,
        subtitle: [item.navneobjekttype, kommune, fylke].filter(Boolean).join(" · "),
        lat,
        lon,
        source: "kartverket",
      });
    }
  } catch {
    // Nominatim fallback below.
  }

  if (hits.length < 5) {
    try {
      const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=json&countrycodes=no&limit=8&addressdetails=0`;
      const data = await getJson<Array<{ display_name?: string; name?: string; lat?: string; lon?: string; type?: string }>>(url);
      for (const item of data) {
        const lat = Number(item.lat);
        const lon = Number(item.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
        hits.push({
          name: item.name || item.display_name?.split(",")[0] || q,
          subtitle: item.display_name ?? "OpenStreetMap",
          lat,
          lon,
          source: "nominatim",
        });
      }
    } catch {
      // Return whatever Kartverket found.
    }
  }

  const seen = new Set<string>();
  const unique = hits.filter((hit) => {
    const key = `${hit.name}|${hit.subtitle}|${hit.lat.toFixed(3)}|${hit.lon.toFixed(3)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const cleaned = unique.filter((hit) => !NOISY_TYPES.some((item) => hit.subtitle.toLowerCase().includes(item)));
  return (cleaned.length >= 3 ? cleaned : unique).slice(0, 12);
}

export async function reversePlace(lat: number, lon: number): Promise<SearchHit | null> {
  try {
    const url = `https://ws.geonorge.no/stedsnavn/v1/punkt?nord=${lat}&ost=${lon}&radius=8000&utkoordsys=4258&treffPerSide=5`;
    const data = await getJson<StedsnavnResponse>(url);
    const first = data.navn?.[0];
    if (first?.skrivemåte) {
      return {
        name: first.skrivemåte,
        subtitle: first.navneobjekttype ?? "Kartverket",
        lat,
        lon,
        source: "kartverket",
      };
    }
  } catch {
    // Keep the coordinate label in the UI.
  }
  return null;
}
