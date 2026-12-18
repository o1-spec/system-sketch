import { NextResponse, type NextRequest } from "next/server";
import { isSameOriginRequest } from "@/lib/auth/csrf";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import {
  getServerAuthSession,
  revokeOtherSessions,
} from "@/lib/auth/session";
import { getPool } from "@/lib/db";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      { error: "Cross-origin requests are not allowed." },
      { status: 403, headers: NO_STORE }
    );
  }

  const session = await getServerAuthSession();
  if (!session) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: NO_STORE }
    );
  }

  let body: { currentPassword?: string; newPassword?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload." },
      { status: 400, headers: NO_STORE }
    );
  }

  const currentPassword =
    typeof body.currentPassword === "string" ? body.currentPassword : "";
  const newPassword =
    typeof body.newPassword === "string" ? body.newPassword : "";

  if (!currentPassword) {
    return NextResponse.json(
      { field: "currentPassword", error: "Enter your current password." },
      { status: 400, headers: NO_STORE }
    );
  }

  if (newPassword.length < 8 || newPassword.length > 128) {
    return NextResponse.json(
      {
        field: "newPassword",
        error: "New password must be between 8 and 128 characters.",
      },
      { status: 400, headers: NO_STORE }
    );
  }

  if (newPassword === currentPassword) {
    return NextResponse.json(
      {
        field: "newPassword",
        error: "Choose a new password different from your current password.",
      },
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

  const { rows } = await pool.query<{ password_hash: string }>(
    `select password_hash from public.app_users where id = $1 limit 1`,
    [session.user.id]
  );

  const row = rows[0];
  if (!row) {
    return NextResponse.json(
      { error: "Account not found." },
      { status: 404, headers: NO_STORE }
    );
  }

  const matches = await verifyPassword(currentPassword, row.password_hash);
  if (!matches) {
    return NextResponse.json(
      { field: "currentPassword", error: "Current password is incorrect." },
      { status: 400, headers: NO_STORE }
    );
  }

  const nextHash = await hashPassword(newPassword);
  await pool.query(
    `update public.app_users
     set password_hash = $1, updated_at = now()
     where id = $2`,
    [nextHash, session.user.id]
  );

  await revokeOtherSessions(session.user.id, session.sessionId);

  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}
