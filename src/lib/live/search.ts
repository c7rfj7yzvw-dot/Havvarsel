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

type NominatimReverse = {
  name?: string;
  display_name?: string;
  address?: {
    village?: string;
    town?: string;
    city?: string;
    municipality?: string;
    county?: string;
    island?: string;
    hamlet?: string;
  };
};

function nominatimName(data: NominatimReverse): string | null {
  const address = data.address ?? {};
  return (
    data.name ||
    address.hamlet ||
    address.village ||
    address.town ||
    address.city ||
    address.island ||
    address.municipality ||
    data.display_name?.split(",")[0] ||
    null
  );
}

export async function reversePlace(lat: number, lon: number): Promise<SearchHit | null> {
  try {
    const url = `https://ws.geonorge.no/stedsnavn/v1/punkt?nord=${lat}&ost=${lon}&radius=12000&utkoordsys=4258&treffPerSide=8`;
    const data = await getJson<StedsnavnResponse>(url);
    const ranked = [...(data.navn ?? [])].sort(
      (a, b) =>
        rankHit(a.skrivemåte ?? "", a.navneobjekttype ?? "", a.skrivemåte ?? "") -
        rankHit(b.skrivemåte ?? "", b.navneobjekttype ?? "", b.skrivemåte ?? ""),
    );
    const first = ranked.find((item) => item.skrivemåte);
    if (first?.skrivemåte) {
      const kommune = first.kommuner?.[0]?.kommunenavn;
      const fylke = first.fylker?.[0]?.fylkesnavn;
      return {
        name: first.skrivemåte,
        subtitle: [first.navneobjekttype, kommune, fylke].filter(Boolean).join(" · ") || "Kartverket",
        lat,
        lon,
        source: "kartverket",
      };
    }
  } catch {
    // Fall through to Nominatim.
  }

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=json&zoom=12&accept-language=nb`;
    const data = await getJson<NominatimReverse>(url);
    const name = nominatimName(data);
    if (name) {
      const municipality = data.address?.municipality;
      const county = data.address?.county;
      return {
        name,
        subtitle: [municipality, county].filter(Boolean).join(" · ") || "OpenStreetMap",
        lat,
        lon,
        source: "nominatim",
      };
    }
  } catch {
    // Keep the coordinate label in the UI.
  }
  return null;
}
