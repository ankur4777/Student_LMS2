"use client";
import { feedbackFetch } from "@/utils/formFeedback";
import { useRef as useFeedbackFormRef } from "react";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import PasswordField from "@/components/auth/PasswordField";
import PortalLoginLayout from "@/components/auth/PortalLoginLayout";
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
    <PortalLoginLayout role="parent">
      {error && <div className="alert alert-danger" role="alert">{error}</div>}
          <form ref={feedbackFormRef} onSubmit={handleSubmit}>

            <div className="mb-3">
              <label
                htmlFor="username"
                className="form-label fw-medium"
              >Username or Email</label>

              <input name="username"
                id="username"
                type="text"
                autoComplete="username"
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
              name="password"
              label="Password"
              value={password}
              onChange={setPassword}
              placeholder="Enter your password"
              autoComplete="current-password"
              className="mb-3"
            />

            <div className="mysls-login-recovery">
              <Link href="/parent/forgot-password" className="mysls-login-link">
                Forgot password?
              </Link>
            </div>

            <button
              type="submit"
              className="btn btn-primary mysls-login-submit w-100"
              disabled={loading}
            >
              {loading ? "Signing in..." : "Sign in"}
            </button>

          </form>
    </PortalLoginLayout>
  );
}
