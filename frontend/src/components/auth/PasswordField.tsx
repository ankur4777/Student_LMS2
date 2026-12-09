"use client";

import { useState } from "react";

interface PasswordFieldProps {
  id?: string;
  name?: string;
  error?: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoComplete?: string;
  required?: boolean;
  className?: string;
  iconToggle?: boolean;
}

export default function PasswordField({
  id,
  name,
  error,
  label,
  value,
  onChange,
  placeholder,
  autoComplete,
  required = true,
  className = "",
  iconToggle = false,
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div className={className}>
      <label htmlFor={id} className="form-label">
        {label}{iconToggle && required && <span className="student-required"> *</span>}
      </label>

      <div className={`input-group${iconToggle ? " student-create-password" : ""}`}>
        {iconToggle && <span className="student-create-lock" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg></span>}
        <input
          id={id}
          name={name}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          type={visible ? "text" : "password"}
          className="form-control"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          required={required}
        />

        <button
          type="button"
          className="btn btn-outline-secondary"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
        >
          {iconToggle ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/>{visible && <path d="m3 3 18 18"/>}</svg> : visible ? "Hide" : "Show"}
        </button>
      </div>
      {error && <small id={`${id}-error`} className="invalid-feedback d-block" role="alert">{error}</small>}
    </div>
  );
}
