import type { User } from "@supabase/supabase-js";

export interface AccountProfile {
  id: string;
  email: string;
  displayName: string;
}

export const ACCOUNT_PROFILE_UPDATED_EVENT = "system-sketch:profile-updated";

export function extractAccountProfile(user: User): AccountProfile {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const rawName =
    typeof meta.display_name === "string"
      ? meta.display_name
      : typeof meta.full_name === "string"
        ? meta.full_name
        : "";
  return {
    id: user.id,
    email: user.email ?? "",
    displayName: rawName.trim(),
  };
}

export function getAccountInitials(profile: {
  displayName: string;
  email: string;
}): string {
  const source = profile.displayName.trim();
  if (source) {
    const parts = source.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    }
    return source.slice(0, 2).toUpperCase();
  }
  const emailLocal = profile.email.split("@")[0]?.trim() ?? "";
  if (emailLocal.length >= 2) {
    return emailLocal.slice(0, 2).toUpperCase();
  }
  return (emailLocal[0] ?? "U").toUpperCase();
}

export function notifyAccountProfileUpdated(profile: AccountProfile): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<AccountProfile>(ACCOUNT_PROFILE_UPDATED_EVENT, {
      detail: profile,
    })
  );
}
