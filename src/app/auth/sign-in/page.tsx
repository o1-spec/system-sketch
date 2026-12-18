"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AuthShell } from "@/components/auth/AuthShell";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isSupabaseConfigured, sanitizeNextPath } from "@/lib/supabase/config";

function SignInForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = sanitizeNextPath(searchParams.get("next"));
  const urlError = searchParams.get("error");
  const isResumingPublish = nextPath.includes("resumePublish=");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(() => {
    if (urlError === "link_expired") {
      return "That confirmation or sign-in link has expired or was already used. Sign in below or request a new link.";
    }
    if (urlError === "unconfigured") {
      return "Cloud authentication is not configured in this environment yet.";
    }
    return null;
  });

  const configured = isSupabaseConfigured();

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);

    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setErrorMessage(
        "Supabase Auth is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY."
      );
      return;
    }

    setSubmitting(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setSubmitting(false);

    if (error) {
      setErrorMessage(error.message || "Invalid email or password.");
      return;
    }

    router.push(nextPath);
    router.refresh();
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
          Supabase credentials are not configured yet. Add{" "}
          <span className="font-mono">NEXT_PUBLIC_SUPABASE_URL</span> and{" "}
          <span className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</span> to{" "}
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
            className="h-10 w-full rounded-sm border border-rule-strong bg-paper px-3 text-sm text-ink placeholder:text-ink-subtle"
          />
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label
              htmlFor="signin-password"
              className="font-mono text-[11px] text-ink-muted"
            >
              Password
            </label>
            <Link
              href="/auth/forgot-password"
              className="font-mono text-[11px] text-cobalt hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <input
            id="signin-password"
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Your password"
            className="h-10 w-full rounded-sm border border-rule-strong bg-paper px-3 text-sm text-ink placeholder:text-ink-subtle"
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
