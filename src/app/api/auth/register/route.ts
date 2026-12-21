import { NextResponse, type NextRequest } from "next/server";
import { isSameOriginRequest } from "@/lib/auth/csrf";
import { hashPassword } from "@/lib/auth/password";
import { createAuthSession, isAppAuthConfigured } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
import { checkRateLimit } from "@/lib/rate-limit";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      { error: "Cross-origin requests are not allowed." },
      { status: 403, headers: NO_STORE }
    );
  }

  const rate = checkRateLimit(request, {
    scope: "auth:register",
    limit: 6,
    windowMs: 15 * 60 * 1000,
  });
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many registration attempts. Please try again later." },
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
      { error: "Account storage is not configured in this environment." },
      { status: 503, headers: NO_STORE }
    );
  }

  let body: { email?: string; password?: string; displayName?: string };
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
  const displayName =
    typeof body.displayName === "string" ? body.displayName.trim().slice(0, 80) : "";

  if (!EMAIL_RE.test(email) || email.length > 254) {
    return NextResponse.json(
      { error: "Please enter a valid email address." },
      { status: 400, headers: NO_STORE }
    );
  }

  if (password.length < 8 || password.length > 128) {
    return NextResponse.json(
      { error: "Password must be between 8 and 128 characters." },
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

  const passwordHash = await hashPassword(password);

  try {
    const { rows } = await pool.query<{
      id: string;
      email: string;
      display_name: string;
    }>(
      `insert into public.app_users (email, password_hash, display_name)
       values ($1, $2, $3)
       returning id, email, display_name`,
      [email, passwordHash, displayName]
    );

    const created = rows[0];
    const response = NextResponse.json(
      {
        user: {
          id: created.id,
          email: created.email,
          displayName: created.display_name ?? "",
        },
      },
      { status: 201, headers: NO_STORE }
    );

    await createAuthSession(created.id, response);
    return response;
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code === "23505") {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409, headers: NO_STORE }
      );
    }
    return NextResponse.json(
      { error: "Could not create your account. Please try again." },
      { status: 500, headers: NO_STORE }
    );
  }
}
