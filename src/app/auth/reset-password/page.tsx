"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AuthShell } from "@/components/auth/AuthShell";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlError = searchParams.get("error");

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [hasSession, setHasSession] = useState<boolean | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(() =>
    urlError === "link_expired"
      ? "This password reset link has expired or is invalid. Request a new link below."
      : null
  );
  const [updated, setUpdated] = useState(false);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      const frame = window.requestAnimationFrame(() => setHasSession(false));
      return () => window.cancelAnimationFrame(frame);
    }

    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (active) setHasSession(Boolean(data.session));
    });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);

    if (password.length < 8) {
      setErrorMessage("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setErrorMessage("Passwords do not match.");
      return;
    }

    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setErrorMessage("Supabase Auth is not configured.");
      return;
    }

    setSubmitting(true);
    const { error } = await supabase.auth.updateUser({ password });
    setSubmitting(false);

    if (error) {
      setErrorMessage(
        error.message || "Could not update password. Your reset link may have expired."
      );
      return;
    }

    setUpdated(true);
    window.setTimeout(() => {
      router.push("/boards");
      router.refresh();
    }, 1200);
  };

  if (updated) {
    return (
      <AuthShell
        eyebrow="Password updated"
        title="You’re all set"
        subtitle="Your password has been updated. Taking you to My Boards…"
      >
        <Link
          href="/boards"
          className="inline-flex h-10 w-full items-center justify-center rounded-sm bg-cobalt px-4 text-sm font-medium text-white hover:bg-cobalt-deep"
        >
          Go to My Boards
        </Link>
      </AuthShell>
    );
  }

  if (hasSession === false || urlError === "link_expired") {
    return (
      <AuthShell
        eyebrow="Reset link expired"
        title="Request a fresh reset link"
        subtitle={
          errorMessage ??
          "This password reset link is missing, expired, or already used."
        }
      >
        <Link
          href="/auth/forgot-password"
          className="inline-flex h-10 w-full items-center justify-center rounded-sm bg-cobalt px-4 text-sm font-medium text-white hover:bg-cobalt-deep"
        >
          Send a new reset link
        </Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      eyebrow="Password reset"
      title="Choose a new password"
      subtitle="Enter a new password for your System Sketch account."
    >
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
            htmlFor="new-password"
            className="mb-1.5 block font-mono text-[11px] text-ink-muted"
          >
            New password
          </label>
          <input
            id="new-password"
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

        <div>
          <label
            htmlFor="confirm-password"
            className="mb-1.5 block font-mono text-[11px] text-ink-muted"
          >
            Confirm password
          </label>
          <input
            id="confirm-password"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder="Re-enter password"
            className="h-10 w-full rounded-sm border border-rule-strong bg-paper px-3 text-sm text-ink placeholder:text-ink-subtle"
          />
        </div>

        <button
          type="submit"
          disabled={submitting || hasSession === null}
          className="inline-flex h-10 w-full cursor-pointer items-center justify-center rounded-sm bg-cobalt px-4 text-sm font-medium text-white hover:bg-cobalt-deep disabled:opacity-50"
        >
          {submitting ? "Updating…" : "Update password"}
        </button>
      </form>
    </AuthShell>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-dvh items-center justify-center bg-paper font-mono text-xs text-ink-subtle">
          Loading…
        </div>
      }
    >
      <ResetPasswordForm />
    </Suspense>
  );
}
