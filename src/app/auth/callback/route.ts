import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { sanitizeNextPath } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const next = sanitizeNextPath(searchParams.get("next"));
  const errorDescription = searchParams.get("error_description");

  if (errorDescription) {
    const dest = new URL("/auth/sign-in", origin);
    dest.searchParams.set("error", "link_expired");
    dest.searchParams.set("next", next);
    return NextResponse.redirect(dest);
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    const dest = new URL("/auth/sign-in", origin);
    dest.searchParams.set("error", "unconfigured");
    return NextResponse.redirect(dest);
  }

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(new URL(next, origin));
    }
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });
    if (!error) {
      const target = type === "recovery" ? "/auth/reset-password" : next;
      return NextResponse.redirect(new URL(target, origin));
    }
  }

  const fallback =
    type === "recovery"
      ? new URL("/auth/reset-password?error=link_expired", origin)
      : new URL(`/auth/sign-in?error=link_expired&next=${encodeURIComponent(next)}`, origin);

  return NextResponse.redirect(fallback);
}
