import { NextResponse, type NextRequest } from "next/server";
import { isSameOriginRequest } from "@/lib/auth/csrf";
import { mapBoardRow, type BoardDbRow } from "@/lib/auth/mappers";
import { getServerAuthSession, isAppAuthConfigured } from "@/lib/auth/session";
import { getPool } from "@/lib/db";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      { error: "Cross-origin requests are not allowed." },
      { status: 403, headers: NO_STORE }
    );
  }

  const { id } = await context.params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json(
      { error: "Board not found." },
      { status: 404, headers: NO_STORE }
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

  const pool = getPool();
  if (!pool) {
    return NextResponse.json(
      { error: "Database is not configured." },
      { status: 503, headers: NO_STORE }
    );
  }

  const { rows: sourceRows } = await pool.query<BoardDbRow>(
    `select * from public.boards where id = $1 and owner_id = $2 limit 1`,
    [id, session.user.id]
  );

  const source = sourceRows[0];
  if (!source) {
    return NextResponse.json(
      { error: "Board not found." },
      { status: 404, headers: NO_STORE }
    );
  }

  const copyTitle = `${source.title} (Copy)`.slice(0, 140);
  const { rows: copyRows } = await pool.query<BoardDbRow>(
    `insert into public.boards (owner_id, title, canvas_background, elements, steps, source_local_id)
     values ($1, $2, $3, $4::jsonb, $5::jsonb, null)
     returning *`,
    [
      session.user.id,
      copyTitle,
      source.canvas_background ?? "paper",
      JSON.stringify(source.elements ?? []),
      JSON.stringify(source.steps ?? []),
    ]
  );

  return NextResponse.json(
    { board: mapBoardRow(copyRows[0]) },
    { status: 201, headers: NO_STORE }
  );
}
