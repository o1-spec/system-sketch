"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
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

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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
      eyebrow="Account access"
      title="Sign in to System Sketch"
      subtitle={
        isResumingPublish
          ? "Your guest board is saved locally. Sign in to save it to your account and publish your walkthrough."
          : "Access your cloud boards, Guided Views, and published snapshots from any device."
      }
    >
      {!configured && (
        <div
          role="alert"
          className="mb-4 rounded-sm border border-cobalt/35 bg-cobalt-tint/60 p-3 text-xs leading-relaxed text-ink"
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
          className="mb-4 rounded-sm border border-ink/25 bg-paper p-3 text-xs leading-relaxed text-ink"
        >
          {errorMessage}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="signin-email"
            className="mb-1.5 block font-mono text-[11px] text-ink-muted"
          >
            Email
          </label>
          <input
            id="signin-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="h-11 w-full rounded-sm border border-rule-strong bg-paper px-3 text-base text-ink placeholder:text-ink-subtle sm:h-10 sm:text-sm"
          />
        </div>

        <div>
          <label
            htmlFor="signin-password"
            className="mb-1.5 block font-mono text-[11px] text-ink-muted"
          >
            Password
          </label>
          <input
            id="signin-password"
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Your password"
            className="h-11 w-full rounded-sm border border-rule-strong bg-paper px-3 text-base text-ink placeholder:text-ink-subtle sm:h-10 sm:text-sm"
          />
        </div>

        <button
          type="submit"
          disabled={submitting || !configured}
          className="inline-flex h-10 w-full cursor-pointer items-center justify-center rounded-sm bg-cobalt px-4 text-sm font-medium text-white transition-colors hover:bg-cobalt-deep disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting ? "Signing in…" : "Sign in"}
        </button>
      </form>

      <p className="mt-5 border-t border-rule pt-4 text-center text-xs text-ink-muted">
        New to System Sketch?{" "}
        <Link
          href={`/auth/sign-up${
            nextPath !== "/boards" ? `?next=${encodeURIComponent(nextPath)}` : ""
          }`}
          className="font-medium text-cobalt hover:underline"
        >
          Create account
        </Link>
      </p>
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
