"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ACCOUNT_PROFILE_UPDATED_EVENT,
  extractAccountProfile,
  getAccountInitials,
  type AccountProfile,
} from "@/lib/auth-user";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";

interface AccountMenuProps {
  compact?: boolean;
  onSignedOut?: () => void;
}

export function AccountMenu({ compact = false, onSignedOut }: AccountMenuProps) {
  const router = useRouter();
  const supabaseReady = isSupabaseConfigured();

  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [checked, setChecked] = useState(!supabaseReady);
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;

    let active = true;
    supabase.auth.getUser().then(({ data }) => {
      if (!active) return;
      setProfile(data.user ? extractAccountProfile(data.user) : null);
      setChecked(true);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setProfile(session?.user ? extractAccountProfile(session.user) : null);
      setChecked(true);
    });

    const onProfileUpdated = (event: Event) => {
      const detail = (event as CustomEvent<AccountProfile>).detail;
      if (detail) {
        setProfile(detail);
      }
    };

    window.addEventListener(ACCOUNT_PROFILE_UPDATED_EVENT, onProfileUpdated);
    return () => {
      active = false;
      subscription.unsubscribe();
      window.removeEventListener(
        ACCOUNT_PROFILE_UPDATED_EVENT,
        onProfileUpdated
      );
    };
  }, []);

  // Close menu on outside click or Escape
  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const handleSignOut = useCallback(async () => {
    if (signingOut) return;
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;

    setSigningOut(true);
    try {
      await supabase.auth.signOut();
      setProfile(null);
      setOpen(false);
      onSignedOut?.();
      router.push("/boards");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }, [signingOut, onSignedOut, router]);

  if (!supabaseReady || !checked) {
    return null;
  }

  if (!profile) {
    return (
      <div className="flex items-center gap-1.5">
        <Link
          href="/auth/sign-in"
          className={`inline-flex items-center rounded-sm border border-rule-strong bg-sheet font-medium text-ink transition-colors hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt ${
            compact ? "h-8 px-2.5 text-xs" : "h-9 px-3 text-xs"
          }`}
        >
          Sign in
        </Link>
        {!compact && (
          <Link
            href="/auth/sign-up"
            className="hidden h-9 items-center rounded-sm border border-cobalt/35 bg-cobalt-tint px-3 text-xs font-medium text-cobalt transition-colors hover:bg-cobalt hover:text-white sm:inline-flex focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt"
          >
            Create account
          </Link>
        )}
      </div>
    );
  }

  const label = profile.displayName || profile.email;
  const initials = getAccountInitials(profile);

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account menu for ${label}`}
        className={`inline-flex max-w-[190px] cursor-pointer items-center gap-2 rounded-sm border border-rule-strong bg-sheet pr-2.5 pl-1.5 text-xs font-medium text-ink transition-colors hover:border-cobalt focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cobalt ${
          compact ? "h-8" : "h-9"
        }`}
      >
        <span
          aria-hidden="true"
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-xs bg-cobalt-tint font-mono text-[10px] font-semibold tracking-tight text-cobalt"
        >
          {initials}
        </span>
        <span className="hidden truncate sm:inline">{label}</span>
        <svg
          width="11"
          height="11"
          viewBox="0 0 12 12"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className={`shrink-0 text-ink-subtle transition-transform ${
            open ? "rotate-180" : ""
          }`}
        >
          <path d="M3 4.5L6 7.5L9 4.5" />
        </svg>
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Account options"
          className="absolute right-0 z-50 mt-1.5 w-60 max-w-[calc(100vw-1.5rem)] rounded-md border border-rule-strong bg-paper p-1.5 shadow-[0_14px_34px_-14px_rgba(27,26,23,0.24)]"
        >
          <div className="border-b border-rule px-2.5 py-2">
            {profile.displayName && (
              <p className="truncate font-display text-sm font-semibold text-ink">
                {profile.displayName}
              </p>
            )}
            <p className="truncate font-mono text-[11px] text-ink-subtle">
              {profile.email}
            </p>
          </div>

          <div className="py-1">
            <Link
              href="/profile"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex w-full items-center rounded-xs px-2.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-sheet hover:text-cobalt focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-cobalt"
            >
              Profile
            </Link>

            <Link
              href="/boards"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex w-full items-center rounded-xs px-2.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-sheet hover:text-cobalt focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-cobalt"
            >
              My Boards
            </Link>
          </div>

          <div className="border-t border-rule pt-1">
            <button
              type="button"
              role="menuitem"
              disabled={signingOut}
              onClick={() => void handleSignOut()}
              className="flex w-full cursor-pointer items-center rounded-xs px-2.5 py-2 text-left text-xs font-medium text-ink-muted transition-colors hover:bg-ink hover:text-sheet disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-cobalt"
            >
              {signingOut ? "Signing out…" : "Sign out"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
