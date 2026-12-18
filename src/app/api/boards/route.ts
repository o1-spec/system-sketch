import { NextResponse, type NextRequest } from "next/server";
import { isSameOriginRequest } from "@/lib/auth/csrf";
import { mapBoardRow, type BoardDbRow } from "@/lib/auth/mappers";
import { getServerAuthSession, isAppAuthConfigured } from "@/lib/auth/session";
import { getPool } from "@/lib/db";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

export async function GET() {
  if (!isAppAuthConfigured()) {
    return NextResponse.json(
      { error: "Database is not configured." },
      { status: 503, headers: NO_STORE }
    );
  }

  const session = await getServerAuthSession();
  if (!session) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: NO_STORE }
    );
  }

  const pool = getPool();
  if (!pool) {
    return NextResponse.json(
      { error: "Database is not configured." },
      { status: 503, headers: NO_STORE }
    );
  }

  const { rows } = await pool.query<BoardDbRow>(
    `select * from public.boards
     where owner_id = $1
     order by updated_at desc`,
    [session.user.id]
  );

  return NextResponse.json(
    { boards: rows.map(mapBoardRow) },
    { headers: NO_STORE }
  );
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      { error: "Cross-origin requests are not allowed." },
      { status: 403, headers: NO_STORE }
    );
  }

  if (!isAppAuthConfigured()) {
    return NextResponse.json(
      { error: "Database is not configured." },
      { status: 503, headers: NO_STORE }
    );
  }

  const session = await getServerAuthSession();
  if (!session) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: NO_STORE }
    );
  }

  let body: {
    title?: string;
    elements?: unknown[];
    steps?: unknown[];
    sourceLocalId?: string | null;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400, headers: NO_STORE }
    );
  }

  const title =
    typeof body.title === "string" && body.title.trim()
      ? body.title.trim().slice(0, 140)
      : "Untitled Board";
  const elements = Array.isArray(body.elements) ? body.elements : [];
  const steps = Array.isArray(body.steps) ? body.steps : [];
  const sourceLocalId =
    typeof body.sourceLocalId === "string" && body.sourceLocalId.trim()
      ? body.sourceLocalId.trim()
      : null;

  const pool = getPool();
  if (!pool) {
    return NextResponse.json(
      { error: "Database is not configured." },
      { status: 503, headers: NO_STORE }
    );
  }

  if (sourceLocalId) {
    const existing = await pool.query<BoardDbRow>(
      `select * from public.boards
       where owner_id = $1 and source_local_id = $2
       limit 1`,
      [session.user.id, sourceLocalId]
    );
    if (existing.rows[0]) {
      return NextResponse.json(
        { board: mapBoardRow(existing.rows[0]), reused: true },
        { status: 200, headers: NO_STORE }
      );
    }
  }

  try {
    const { rows } = await pool.query<BoardDbRow>(
      `insert into public.boards (owner_id, title, elements, steps, source_local_id)
       values ($1, $2, $3::jsonb, $4::jsonb, $5)
       returning *`,
      [
        session.user.id,
        title,
        JSON.stringify(elements),
        JSON.stringify(steps),
        sourceLocalId,
      ]
    );
    return NextResponse.json(
      { board: mapBoardRow(rows[0]), reused: false },
      { status: 201, headers: NO_STORE }
    );
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code === "23505" && sourceLocalId) {
      const existing = await pool.query<BoardDbRow>(
        `select * from public.boards
         where owner_id = $1 and source_local_id = $2
         limit 1`,
        [session.user.id, sourceLocalId]
      );
      if (existing.rows[0]) {
        return NextResponse.json(
          { board: mapBoardRow(existing.rows[0]), reused: true },
          { status: 200, headers: NO_STORE }
        );
      }
    }
    return NextResponse.json(
      { error: "Failed to create board." },
      { status: 500, headers: NO_STORE }
    );
  }
}
