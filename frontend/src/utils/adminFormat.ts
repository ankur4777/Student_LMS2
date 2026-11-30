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
      ? "—" : calendarFormat.format(parsed);
  }
  const parsed = new Date(input);
  return Number.isNaN(parsed.getTime()) ? "—" : localDateFormat.format(parsed);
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
