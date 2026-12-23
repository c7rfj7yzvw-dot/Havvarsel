export type WindyLayer = "wind" | "wave" | "current" | "temp";

type Stop = { at: number; rgb: [number, number, number] };

const WIND: Stop[] = [
  { at: 0, rgb: [26, 59, 140] },
  { at: 3, rgb: [28, 126, 214] },
  { at: 5, rgb: [21, 170, 191] },
  { at: 7, rgb: [32, 201, 151] },
  { at: 10, rgb: [252, 196, 25] },
  { at: 13, rgb: [253, 126, 20] },
  { at: 17, rgb: [250, 82, 82] },
  { at: 22, rgb: [190, 75, 219] },
];

const WAVE: Stop[] = [
  { at: 0, rgb: [16, 42, 92] },
  { at: 0.5, rgb: [28, 100, 214] },
  { at: 1.2, rgb: [0, 180, 216] },
  { at: 2, rgb: [46, 196, 182] },
  { at: 3, rgb: [244, 162, 97] },
  { at: 4, rgb: [230, 57, 70] },
  { at: 5.5, rgb: [155, 93, 229] },
];

const CURRENT: Stop[] = [
  { at: 0, rgb: [36, 28, 110] },
  { at: 0.4, rgb: [0, 196, 220] },
  { at: 0.9, rgb: [32, 220, 140] },
  { at: 1.6, rgb: [252, 196, 25] },
];

const TEMP: Stop[] = [
  { at: -15, rgb: [112, 72, 196] },
  { at: -5, rgb: [92, 168, 230] },
  { at: 0, rgb: [21, 170, 191] },
  { at: 5, rgb: [32, 201, 151] },
  { at: 10, rgb: [132, 204, 22] },
  { at: 15, rgb: [252, 196, 25] },
  { at: 20, rgb: [250, 112, 82] },
];

function stopsFor(layer: WindyLayer): Stop[] {
  switch (layer) {
    case "wind":
      return WIND;
    case "wave":
      return WAVE;
    case "current":
      return CURRENT;
    case "temp":
      return TEMP;
    default: {
      const exhaustive: never = layer;
      return exhaustive;
    }
  }
}

export function windyRgb(layer: WindyLayer, value: number): [number, number, number] {
  const stops = stopsFor(layer);
  if (value <= stops[0].at) return stops[0].rgb;
  const last = stops[stops.length - 1];
  if (value >= last.at) return last.rgb;
  let i = 0;
  while (i < stops.length - 2 && value > stops[i + 1].at) i += 1;
  const a = stops[i];
  const b = stops[i + 1];
  const t = (value - a.at) / Math.max(0.0001, b.at - a.at);
  return [
    Math.round(a.rgb[0] + (b.rgb[0] - a.rgb[0]) * t),
    Math.round(a.rgb[1] + (b.rgb[1] - a.rgb[1]) * t),
    Math.round(a.rgb[2] + (b.rgb[2] - a.rgb[2]) * t),
  ];
}

export function windyCss(layer: WindyLayer, value: number, alpha = 1): string {
  const [r, g, b] = windyRgb(layer, value);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function windyScaleLabels(layer: WindyLayer): string {
  switch (layer) {
    case "wind":
      return "0 · 3 · 5 · 8 · 12 · 16 · 22+ m/s";
    case "wave":
      return "0 · 0,5 · 1,2 · 2 · 3 · 4+ m";
    case "current":
      return "0 · 0,4 · 0,9 · 1,6+ kn";
    case "temp":
      return "−15 · −5 · 0 · 5 · 10 · 15 · 20+ °C";
    default: {
      const exhaustive: never = layer;
      return exhaustive;
    }
  }
}

export function windyScaleGradient(layer: WindyLayer): string {
  switch (layer) {
    case "wind":
      return "linear-gradient(90deg, #1a3b8c, #1c7ed6, #15aabf, #20c997, #fcc419, #fd7e14, #fa5252, #be4bdb)";
    case "wave":
      return "linear-gradient(90deg, #102a5c, #1c64d6, #00b4d8, #2ec4b6, #f4a261, #e63946, #9b5de5)";
    case "current":
      return "linear-gradient(90deg, #241c6e, #00c4dc, #20dc8c, #fcc419)";
    case "temp":
      return "linear-gradient(90deg, #7048c4, #5ca8e6, #15aabf, #20c997, #84cc16, #fcc419, #fa7052)";
    default: {
      const exhaustive: never = layer;
      return exhaustive;
    }
  }
}
