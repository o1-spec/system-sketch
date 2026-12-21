import { NextResponse } from "next/server";
import { isAppAuthConfigured } from "@/lib/auth/session";
import { getPool, isDatabaseConfigured } from "@/lib/db";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

export async function GET() {
  const dbConfigured = isDatabaseConfigured();
  const authConfigured = isAppAuthConfigured();

  if (!dbConfigured) {
    return NextResponse.json(
      {
        ok: true,
        database: "unconfigured",
        authConfigured,
        timestamp: new Date().toISOString(),
      },
      { status: 200, headers: NO_STORE }
    );
  }

  const pool = getPool();
  if (!pool) {
    return NextResponse.json(
      {
        ok: false,
        database: "unavailable",
        authConfigured,
        timestamp: new Date().toISOString(),
      },
      { status: 503, headers: NO_STORE }
    );
  }

  try {
    await pool.query("select 1");
    return NextResponse.json(
      {
        ok: true,
        database: "connected",
        authConfigured,
        timestamp: new Date().toISOString(),
      },
      { status: 200, headers: NO_STORE }
    );
  } catch {
    return NextResponse.json(
      {
        ok: false,
        database: "error",
        authConfigured,
        timestamp: new Date().toISOString(),
      },
      { status: 503, headers: NO_STORE }
    );
  }
}
