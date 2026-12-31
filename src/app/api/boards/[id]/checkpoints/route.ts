import { NextResponse, type NextRequest } from "next/server";
import { isSameOriginRequest } from "@/lib/auth/csrf";
import { getServerAuthSession, isAppAuthConfigured } from "@/lib/auth/session";
import { getBoardAccess } from "@/lib/boards/access";
import { getPool } from "@/lib/db";
import type { BoardCheckpoint } from "@/lib/board-comments-checkpoints";
import type { GuidedStep, WhiteboardElement } from "@/types/whiteboard";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface CheckpointRow {
  id: string;
  name: string;
  elements: unknown;
  steps: unknown;
  created_by_name: string;
  created_at: string | Date;
}

function mapCheckpoint(row: CheckpointRow): BoardCheckpoint {
  return {
    id: row.id,
    name: row.name,
    elements: Array.isArray(row.elements)
      ? (row.elements as WhiteboardElement[])
      : [],
    steps: Array.isArray(row.steps) ? (row.steps as GuidedStep[]) : [],
    createdByName: row.created_by_name || "Member",
    createdAt:
      row.created_at instanceof Date
        ? row.created_at.toISOString()
        : String(row.created_at),
  };
}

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

  try {
    const { rows } = await pool.query<CheckpointRow>(
      `select id, name, elements, steps, created_by_name, created_at
       from public.board_checkpoints
       where board_id = $1
       order by created_at desc
       limit 40`,
      [id]
    );
    return NextResponse.json(
      { checkpoints: rows.map(mapCheckpoint) },
      { headers: NO_STORE }
    );
  } catch {
    return NextResponse.json(
      { checkpoints: [], migrationRequired: true },
      { headers: NO_STORE }
    );
  }
}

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

  const access = await getBoardAccess(pool, id, session.user.id);
  if (!access) {
    return NextResponse.json(
      { error: "Board not found." },
      { status: 404, headers: NO_STORE }
    );
  }
  if (access.role === "viewer") {
    return NextResponse.json(
      { error: "View-only members cannot save checkpoints." },
      { status: 403, headers: NO_STORE }
    );
  }

  let body: { name?: string; elements?: unknown[]; steps?: unknown[] };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400, headers: NO_STORE }
    );
  }

  const name = typeof body.name === "string" ? body.name.trim().slice(0, 100) : "";
  if (!name || !Array.isArray(body.elements) || !Array.isArray(body.steps)) {
    return NextResponse.json(
      { error: "name, elements, and steps are required." },
      { status: 400, headers: NO_STORE }
    );
  }

  const createdByName =
    session.user.displayName?.trim() || session.user.email || "Member";

  try {
    const { rows } = await pool.query<CheckpointRow>(
      `insert into public.board_checkpoints
         (board_id, name, elements, steps, created_by, created_by_name)
       values ($1, $2, $3::jsonb, $4::jsonb, $5, $6)
       returning id, name, elements, steps, created_by_name, created_at`,
      [
        id,
        name,
        JSON.stringify(body.elements),
        JSON.stringify(body.steps),
        session.user.id,
        createdByName,
      ]
    );
    return NextResponse.json(
      { checkpoint: mapCheckpoint(rows[0]) },
      { status: 201, headers: NO_STORE }
    );
  } catch {
    return NextResponse.json(
      { error: "Could not save checkpoint. Ensure the latest database migration has been applied." },
      { status: 500, headers: NO_STORE }
    );
  }
}
