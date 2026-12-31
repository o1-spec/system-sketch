import { NextResponse, type NextRequest } from "next/server";
import { isSameOriginRequest } from "@/lib/auth/csrf";
import { getServerAuthSession, isAppAuthConfigured } from "@/lib/auth/session";
import { getBoardAccess } from "@/lib/boards/access";
import { getPool } from "@/lib/db";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string; commentId: string }> }
) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      { error: "Cross-origin requests are not allowed." },
      { status: 403, headers: NO_STORE }
    );
  }
  const { id, commentId } = await context.params;
  if (!UUID_RE.test(id) || !UUID_RE.test(commentId)) {
    return NextResponse.json(
      { error: "Not found." },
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

  let body: { resolved?: boolean };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400, headers: NO_STORE }
    );
  }
  if (typeof body.resolved !== "boolean") {
    return NextResponse.json(
      { error: "resolved boolean is required." },
      { status: 400, headers: NO_STORE }
    );
  }

  const { rows } = await pool.query<{ id: string; resolved: boolean }>(
    `update public.board_comments
     set resolved = $1, updated_at = now()
     where id = $2 and board_id = $3 and parent_id is null
     returning id, resolved`,
    [body.resolved, commentId, id]
  );

  if (!rows[0]) {
    return NextResponse.json(
      { error: "Comment thread not found." },
      { status: 404, headers: NO_STORE }
    );
  }

  return NextResponse.json(
    { id: rows[0].id, resolved: rows[0].resolved },
    { headers: NO_STORE }
  );
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string; commentId: string }> }
) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      { error: "Cross-origin requests are not allowed." },
      { status: 403, headers: NO_STORE }
    );
  }
  const { id, commentId } = await context.params;
  if (!UUID_RE.test(id) || !UUID_RE.test(commentId)) {
    return NextResponse.json(
      { error: "Not found." },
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

  const result =
    access.role === "owner" || access.role === "editor"
      ? await pool.query(
          `delete from public.board_comments where id = $1 and board_id = $2`,
          [commentId, id]
        )
      : await pool.query(
          `delete from public.board_comments
           where id = $1 and board_id = $2 and author_id = $3`,
          [commentId, id, session.user.id]
        );

  if (!result.rowCount) {
    return NextResponse.json(
      { error: "Comment not found." },
      { status: 404, headers: NO_STORE }
    );
  }

  return NextResponse.json({ deleted: true }, { headers: NO_STORE });
}
