import { NextResponse, type NextRequest } from "next/server";
import { isSameOriginRequest } from "@/lib/auth/csrf";
import { getServerAuthSession } from "@/lib/auth/session";
import { getPool } from "@/lib/db";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

export async function PATCH(request: NextRequest) {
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

  let body: { displayName?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload." },
      { status: 400, headers: NO_STORE }
    );
  }

  if (typeof body.displayName !== "string") {
    return NextResponse.json(
      { error: "Display name must be a string." },
      { status: 400, headers: NO_STORE }
    );
  }

  const displayName = body.displayName.trim();
  if (displayName.length > 80) {
    return NextResponse.json(
      { error: "Display name must be 80 characters or fewer." },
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
  }>(
    `update public.app_users
     set display_name = $1, updated_at = now()
     where id = $2
     returning id, email, display_name`,
    [displayName, session.user.id]
  );

  const updated = rows[0];
  if (!updated) {
    return NextResponse.json(
      { error: "Account not found." },
      { status: 404, headers: NO_STORE }
    );
  }

  return NextResponse.json(
    {
      user: {
        id: updated.id,
        email: updated.email,
        displayName: updated.display_name ?? "",
      },
    },
    { headers: NO_STORE }
  );
}
