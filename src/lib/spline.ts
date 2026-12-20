export type Point = { x: number; y: number };

export function catmullRomPath(points: Point[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  if (points.length === 2) {
    return `M ${points[0].x} ${points[0].y} L ${points[1].x} ${points[1].y}`;
  }

  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
  }
  return d;
}

export function splineSegments(
  values: Array<number | null>,
  x: (i: number) => number,
  y: (v: number) => number,
): string[] {
  const segments: Point[][] = [];
  let current: Point[] = [];
  values.forEach((value, i) => {
    if (value == null) {
      if (current.length) segments.push(current);
      current = [];
      return;
    }
    current.push({ x: x(i), y: y(value) });
  });
  if (current.length) segments.push(current);
  return segments.map((segment) => catmullRomPath(segment));
}

export function splineArea(
  values: Array<number | null>,
  x: (i: number) => number,
  y: (v: number) => number,
  baseline: number,
): string {
  const nums = values
    .map((value, i) => (value == null ? null : { value, i }))
    .filter((item): item is { value: number; i: number } => item != null);
  if (nums.length < 2) return "";
  const points = nums.map((item) => ({ x: x(item.i), y: y(item.value) }));
  const line = catmullRomPath(points);
  return `${line} L ${points[points.length - 1].x} ${baseline} L ${points[0].x} ${baseline} Z`;
}
