"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { AuthShell } from "@/components/auth/AuthShell";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { getPublicSiteUrl, isSupabaseConfigured } from "@/lib/supabase/config";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const configured = isSupabaseConfigured();

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);

    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setErrorMessage("Supabase Auth is not configured in this environment.");
      return;
    }

    setSubmitting(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${getPublicSiteUrl()}/auth/callback?next=/auth/reset-password`,
    });
    setSubmitting(false);

    if (error) {
      setErrorMessage(error.message || "Could not send password reset email.");
      return;
    }

    setSent(true);
  };

  return (
    <AuthShell
      eyebrow="Password reset"
      title={sent ? "Check your email" : "Reset your password"}
      subtitle={
        sent
          ? `If an account exists for ${email.trim()}, we sent a password reset link.`
          : "Enter your account email and we’ll send you a link to set a new password."
      }
    >
      {errorMessage && (
        <div
          role="alert"
          className="mb-4 rounded-sm border border-ink/25 bg-paper p-3 text-xs leading-relaxed text-ink"
        >
          {errorMessage}
        </div>
      )}

      {sent ? (
        <div className="space-y-4">
          <div className="rounded-sm border border-rule bg-paper p-3.5 text-xs leading-relaxed text-ink-muted">
            Reset links expire quickly for security. If it expires before you
            open it, you can request a fresh link here.
          </div>
          <Link
            href="/auth/sign-in"
            className="inline-flex h-10 w-full items-center justify-center rounded-sm bg-ink px-4 text-sm font-medium text-sheet hover:bg-cobalt"
          >
            Back to Sign in
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="forgot-email"
              className="mb-1.5 block font-mono text-[11px] text-ink-muted"
            >
              Email
            </label>
            <input
              id="forgot-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="h-10 w-full rounded-sm border border-rule-strong bg-paper px-3 text-sm text-ink placeholder:text-ink-subtle"
            />
          </div>

          <button
            type="submit"
            disabled={submitting || !configured}
            className="inline-flex h-10 w-full cursor-pointer items-center justify-center rounded-sm bg-cobalt px-4 text-sm font-medium text-white hover:bg-cobalt-deep disabled:opacity-50"
          >
            {submitting ? "Sending link…" : "Send reset link"}
          </button>

          <p className="pt-2 text-center text-xs text-ink-muted">
            Remembered it?{" "}
            <Link href="/auth/sign-in" className="font-medium text-cobalt hover:underline">
              Sign in
            </Link>
          </p>
        </form>
      )}
    </AuthShell>
  );
}
