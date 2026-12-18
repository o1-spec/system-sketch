export interface AccountProfile {
  id: string;
  email: string;
  displayName: string;
}

export const ACCOUNT_PROFILE_UPDATED_EVENT = "system-sketch:profile-updated";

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

export function notifyAccountProfileUpdated(
  profile: AccountProfile | null
): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<AccountProfile | null>(ACCOUNT_PROFILE_UPDATED_EVENT, {
      detail: profile,
    })
  );
}

function isLegacyAuthKey(key: string): boolean {
  return (
    key === "supabase.auth.token" ||
    /^sb-[a-z0-9-]+-auth-token(\.\d+)?$/i.test(key)
  );
}

export function cleanupLegacyAuthStorage(): void {
  if (typeof window === "undefined") return;
  for (const storage of [window.localStorage, window.sessionStorage]) {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        if (k && isLegacyAuthKey(k)) {
          keysToRemove.push(k);
        }
      }
      for (const k of keysToRemove) {
        storage.removeItem(k);
      }
    } catch {
      continue;
    }
  }
}
