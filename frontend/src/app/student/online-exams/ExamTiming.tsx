"use client";

export function ExamDateTile({ value, label }: { value: string; label: string }) {
  const date = new Date(value);
  const valid = Number.isFinite(date.getTime());
  return (
    <div className="student-exam-date">
      <span className="student-exam-date-label">{label}</span>
      <div className="student-exam-calendar">
        <span>{valid ? date.toLocaleDateString(undefined, { month: "short", year: "numeric" }) : "Unavailable"}</span>
        <strong>{valid ? date.getDate() : "—"}</strong>
      </div>
      <span className="student-exam-date-time">{valid ? date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", hour12: true }) : "—"}</span>
    </div>
  );
}

export function ExamExpiry({ deadline, now, label, expiredLabel }: { deadline: string; now: number; label: string; expiredLabel: string }) {
  const end = Date.parse(deadline);
  if (!Number.isFinite(end) || !Number.isFinite(now)) return <span className="small text-muted">Deadline Unavailable</span>;
  const seconds = Math.max(0, Math.ceil((end - now) / 1000));
  const parts = [
    ["Days", Math.floor(seconds / 86400)],
    ["Hours", Math.floor(seconds % 86400 / 3600)],
    ["Minutes", Math.floor(seconds % 3600 / 60)],
    ["Seconds", seconds % 60],
  ] as const;
  return (
    <div className="student-exam-expiry" role="timer" aria-live="off" aria-label={seconds === 0 ? expiredLabel : label + ": " + parts.map(([name, amount]) => amount + " " + name).join(", ")}>
      <div className="student-exam-expiry-title">{label}</div>
      <div className="student-exam-clock" aria-hidden="true">
        {parts.map(([name, amount]) => (
          <div key={name} className="student-exam-clock-part">
            <span>{name}</span>
            <div className="student-exam-clock-digits">
              {String(amount).padStart(2, "0").split("").map((digit, index) => <b key={index}>{digit}</b>)}
            </div>
          </div>
        ))}
      </div>
      {seconds === 0 ? <div className="small text-danger fw-semibold mt-1">{expiredLabel}</div> : seconds <= 300 ? <div className="small text-danger fw-semibold mt-1">Deadline Approaching</div> : null}
    </div>
  );
}
