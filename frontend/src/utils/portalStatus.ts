export function classStatus(status: string): { label: string; className: string } {
  const tone: Record<string, string> = { scheduled: "upcoming", upcoming: "upcoming", completed: "completed", cancelled: "cancelled", live: "live", expired: "expired" };
  return { label: status === "scheduled" ? "Upcoming" : status.charAt(0).toUpperCase() + status.slice(1), className: `badge portal-class-status is-${tone[status] || "expired"}` };
}
