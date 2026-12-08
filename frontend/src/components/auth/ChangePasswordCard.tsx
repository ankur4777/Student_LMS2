"use client";
import { feedbackFetch } from "@/utils/formFeedback";
import { useRef as useFeedbackFormRef } from "react";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import PasswordField from "@/components/auth/PasswordField";
import { getApiBaseUrl } from "@/lib/apiBaseUrl";

const API_BASE = getApiBaseUrl();

interface ChangePasswordCardProps {
  accessTokenKey: string;
  refreshTokenKey: string;
  userStorageKey: string;
  loginPath: string;
}

export default function ChangePasswordCard({
  accessTokenKey,
  refreshTokenKey,
  userStorageKey,
  loginPath,
}: ChangePasswordCardProps) {
  const feedbackFormRef = useFeedbackFormRef<HTMLFormElement>(null);
  const router = useRouter();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const checks = [
    { label: "8–128 Characters", passed: newPassword.length >= 8 && newPassword.length <= 128 },
    { label: "At Least One Letter", passed: /\p{L}/u.test(newPassword) },
    { label: "At Least One Digit", passed: /\p{Nd}/u.test(newPassword) },
    { label: "No Spaces", passed: newPassword.length > 0 && !/\s/.test(newPassword) },
  ];
  const valid = checks.every(check => check.passed);
  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");

    if (!valid) { setError("Meet the password requirements below."); return; }
    if (newPassword !== confirmPassword) {
      setError("New password and confirmation do not match.");
      return;
    }

    const token = localStorage.getItem(accessTokenKey);
    if (!token) {
      router.replace(loginPath);
      return;
    }

    try {
      setSaving(true);

      const response = await feedbackFetch(
        `${API_BASE}/api/accounts/change-password/`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            current_password: currentPassword,
            new_password: newPassword,
            confirm_password: confirmPassword,
          }),
        }, feedbackFormRef.current
      );

      const result = await response.json();

      if (response.status === 401) {
        localStorage.removeItem(accessTokenKey);
        localStorage.removeItem(refreshTokenKey);
        localStorage.removeItem(userStorageKey);
        router.replace(loginPath);
        return;
      }

      if (!response.ok) {
        const validationErrors = Array.isArray(result?.errors)
          ? result.errors.join(" ")
          : "";
        setError(
          validationErrors ||
            result?.detail ||
            "Unable to change password."
        );
        return;
      }

      localStorage.removeItem(accessTokenKey);
      localStorage.removeItem(refreshTokenKey);
      localStorage.removeItem(userStorageKey);
      router.replace(`${loginPath}?passwordChanged=1`);
    } catch {
      setError("Unable to connect to the server.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="card border-0 shadow-sm mt-4 portal-password-card">
      <div className="card-body p-4">
        <h5 className="fw-bold mb-1">Change Password</h5>
        <p className="text-muted mb-4">
          Update your password. You will be asked to sign in again.
        </p>

        {error && (
          <div className="alert alert-danger">
            {error}
          </div>
        )}

        <form ref={feedbackFormRef} onSubmit={handleSubmit}>
          <div className="row g-3">
            <PasswordField
              label="Current Password"
              value={currentPassword}
              onChange={setCurrentPassword}
              autoComplete="current-password"
              className="col-12"
            />

            <PasswordField
              label="New Password"
              value={newPassword}
              onChange={setNewPassword}
              autoComplete="new-password"
              className="col-md-6"
            />

            <PasswordField
              label="Confirm New Password"
              value={confirmPassword}
              onChange={setConfirmPassword}
              autoComplete="new-password"
              className="col-md-6"
            />

            <div className="col-12"><div className="small fw-semibold mb-2">Password requirements</div><ul className="small mb-2" aria-live="polite">{checks.map(check => <li key={check.label} className={check.passed ? "text-success" : "text-muted"}>{check.passed ? "✓ " : ""}{check.label}</li>)}</ul><p className="small text-muted mb-0">Avoid common passwords and passwords similar to your account details.</p>{confirmPassword && newPassword !== confirmPassword && <div className="small text-danger">Passwords do not match.</div>}</div>
            <div className="col-12">
              <button
                type="submit"
                className="btn btn-primary"
                disabled={saving || !currentPassword || !valid || newPassword !== confirmPassword}
              >
                {saving ? "Changing..." : "Change Password"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
