"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AccountMenu } from "@/components/auth/AccountMenu";
import { ToastBanner } from "@/components/ui/ToastBanner";
import {
  extractAccountProfile,
  notifyAccountProfileUpdated,
  type AccountProfile,
} from "@/lib/auth-user";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";

interface PasswordFieldProps {
  id: string;
  label: string;
  value: string;
  autoComplete: string;
  placeholder: string;
  error?: string | null;
  disabled?: boolean;
  onChange: (value: string) => void;
}

function PasswordField({
  id,
  label,
  value,
  autoComplete,
  placeholder,
  error,
  disabled,
  onChange,
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const errorId = `${id}-error`;

  return (
    <div>
      <label
        htmlFor={id}
        className="mb-1.5 block font-mono text-[11px] text-ink-muted"
      >
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={visible ? "text" : "password"}
          value={value}
          autoComplete={autoComplete}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className={`h-10 w-full rounded-sm border bg-paper pr-16 pl-3 text-sm text-ink placeholder:text-ink-subtle disabled:opacity-60 ${
            error ? "border-ink" : "border-rule-strong"
          }`}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          aria-pressed={visible}
          className="absolute top-1/2 right-1.5 -translate-y-1/2 cursor-pointer rounded-xs px-2 py-1 font-mono text-[10.5px] text-ink-muted hover:bg-sheet hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-cobalt"
        >
          {visible ? "Hide" : "Show"}
        </button>
      </div>
      {error && (
        <p id={errorId} role="alert" className="mt-1.5 text-xs text-ink">
          {error}
        </p>
      )}
    </div>
  );
}

export function ProfilePageClient() {
  const router = useRouter();
  const supabaseReady = isSupabaseConfigured();

  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [loading, setLoading] = useState(supabaseReady);
  const [toast, setToast] = useState<string | null>(null);

  // Display name form state
  const [displayName, setDisplayName] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);

  // Change password form state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [currentPasswordError, setCurrentPasswordError] = useState<string | null>(null);
  const [newPasswordError, setNewPasswordError] = useState<string | null>(null);
  const [confirmPasswordError, setConfirmPasswordError] = useState<string | null>(null);
  const [passwordFormError, setPasswordFormError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;

    let active = true;
    supabase.auth.getUser().then(({ data }) => {
      if (!active) return;
      if (!data.user) {
        router.replace("/auth/sign-in?next=/profile");
        return;
      }
      const extracted = extractAccountProfile(data.user);
      setProfile(extracted);
      setDisplayName(extracted.displayName);
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [router]);

  const handleSaveName = async (event: FormEvent) => {
    event.preventDefault();
    if (savingName || !profile) return;
    setNameError(null);

    const trimmed = displayName.trim();
    if (trimmed.length > 80) {
      setNameError("Display name must be 80 characters or fewer.");
      return;
    }

    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setNameError("Authentication is not configured in this environment.");
      return;
    }

    setSavingName(true);
    try {
      const { data, error } = await supabase.auth.updateUser({
        data: { display_name: trimmed },
      });

      if (error || !data.user) {
        // Keep the user's typed name intact so they can retry
        setNameError(error?.message || "Could not save your display name. Please try again.");
        return;
      }

      const updated = extractAccountProfile(data.user);
      setProfile(updated);
      setDisplayName(updated.displayName);
      notifyAccountProfileUpdated(updated);
      setToast("Display name saved");
    } catch {
      setNameError("Network error while saving your display name. Please retry.");
    } finally {
      setSavingName(false);
    }
  };

  const handleChangePassword = async (event: FormEvent) => {
    event.preventDefault();
    if (savingPassword || !profile) return;

    setCurrentPasswordError(null);
    setNewPasswordError(null);
    setConfirmPasswordError(null);
    setPasswordFormError(null);
    setPasswordSuccess(null);

    let hasError = false;
    if (!currentPassword) {
      setCurrentPasswordError("Enter your current password.");
      hasError = true;
    }
    if (newPassword.length < 8) {
      setNewPasswordError("New password must be at least 8 characters.");
      hasError = true;
    } else if (newPassword === currentPassword) {
      setNewPasswordError(
        "Choose a new password different from your current password."
      );
      hasError = true;
    }
    if (confirmPassword !== newPassword) {
      setConfirmPasswordError("New passwords do not match.");
      hasError = true;
    }

    if (hasError) return;

    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setPasswordFormError("Authentication is not configured in this environment.");
      return;
    }

    setSavingPassword(true);
    try {
      // Verify current password using Supabase Auth before updating
      const { error: verifyError } = await supabase.auth.signInWithPassword({
        email: profile.email,
        password: currentPassword,
      });

      if (verifyError) {
        setCurrentPasswordError("Current password is incorrect.");
        return;
      }

      const { error: updateError } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (updateError) {
        setPasswordFormError(
          updateError.message || "Could not update your password. Please try again."
        );
        return;
      }

      // Clear password fields and confirm clearly
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordSuccess("Your password has been updated.");
      setToast("Password updated");
    } catch {
      setPasswordFormError(
        "Network error while updating your password. Please retry."
      );
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="min-h-dvh bg-paper text-ink">
      <header className="border-b border-rule bg-paper/95">
        <div className="mx-auto flex w-full max-w-4xl items-center justify-between gap-3 px-5 py-4 sm:px-8">
          <div className="flex items-center gap-3">
            <Link
              href="/boards"
              className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-rule-strong bg-sheet px-2.5 text-xs font-medium text-ink transition-colors hover:border-cobalt hover:text-cobalt focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
            >
              <span aria-hidden="true" className="font-mono text-[11px]">
                ←
              </span>
              <span>My Boards</span>
            </Link>
            <span className="font-mono text-[11px] tracking-[0.08em] text-ink-subtle uppercase">
              Profile
            </span>
          </div>

          <AccountMenu />
        </div>
      </header>

      <main className="mx-auto w-full max-w-2xl px-5 py-10 sm:px-8">
        {!supabaseReady ? (
          <div className="rounded-md border border-rule-strong bg-sheet p-6">
            <p className="font-mono text-[10.5px] tracking-[0.12em] text-cobalt uppercase">
              Account settings
            </p>
            <h1 className="mt-2 font-display text-2xl font-semibold text-ink">
              Accounts are not configured yet
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              Set <span className="font-mono">NEXT_PUBLIC_SUPABASE_URL</span> and{" "}
              <span className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</span> to
              enable profile settings and cloud boards.
            </p>
            <div className="mt-5">
              <Link
                href="/boards"
                className="inline-flex h-10 items-center rounded-sm bg-cobalt px-4 text-sm font-medium text-white hover:bg-cobalt-deep"
              >
                Back to My Boards
              </Link>
            </div>
          </div>
        ) : loading || !profile ? (
          <div className="py-16 text-center font-mono text-xs tracking-[0.08em] text-ink-subtle uppercase">
            Loading profile…
          </div>
        ) : (
          <div className="space-y-8">
            <div>
              <p className="font-mono text-[10.5px] font-medium tracking-[0.12em] text-cobalt uppercase">
                Account settings
              </p>
              <h1 className="mt-2 font-display text-3xl font-semibold tracking-[-0.025em] text-ink">
                Profile
              </h1>
              <p className="mt-1.5 text-sm text-ink-muted">
                Manage how your name appears in System Sketch and keep your
                account password up to date.
              </p>
            </div>

            {/* Section 1: Display name & read-only email */}
            <section
              aria-labelledby="profile-details-heading"
              className="rounded-md border border-rule-strong bg-sheet p-5 shadow-[0_1px_2px_rgba(27,26,23,0.04)] sm:p-6"
            >
              <h2
                id="profile-details-heading"
                className="font-display text-lg font-semibold text-ink"
              >
                Your details
              </h2>

              <form onSubmit={handleSaveName} className="mt-4 space-y-4">
                <div>
                  <label
                    htmlFor="profile-display-name"
                    className="mb-1.5 block font-mono text-[11px] text-ink-muted"
                  >
                    Display name
                  </label>
                  <input
                    id="profile-display-name"
                    type="text"
                    maxLength={80}
                    disabled={savingName}
                    aria-invalid={Boolean(nameError)}
                    aria-describedby={nameError ? "profile-name-error" : undefined}
                    value={displayName}
                    onChange={(e) => {
                      setDisplayName(e.target.value);
                      if (nameError) setNameError(null);
                    }}
                    placeholder="Add your name"
                    className={`h-10 w-full rounded-sm border bg-paper px-3 text-sm text-ink placeholder:text-ink-subtle disabled:opacity-60 ${
                      nameError ? "border-ink" : "border-rule-strong"
                    }`}
                  />
                  {nameError && (
                    <p
                      id="profile-name-error"
                      role="alert"
                      className="mt-1.5 text-xs text-ink"
                    >
                      {nameError}
                    </p>
                  )}
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label
                      htmlFor="profile-email"
                      className="font-mono text-[11px] text-ink-muted"
                    >
                      Email
                    </label>
                    <span className="font-mono text-[10px] text-ink-subtle uppercase">
                      Read-only
                    </span>
                  </div>
                  <input
                    id="profile-email"
                    type="email"
                    readOnly
                    value={profile.email}
                    className="h-10 w-full cursor-default rounded-sm border border-rule bg-paper/60 px-3 font-mono text-xs text-ink-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
                  />
                </div>

                <div className="flex items-center justify-end pt-1">
                  <button
                    type="submit"
                    disabled={savingName}
                    className="inline-flex h-10 cursor-pointer items-center rounded-sm bg-cobalt px-4 text-sm font-medium text-white transition-colors hover:bg-cobalt-deep disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {savingName
                      ? "Saving…"
                      : nameError
                        ? "Retry save"
                        : "Save name"}
                  </button>
                </div>
              </form>
            </section>

            {/* Section 2: Change password */}
            <section
              aria-labelledby="change-password-heading"
              className="rounded-md border border-rule-strong bg-sheet p-5 shadow-[0_1px_2px_rgba(27,26,23,0.04)] sm:p-6"
            >
              <h2
                id="change-password-heading"
                className="font-display text-lg font-semibold text-ink"
              >
                Change password
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                Verify your current password to set a new one for this account.
              </p>

              {passwordFormError && (
                <div
                  role="alert"
                  className="mt-4 rounded-sm border border-ink/25 bg-paper px-3 py-2.5 text-xs text-ink"
                >
                  {passwordFormError}
                </div>
              )}

              {passwordSuccess && (
                <div
                  role="status"
                  className="mt-4 rounded-sm border border-cobalt/35 bg-cobalt-tint/65 px-3 py-2.5 text-xs font-medium text-cobalt"
                >
                  {passwordSuccess}
                </div>
              )}

              <form onSubmit={handleChangePassword} className="mt-4 space-y-4">
                <PasswordField
                  id="current-password"
                  label="Current password"
                  value={currentPassword}
                  autoComplete="current-password"
                  placeholder="Enter your current password"
                  error={currentPasswordError}
                  disabled={savingPassword}
                  onChange={(v) => {
                    setCurrentPassword(v);
                    if (currentPasswordError) setCurrentPasswordError(null);
                  }}
                />

                <PasswordField
                  id="new-password"
                  label="New password"
                  value={newPassword}
                  autoComplete="new-password"
                  placeholder="At least 8 characters"
                  error={newPasswordError}
                  disabled={savingPassword}
                  onChange={(v) => {
                    setNewPassword(v);
                    if (newPasswordError) setNewPasswordError(null);
                  }}
                />

                <PasswordField
                  id="confirm-new-password"
                  label="Confirm new password"
                  value={confirmPassword}
                  autoComplete="new-password"
                  placeholder="Re-enter your new password"
                  error={confirmPasswordError}
                  disabled={savingPassword}
                  onChange={(v) => {
                    setConfirmPassword(v);
                    if (confirmPasswordError) setConfirmPasswordError(null);
                  }}
                />

                <div className="flex items-center justify-end pt-1">
                  <button
                    type="submit"
                    disabled={savingPassword}
                    className="inline-flex h-10 cursor-pointer items-center rounded-sm bg-ink px-4 text-sm font-medium text-sheet transition-colors hover:bg-cobalt disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {savingPassword
                      ? "Updating password…"
                      : passwordFormError
                        ? "Retry password update"
                        : "Update password"}
                  </button>
                </div>
              </form>
            </section>
          </div>
        )}
      </main>

      <ToastBanner message={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
