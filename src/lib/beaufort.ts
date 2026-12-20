export type BeaufortInfo = {
  force: number;
  name: string;
  range: string;
};

const TABLE: Array<{ max: number; force: number; name: string; range: string }> = [
  { max: 0.2, force: 0, name: "Stille", range: "0–0,2 m/s" },
  { max: 1.5, force: 1, name: "Flau vind", range: "0,3–1,5 m/s" },
  { max: 3.3, force: 2, name: "Svak vind", range: "1,6–3,3 m/s" },
  { max: 5.4, force: 3, name: "Lett bris", range: "3,4–5,4 m/s" },
  { max: 7.9, force: 4, name: "Laber bris", range: "5,5–7,9 m/s" },
  { max: 10.7, force: 5, name: "Frisk bris", range: "8,0–10,7 m/s" },
  { max: 13.8, force: 6, name: "Liten kuling", range: "10,8–13,8 m/s" },
  { max: 17.1, force: 7, name: "Stiv kuling", range: "13,9–17,1 m/s" },
  { max: 20.7, force: 8, name: "Sterk kuling", range: "17,2–20,7 m/s" },
  { max: 24.4, force: 9, name: "Liten storm", range: "20,8–24,4 m/s" },
  { max: 28.4, force: 10, name: "Full storm", range: "24,5–28,4 m/s" },
  { max: 32.6, force: 11, name: "Sterk storm", range: "28,5–32,6 m/s" },
  { max: Infinity, force: 12, name: "Orkan", range: "≥ 32,7 m/s" },
];

export function beaufortFromMs(speed: number | null | undefined): BeaufortInfo | null {
  if (speed == null || Number.isNaN(speed)) return null;
  const row = TABLE.find((item) => speed <= item.max) ?? TABLE[TABLE.length - 1];
  return { force: row.force, name: row.name, range: row.range };
}

const DIRS = ["N", "NNØ", "NØ", "ØNØ", "Ø", "ØSØ", "SØ", "SSØ", "S", "SSV", "SV", "VSV", "V", "VNV", "NV", "NNV"];

export function compassLabel(deg: number | null | undefined): string {
  if (deg == null || Number.isNaN(deg)) return "–";
  const idx = Math.round((((deg % 360) + 360) % 360) / 22.5) % 16;
  return DIRS[idx];
}

export function msToKnots(ms: number | null | undefined): number | null {
  if (ms == null || Number.isNaN(ms)) return null;
  return ms * 1.943844;
}
