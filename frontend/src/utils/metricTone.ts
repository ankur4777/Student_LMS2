export type MetricTone = "success" | "warning" | "danger" | "neutral" | "info";

/** Visual attendance bands follow the existing Reports low-attendance benchmark (75%). */
export function attendanceTone(value: number | null | undefined): MetricTone {
  if (value == null || !Number.isFinite(value) || value < 0 || value > 100) return "neutral";
  return value >= 75 ? "success" : value >= 50 ? "warning" : "danger";
}

export function collectedTone(value: number | string | null | undefined): MetricTone {
  if (value == null || value === "" || !Number.isFinite(Number(value))) return "neutral";
  return Number(value) > 0 ? "success" : "neutral";
}
