"use client";
import { countdown } from "@/utils/countdown";

export default function DeadlineCountdown({deadline, now, label = "Time remaining", expiredLabel = "Expired", warningSeconds = 300, prominent = false}: {
  deadline?: string | null; now: number; label?: string; expiredLabel?: string; warningSeconds?: number; prominent?: boolean;
}) {
  const end = deadline ? Date.parse(deadline) : NaN;
  if (!Number.isFinite(end) || !Number.isFinite(now)) return null;
  const expired = now >= end;
  const warning = end - now <= warningSeconds * 1000;
  return <div role="timer" aria-live="off" aria-label={label}
    className={prominent ? `alert ${expired ? "alert-danger" : warning ? "alert-warning" : "alert-primary"} d-flex align-items-center justify-content-between gap-2 mb-3` : `small fw-semibold ${expired ? "text-danger" : warning ? "text-danger" : "text-primary"}`}>
    {expired ? <strong>{expiredLabel}</strong> : <><span>{label}: </span><strong style={{fontVariantNumeric:"tabular-nums",whiteSpace:"nowrap"}}>{countdown(deadline!,now)}</strong></>}
  </div>;
}

