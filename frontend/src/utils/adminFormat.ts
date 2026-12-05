import { formatTime12Hour } from "./time";

// Date-only fields are calendar dates, not UTC instants. Never shift them
// to the previous/next day when the browser is in another timezone.
const calendarFormat = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit", month: "short", year: "numeric", timeZone: "UTC",
});
const localDateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit", month: "short", year: "numeric",
});
const localTimeFormat = new Intl.DateTimeFormat("en-US", {
  hour: "numeric", minute: "2-digit", hour12: true,
});
const ledgerFormat = new Intl.NumberFormat("en-IN", {
  style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2,
});

export function formatAdminDate(value?: string | null): string {
  if (!value || typeof value !== "string") return "—";
  const input = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(input)) {
    const parsed = new Date(input + "T00:00:00Z");
    return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== input
      ? "—" : calendarFormat.format(parsed).replace(/\bSept\b/g, "Sep");
  }
  const parsed = new Date(input);
  return Number.isNaN(parsed.getTime()) ? "—" : localDateFormat.format(parsed).replace(/\bSept\b/g, "Sep");
}

export function formatAdminDateTime(value?: string | null): string {
  const date = formatAdminDate(value);
  if (date === "—" || !value || /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) return date;
  return date + ", " + localTimeFormat.format(new Date(value));
}

export function formatAdminTime(value?: string | null): string {
  if (!value) return "—";
  const display = formatTime12Hour(value);
  return /^\d{1,2}:\d{2} (AM|PM)$/.test(display) ? display : "—";
}

export function formatAdminMoney(value?: string | number | null): string {
  if (value == null || (typeof value === "string" && !value.trim())) return "—";
  const amount = Number(value);
  return Number.isFinite(amount) ? ledgerFormat.format(amount) : "—";
}

export function formatAdminName(value?: string | null): string {
  // Preserve intentional internal capitals such as McDonald and initials.
  return (value || "").trim().replace(/(^|\s)(\p{L})/gu, (_, space, letter) => space + letter.toUpperCase());
}

export function adminFeePercent(amount?: string | number | null, total?: string | number | null): number | null {
  if (amount == null || total == null || String(amount).trim() === "" || String(total).trim() === "") return null;
  const numerator = Number(amount);
  const denominator = Number(total);
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || numerator < 0 || denominator <= 0) return null;
  return Math.min(100, numerator / denominator * 100);
}

export function formatAdminPercent(value: number | null): string {
  return value == null || !Number.isFinite(value) ? "N/A" : `${value.toFixed(1)}%`;
}
