"use client";
import { feedbackFetch } from "@/utils/formFeedback";
import { useRef as useFeedbackFormRef } from "react";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import PasswordField from "@/components/auth/PasswordField";
import PortalLoginLayout from "@/components/auth/PortalLoginLayout";
import { getApiBaseUrl } from "@/lib/apiBaseUrl";

export default function TeacherLoginPage() {
  const feedbackFormRef = useFeedbackFormRef<HTMLFormElement>(null);
  const router = useRouter();

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (
    event: FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();

    setError("");
    setLoading(true);

    try {
      const response = await feedbackFetch(
        `${getApiBaseUrl()}/api/accounts/teacher/login/`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            username,
            password,
          }),
        }, feedbackFormRef.current
      );

      const result = await response.json();

      if (!response.ok) {
        setError(
          result.detail ||
            "Unable to login."
        );
        return;
      }

      localStorage.setItem(
        "teacher_access_token",
        result.access
      );

      localStorage.setItem(
        "teacher_refresh_token",
        result.refresh
      );

      localStorage.setItem(
        "teacher_user",
        JSON.stringify(result.user)
      );

      router.replace(
        "/teacher/dashboard"
      );

    } catch {
      setError(
        "Unable to connect to the server."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <PortalLoginLayout role="teacher">
      {error && <div className="alert alert-danger" role="alert">{error}</div>}
          <form ref={feedbackFormRef} onSubmit={handleSubmit}>

            <div className="mb-3">
              <label htmlFor="username" className="form-label">Username or Email</label>

              <input name="username"
                id="username"
                type="text"
                autoComplete="username"
                className="form-control"
                placeholder="Enter your username or email"
                value={username}
                onChange={(event) =>
                  setUsername(
                    event.target.value
                  )
                }
                required
              />
            </div>

            <PasswordField
              id="password"
              name="password"
              label="Password"
              value={password}
              onChange={setPassword}
              autoComplete="current-password"
              className="mb-3"
            />

            <div className="mysls-login-recovery">
              <Link href="/teacher/forgot-password" className="mysls-login-link">
                Forgot password?
              </Link>
            </div>

            <button
              type="submit"
              className="btn btn-primary mysls-login-submit w-100"
              disabled={loading}
            >
              {loading
                ? "Signing in..."
                : "Sign in"}
            </button>

          </form>
    </PortalLoginLayout>
  );
}
