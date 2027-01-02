import { NextResponse, type NextRequest } from "next/server";
import { isSameOriginRequest } from "@/lib/auth/csrf";
import { mapBoardRow, type BoardDbRow } from "@/lib/auth/mappers";
import { getServerAuthSession, isAppAuthConfigured } from "@/lib/auth/session";
import { getBoardAccess } from "@/lib/boards/access";
import { getPool } from "@/lib/db";
import { isCanvasBackground } from "@/lib/canvas-background";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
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

  const access = await getBoardAccess(pool, id, session.user.id);
  if (!access) {
    return NextResponse.json(
      { error: "Board not found." },
      { status: 404, headers: NO_STORE }
    );
  }

  return NextResponse.json(
    {
      board: {
        ...mapBoardRow(access.row),
        accessRole: access.role,
      },
    },
    { headers: NO_STORE }
  );
}

export async function PATCH(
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

  let body: {
    expectedRevision?: number;
    title?: string;
    canvasBackground?: unknown;
    elements?: unknown[];
    steps?: unknown[];
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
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

  const access = await getBoardAccess(pool, id, session.user.id);
  if (!access) {
    return NextResponse.json(
      { error: "Board not found." },
      { status: 404, headers: NO_STORE }
    );
  }
  if (access.role === "viewer") {
    return NextResponse.json(
      { error: "You have view-only access to this board." },
      { status: 403, headers: NO_STORE }
    );
  }

  if (
    typeof body.title === "string" &&
    body.elements === undefined &&
    body.steps === undefined
  ) {
    const nextTitle = body.title.trim().slice(0, 140) || "Untitled Board";
    const hasExpectedRevision = typeof body.expectedRevision === "number";
    const { rows } = hasExpectedRevision
      ? await pool.query<BoardDbRow>(
          `update public.boards
           set title = $1,
               revision = revision + 1,
               updated_at = now()
           where id = $2
             and revision = $3
           returning *`,
          [nextTitle, id, body.expectedRevision]
        )
      : await pool.query<BoardDbRow>(
          `update public.boards
           set title = $1,
               revision = revision + 1,
               updated_at = now()
           where id = $2
           returning *`,
          [nextTitle, id]
        );
    if (!rows[0]) {
      if (hasExpectedRevision) {
        const existing = await pool.query<{
          id: string;
          revision: number;
          updated_at: string | Date;
        }>(
          `select id, revision, updated_at
           from public.boards
           where id = $1
           limit 1`,
          [id]
        );
        if (existing.rows[0]) {
          const row = existing.rows[0];
          return NextResponse.json(
            {
              error: "conflict",
              serverRevision: Number(row.revision),
              serverUpdatedAt:
                row.updated_at instanceof Date
                  ? row.updated_at.toISOString()
                  : String(row.updated_at),
            },
            { status: 409, headers: NO_STORE }
          );
        }
      }
      return NextResponse.json(
        { error: "Board not found." },
        { status: 404, headers: NO_STORE }
      );
    }
    return NextResponse.json(
      { board: { ...mapBoardRow(rows[0]), accessRole: access.role } },
      { headers: NO_STORE }
    );
  }

  if (
    typeof body.expectedRevision !== "number" ||
    !Array.isArray(body.elements) ||
    !Array.isArray(body.steps)
  ) {
    return NextResponse.json(
      { error: "expectedRevision, elements, and steps are required." },
      { status: 400, headers: NO_STORE }
    );
  }

  const nextTitle =
    typeof body.title === "string" && body.title.trim()
      ? body.title.trim().slice(0, 140)
      : access.row.title || "Untitled Board";
  const nextCanvasBackground = isCanvasBackground(body.canvasBackground)
    ? body.canvasBackground
    : isCanvasBackground(access.row.canvas_background)
      ? access.row.canvas_background
      : "paper";

  const { rows } = await pool.query<BoardDbRow>(
    `update public.boards
     set title = $1,
         canvas_background = $2,
         elements = $3::jsonb,
         steps = $4::jsonb,
         revision = revision + 1,
         updated_at = now()
     where id = $5
       and revision = $6
     returning *`,
    [
      nextTitle,
      nextCanvasBackground,
      JSON.stringify(body.elements),
      JSON.stringify(body.steps),
      id,
      body.expectedRevision,
    ]
  );

  if (!rows[0]) {
    const existing = await pool.query<{
      id: string;
      revision: number;
      updated_at: string | Date;
    }>(
      `select id, revision, updated_at
       from public.boards
       where id = $1
       limit 1`,
      [id]
    );

    if (!existing.rows[0]) {
      return NextResponse.json(
        { error: "Board not found." },
        { status: 404, headers: NO_STORE }
      );
    }

    const row = existing.rows[0];
    return NextResponse.json(
      {
        error: "conflict",
        serverRevision: Number(row.revision),
        serverUpdatedAt:
          row.updated_at instanceof Date
            ? row.updated_at.toISOString()
            : String(row.updated_at),
      },
      { status: 409, headers: NO_STORE }
    );
  }

  const updated = mapBoardRow(rows[0]);
  return NextResponse.json(
    {
      revision: updated.revision,
      title: updated.title,
      publicSlug: updated.publicSlug,
      publishedRevision: updated.publishedRevision,
      publishedAt: updated.publishedAt,
      updatedAt: updated.updatedAt,
    },
    { headers: NO_STORE }
  );
}

export async function DELETE(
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

  const result = await pool.query(
    `delete from public.boards where id = $1 and owner_id = $2`,
    [id, session.user.id]
  );

  if (!result.rowCount) {
    return NextResponse.json(
      { error: "Board not found." },
      { status: 404, headers: NO_STORE }
    );
  }

  return NextResponse.json({ deleted: true }, { headers: NO_STORE });
}
