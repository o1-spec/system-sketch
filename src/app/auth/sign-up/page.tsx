"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AuthShell } from "@/components/auth/AuthShell";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  getPublicSiteUrl,
  isSupabaseConfigured,
  sanitizeNextPath,
} from "@/lib/supabase/config";

function SignUpForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = sanitizeNextPath(searchParams.get("next"));
  const isResumingPublish = nextPath.includes("resumePublish=");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [needsConfirmation, setNeedsConfirmation] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendNotice, setResendNotice] = useState<string | null>(null);

  const configured = isSupabaseConfigured();

  const buildCallbackUrl = () => {
    const origin = getPublicSiteUrl();
    return `${origin}/auth/callback?next=${encodeURIComponent(nextPath)}`;
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);

    if (password.length < 8) {
      setErrorMessage("Please choose a password with at least 8 characters.");
      return;
    }

    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setErrorMessage(
        "Supabase Auth is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY."
      );
      return;
    }

    setSubmitting(true);
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: buildCallbackUrl(),
      },
    });
    setSubmitting(false);

    if (error) {
      setErrorMessage(error.message || "Could not create your account.");
      return;
    }

    // If email confirmation is enabled, Supabase returns a user without an active session
    if (data.user && !data.session) {
      setNeedsConfirmation(true);
      return;
    }

    router.push(nextPath);
    router.refresh();
  };

  const handleResend = async () => {
    setResendNotice(null);
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;

    setResending(true);
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: email.trim(),
      options: {
        emailRedirectTo: buildCallbackUrl(),
      },
    });
    setResending(false);

    if (error) {
      setResendNotice(error.message || "Could not resend confirmation email.");
    } else {
      setResendNotice("Confirmation email sent again. Check your inbox and spam folder.");
    }
  };

  if (needsConfirmation) {
    return (
      <AuthShell
        eyebrow="Confirm your email"
        title="Check your email"
        subtitle={`We sent a confirmation link to ${email.trim()}. Open it to activate your account${
          isResumingPublish ? " and return to your board to finish publishing." : "."
        }`}
      >
        <div className="space-y-4">
          <div className="rounded-sm border border-rule bg-paper p-3.5 text-xs leading-relaxed text-ink-muted">
            Your guest board remains safely stored on this device until you
            confirm and sign in.
          </div>

          {resendNotice && (
            <div
              role="status"
              className="rounded-sm border border-cobalt/35 bg-cobalt-tint/60 p-3 text-xs text-ink"
            >
              {resendNotice}
            </div>
          )}

          <button
            type="button"
            onClick={handleResend}
            disabled={resending}
            className="inline-flex h-10 w-full cursor-pointer items-center justify-center rounded-sm border border-rule-strong bg-paper px-4 text-sm font-medium text-ink hover:border-ink disabled:opacity-50"
          >
            {resending ? "Resending…" : "Resend confirmation email"}
          </button>

          <p className="pt-2 text-center text-xs text-ink-muted">
            Already confirmed?{" "}
            <Link
              href={`/auth/sign-in${
                nextPath !== "/boards"
                  ? `?next=${encodeURIComponent(nextPath)}`
                  : ""
              }`}
              className="font-medium text-cobalt hover:underline"
            >
              Sign in
            </Link>
          </p>
        </div>
      </AuthShell>
    );
  }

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
          Supabase credentials are not configured yet. Add{" "}
          <span className="font-mono">NEXT_PUBLIC_SUPABASE_URL</span> and{" "}
          <span className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</span> to{" "}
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
            className="h-10 w-full rounded-sm border border-rule-strong bg-paper px-3 text-sm text-ink placeholder:text-ink-subtle"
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
            className="h-10 w-full rounded-sm border border-rule-strong bg-paper px-3 text-sm text-ink placeholder:text-ink-subtle"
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
