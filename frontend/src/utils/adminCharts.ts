export function adminDonutBackground(series: { value: number; color: string }[]): string {
  const slices = series.filter(slice => Number.isFinite(slice.value) && slice.value > 0);
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  if (!total) return "#e5e7eb";
  if (slices.length === 1) return slices[0].color;
  let angle = 0;
  const stops = slices.flatMap(slice => {
    const start = angle;
    angle += slice.value / total * 360;
    const gap = Math.min(1.5, (angle - start) * 0.15);
    return [`${slice.color} ${start}deg ${angle - gap}deg`, `#fff ${angle - gap}deg ${angle}deg`];
  });
  return `conic-gradient(${stops.join(", ")})`;
}
