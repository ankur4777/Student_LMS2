"use client";
import { feedbackFetch } from "@/utils/formFeedback";
import { useRef as useFeedbackFormRef } from "react";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import PasswordField from "@/components/auth/PasswordField";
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
    <div className="min-vh-100 d-flex align-items-center justify-content-center bg-light">

      <div
        className="card shadow-sm border-0"
        style={{
          width: "100%",
          maxWidth: "420px",
        }}
      >
        <div className="card-body p-4 p-md-5">

          <h2 className="fw-bold mb-2">
            Teacher Login
          </h2>

          <p className="text-muted mb-4">
            Sign in to access your teacher dashboard.
          </p>

          {error && (
            <div className="alert alert-danger">
              {error}
            </div>
          )}

          <form ref={feedbackFormRef} onSubmit={handleSubmit}>

            <div className="mb-3">
              <label className="form-label">Username or Email</label>

              <input name="username"
                type="text"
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
              label="Password"
              value={password}
              onChange={setPassword}
              autoComplete="current-password"
              className="mb-4"
            />

            <div className="text-end mb-3">
              <Link href="/teacher/forgot-password" className="text-decoration-none">
                Forgot password?
              </Link>
            </div>

            <button
              type="submit"
              className="btn btn-primary w-100"
              disabled={loading}
            >
              {loading
                ? "Signing in..."
                : "Log In"}
            </button>

          </form>

        </div>
      </div>

    </div>
  );
}