import { NextResponse, type NextRequest } from "next/server";
import { isSameOriginRequest } from "@/lib/auth/csrf";
import { mapBoardRow, type BoardDbRow } from "@/lib/auth/mappers";
import { getServerAuthSession, isAppAuthConfigured } from "@/lib/auth/session";
import { getPool } from "@/lib/db";
import { isCanvasBackground } from "@/lib/canvas-background";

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

  const { rows } = await pool.query<
    BoardDbRow & { collab_role?: string | null }
  >(
    `select b.*,
            bc.role as collab_role
     from public.boards b
     left join public.board_collaborators bc
       on bc.board_id = b.id and bc.user_id = $1
     where b.owner_id = $1 or bc.user_id is not null
     order by b.updated_at desc`,
    [session.user.id]
  );

  return NextResponse.json(
    {
      boards: rows.map((r) => ({
        ...mapBoardRow(r),
        accessRole:
          r.owner_id === session.user.id
            ? ("owner" as const)
            : r.collab_role === "viewer"
              ? ("viewer" as const)
              : ("editor" as const),
      })),
    },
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
    canvasBackground?: unknown;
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
  const canvasBackground = isCanvasBackground(body.canvasBackground)
    ? body.canvasBackground
    : "paper";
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
      `insert into public.boards (owner_id, title, canvas_background, elements, steps, source_local_id)
       values ($1, $2, $3, $4::jsonb, $5::jsonb, $6)
       returning *`,
      [
        session.user.id,
        title,
        canvasBackground,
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
