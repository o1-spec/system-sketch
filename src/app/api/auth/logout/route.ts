import { NextResponse, type NextRequest } from "next/server";
import { isSameOriginRequest } from "@/lib/auth/csrf";
import { clearSessionCookie } from "@/lib/auth/jwt";
import {
  getServerAuthSession,
  revokeCurrentSession,
} from "@/lib/auth/session";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      { error: "Cross-origin requests are not allowed." },
      { status: 403, headers: NO_STORE }
    );
  }

  const session = await getServerAuthSession();
  const response = NextResponse.json({ ok: true }, { headers: NO_STORE });

  if (session) {
    await revokeCurrentSession(session.sessionId, response);
  } else {
    clearSessionCookie(response);
  }

  return response;
}
