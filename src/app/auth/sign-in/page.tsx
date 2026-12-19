"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AuthShell } from "@/components/auth/AuthShell";
import {
  cleanupLegacyAuthStorage,
  notifyAccountProfileUpdated,
  type AccountProfile,
} from "@/lib/auth-user";

function sanitizeNext(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/boards";
  return raw;
}

function SignInForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = sanitizeNext(searchParams.get("next"));
  const isResumingPublish = nextPath.includes("resumePublish=");
  const nextQuery =
    nextPath !== "/boards" ? `?next=${encodeURIComponent(nextPath)}` : "";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [configured, setConfigured] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    cleanupLegacyAuthStorage();
    let active = true;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((res) => res.json())
      .then((data: { configured?: boolean }) => {
        if (active && data.configured === false) {
          setConfigured(false);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setErrorMessage(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        user?: AccountProfile;
        error?: string;
      };

      if (!res.ok || !data.user) {
        setErrorMessage(data.error || "Invalid email or password.");
        return;
      }

      notifyAccountProfileUpdated(data.user);
      router.push(nextPath);
      router.refresh();
    } catch {
      setErrorMessage("Network error while signing in. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      mode="sign-in"
      title="Welcome back"
      subtitle={
        isResumingPublish
          ? "Sign in to save your guest board and finish publishing your walkthrough."
          : "Sign in to open your cloud boards, Guided Views, and published links."
      }
      nextQuery={nextQuery}
      isResumingPublish={isResumingPublish}
    >
      {!configured && (
        <div
          role="alert"
          className="mb-4 rounded-md border border-cobalt/35 bg-cobalt-tint/60 px-3.5 py-2.5 text-xs leading-relaxed text-ink"
        >
          Server authentication is not configured yet. Set{" "}
          <span className="font-mono">DATABASE_URL</span> and{" "}
          <span className="font-mono">AUTH_JWT_SECRET</span> in{" "}
          <span className="font-mono">.env.local</span> to enable accounts.
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="mb-4 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs leading-relaxed text-red-800"
        >
          {errorMessage}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="signin-email"
            className="mb-1.5 block text-xs font-medium text-ink"
          >
            Email address
          </label>
          <input
            id="signin-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@company.com"
            className="h-11 w-full rounded-md border border-rule-strong bg-paper/70 px-3.5 text-base text-ink placeholder:text-ink-subtle transition-colors focus:border-cobalt focus:bg-sheet focus:outline-none sm:text-sm"
          />
        </div>

        <div>
          <label
            htmlFor="signin-password"
            className="mb-1.5 block text-xs font-medium text-ink"
          >
            Password
          </label>
          <div className="relative">
            <input
              id="signin-password"
              type={showPassword ? "text" : "password"}
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              className="h-11 w-full rounded-md border border-rule-strong bg-paper/70 pr-16 pl-3.5 text-base text-ink placeholder:text-ink-subtle transition-colors focus:border-cobalt focus:bg-sheet focus:outline-none sm:text-sm"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded px-2 py-1 font-mono text-[11px] text-ink-muted transition-colors hover:bg-paper hover:text-ink"
            >
              {showPassword ? "Hide" : "Show"}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting || !configured}
          className="mt-2 inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-ink px-4 text-sm font-medium text-sheet transition-colors hover:bg-cobalt disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span>{submitting ? "Signing in…" : "Sign in"}</span>
          {!submitting && (
            <span aria-hidden="true" className="font-mono text-xs">
              →
            </span>
          )}
        </button>
      </form>
    </AuthShell>
  );
}

export default function SignInPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-dvh items-center justify-center bg-paper font-mono text-xs text-ink-subtle">
          Loading…
        </div>
      }
    >
      <SignInForm />
    </Suspense>
  );
}
