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

function SignUpForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = sanitizeNext(searchParams.get("next"));
  const isResumingPublish = nextPath.includes("resumePublish=");

  const [displayName, setDisplayName] = useState("");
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

    if (password.length < 8) {
      setErrorMessage("Please choose a password with at least 8 characters.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          password,
          displayName: displayName.trim(),
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        user?: AccountProfile;
        error?: string;
      };

      if (!res.ok || !data.user) {
        setErrorMessage(data.error || "Could not create your account.");
        return;
      }

      notifyAccountProfileUpdated(data.user);
      router.push(nextPath);
      router.refresh();
    } catch {
      setErrorMessage("Network error while creating your account. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      eyebrow="Get started"
      title="Create your account"
      subtitle={
        isResumingPublish
          ? "Your guest board is saved. Create an account to save it to the cloud and publish a stable public link."
          : "Save boards to your account, sync across devices, and publish Guided Views."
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
          <span className="font-mono">.env.local</span> to enable registration.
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
            htmlFor="signup-name"
            className="mb-1.5 block font-mono text-[11px] text-ink-muted"
          >
            Display name (optional)
          </label>
          <input
            id="signup-name"
            type="text"
            maxLength={80}
            autoComplete="name"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Your name"
            className="h-11 w-full rounded-sm border border-rule-strong bg-paper px-3 text-base text-ink placeholder:text-ink-subtle sm:h-10 sm:text-sm"
          />
        </div>

        <div>
          <label
            htmlFor="signup-email"
            className="mb-1.5 block font-mono text-[11px] text-ink-muted"
          >
            Email
          </label>
          <input
            id="signup-email"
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
            htmlFor="signup-password"
            className="mb-1.5 block font-mono text-[11px] text-ink-muted"
          >
            Password
          </label>
          <input
            id="signup-password"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 8 characters"
            className="h-11 w-full rounded-sm border border-rule-strong bg-paper px-3 text-base text-ink placeholder:text-ink-subtle sm:h-10 sm:text-sm"
          />
        </div>

        <button
          type="submit"
          disabled={submitting || !configured}
          className="inline-flex h-10 w-full cursor-pointer items-center justify-center rounded-sm bg-cobalt px-4 text-sm font-medium text-white transition-colors hover:bg-cobalt-deep disabled:cursor-not-allowed disabled:opacity-50"
        >
          {submitting ? "Creating account…" : "Create account"}
        </button>
      </form>

      <p className="mt-5 border-t border-rule pt-4 text-center text-xs text-ink-muted">
        Already have an account?{" "}
        <Link
          href={`/auth/sign-in${
            nextPath !== "/boards" ? `?next=${encodeURIComponent(nextPath)}` : ""
          }`}
          className="font-medium text-cobalt hover:underline"
        >
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
}

export default function SignUpPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-dvh items-center justify-center bg-paper font-mono text-xs text-ink-subtle">
          Loading…
        </div>
      }
    >
      <SignUpForm />
    </Suspense>
  );
}
