import { NextResponse, type NextRequest } from "next/server";
import { isSameOriginRequest } from "@/lib/auth/csrf";
import { verifyPassword } from "@/lib/auth/password";
import { createAuthSession, isAppAuthConfigured } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
import { checkRateLimit } from "@/lib/rate-limit";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      { error: "Cross-origin requests are not allowed." },
      { status: 403, headers: NO_STORE }
    );
  }

  const rate = checkRateLimit(request, {
    scope: "auth:login",
    limit: 12,
    windowMs: 15 * 60 * 1000,
  });
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many sign-in attempts. Please wait a moment and try again." },
      {
        status: 429,
        headers: {
          ...NO_STORE,
          "Retry-After": String(rate.retryAfterSeconds),
        },
      }
    );
  }

  if (!isAppAuthConfigured()) {
    return NextResponse.json(
      { error: "Account authentication is not configured in this environment." },
      { status: 503, headers: NO_STORE }
    );
  }

  let body: { email?: string; password?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload." },
      { status: 400, headers: NO_STORE }
    );
  }

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (!email || !password) {
    return NextResponse.json(
      { error: "Email and password are required." },
      { status: 400, headers: NO_STORE }
    );
  }

  const pool = getPool();
  if (!pool) {
    return NextResponse.json(
      { error: "Database is not configured." },
      { status: 503, headers: NO_STORE }
    );
  }

  const { rows } = await pool.query<{
    id: string;
    email: string;
    display_name: string;
    password_hash: string;
  }>(
    `select id, email, display_name, password_hash
     from public.app_users
     where lower(email) = $1
     limit 1`,
    [email]
  );

  const user = rows[0];
  if (!user) {
    return NextResponse.json(
      { error: "Invalid email or password." },
      { status: 401, headers: NO_STORE }
    );
  }

  const valid = await verifyPassword(password, user.password_hash);
  if (!valid) {
    return NextResponse.json(
      { error: "Invalid email or password." },
      { status: 401, headers: NO_STORE }
    );
  }

  const response = NextResponse.json(
    {
      user: {
        id: user.id,
        email: user.email,
        displayName: user.display_name ?? "",
      },
    },
    { status: 200, headers: NO_STORE }
  );

  await createAuthSession(user.id, response);
  return response;
}
