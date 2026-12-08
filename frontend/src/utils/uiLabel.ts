/** Format machine-readable status/method codes for display without changing stored values. */
export function formatUiLabel(value: string | null | undefined): string {
  return (value || "")
    .replace(/[_-]+/g, " ")
    .replace(/\b[a-z]/g, letter => letter.toUpperCase());
}
