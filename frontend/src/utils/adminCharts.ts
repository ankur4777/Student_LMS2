export function adminDonutSegments<T extends {value:number; color:string}>(series: T[]) {
  const slices = series.filter(slice => Number.isFinite(slice.value) && slice.value > 0);
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  let angle = 0;
  return slices.map(slice => {
    const start = angle;
    const percentage = slice.value / total * 100;
    angle += slice.value / total * 360;
    const gap = slices.length === 1 ? 0 : Math.min(1.5, (angle - start) * 0.15);
    return {...slice, start, end:angle-gap, percentage};
  });
}

export function adminDonutBackground(series: { value: number; color: string }[]): string {
  const slices = adminDonutSegments(series);
  if (!slices.length) return "#e5e7eb";
  if (slices.length === 1) return slices[0].color;
  const stops = slices.flatMap((slice,index) => [
    `${slice.color} ${slice.start}deg ${slice.end}deg`,
    `#fff ${slice.end}deg ${slices[index+1]?.start ?? 360}deg`,
  ]);
  return `conic-gradient(${stops.join(", ")})`;
}
