"use client";
import { feedbackFetch } from "@/utils/formFeedback";
import { useRef as useFeedbackFormRef } from "react";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import PasswordField from "@/components/auth/PasswordField";
import { getApiBaseUrl } from "@/lib/apiBaseUrl";

export default function ParentLoginPage() {
  const feedbackFormRef = useFeedbackFormRef<HTMLFormElement>(null);
  const router = useRouter();

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setError("");
    setLoading(true);

    try {
      const response = await feedbackFetch(
        `${getApiBaseUrl()}/api/accounts/parent/login/`,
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

      const data = await response.json();

      if (!response.ok) {
        setError(data.detail || "Login failed.");
        return;
      }

      localStorage.setItem(
        "parent_access_token",
        data.access
      );

      localStorage.setItem(
        "parent_refresh_token",
        data.refresh
      );

      localStorage.setItem(
        "parent_user",
        JSON.stringify(data.user)
      );

      router.push("/parent/dashboard");
    } catch {
      setError(
        "Unable to connect to the server. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-vh-100 d-flex align-items-center justify-content-center bg-light">
      <div
        className="card border-0 shadow-sm"
        style={{
          width: "100%",
          maxWidth: "430px",
          borderRadius: "16px",
        }}
      >
        <div className="card-body p-4 p-md-5">

          <div className="text-center mb-4">
            <div
              className="bg-primary text-white fw-bold mx-auto mb-3 d-flex align-items-center justify-content-center"
              style={{
                width: "55px",
                height: "55px",
                borderRadius: "14px",
              }}
            >
              LMS
            </div>

            <h2 className="fw-bold mb-1">
              Parent Login
            </h2>

            <p className="text-muted mb-0">
              Sign in to monitor your child's academic progress
            </p>
          </div>

          {error && (
            <div className="alert alert-danger">
              {error}
            </div>
          )}

          <form ref={feedbackFormRef} onSubmit={handleSubmit}>

            <div className="mb-3">
              <label
                htmlFor="username"
                className="form-label fw-medium"
              >Username or Email</label>

              <input name="username"
                id="username"
                type="text"
                className="form-control"
                value={username}
                onChange={(event) =>
                  setUsername(event.target.value)
                }
                placeholder="Enter your username or email"
                required
              />
            </div>

            <PasswordField
              id="password"
              label="Password"
              value={password}
              onChange={setPassword}
              placeholder="Enter your password"
              autoComplete="current-password"
              className="mb-4"
            />

            <div className="text-end mb-3">
              <Link href="/parent/forgot-password" className="text-decoration-none">
                Forgot password?
              </Link>
            </div>

            <button
              type="submit"
              className="btn btn-primary w-100 py-2"
              disabled={loading}
            >
              {loading ? "Signing in..." : "Log In"}
            </button>

          </form>

        </div>
      </div>
    </main>
  );
}