import { NextResponse, type NextRequest } from "next/server";
import { isSameOriginRequest } from "@/lib/auth/csrf";
import { getServerAuthSession, isAppAuthConfigured } from "@/lib/auth/session";
import { getBoardAccess } from "@/lib/boards/access";
import { getPool } from "@/lib/db";
import type {
  BoardCommentReply,
  BoardCommentThread,
} from "@/lib/board-comments-checkpoints";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface CommentRow {
  id: string;
  board_id: string;
  parent_id: string | null;
  target_type: "element" | "step";
  target_id: string;
  author_id: string;
  author_name: string;
  body: string;
  resolved: boolean;
  created_at: string | Date;
}

function toIso(v: string | Date): string {
  return v instanceof Date ? v.toISOString() : String(v);
}

function buildThreads(rows: CommentRow[]): BoardCommentThread[] {
  const repliesByParent = new Map<string, BoardCommentReply[]>();
  const roots: CommentRow[] = [];

  for (const r of rows) {
    if (r.parent_id) {
      const list = repliesByParent.get(r.parent_id) ?? [];
      list.push({
        id: r.id,
        parentId: r.parent_id,
        authorName: r.author_name || "Member",
        body: r.body,
        createdAt: toIso(r.created_at),
      });
      repliesByParent.set(r.parent_id, list);
    } else {
      roots.push(r);
    }
  }

  return roots.map((r) => ({
    id: r.id,
    targetType: r.target_type,
    targetId: r.target_id,
    authorName: r.author_name || "Member",
    body: r.body,
    resolved: Boolean(r.resolved),
    createdAt: toIso(r.created_at),
    replies: repliesByParent.get(r.id) ?? [],
  }));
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
    const { rows } = await pool.query<CommentRow>(
      `select id, board_id, parent_id, target_type, target_id,
              author_id, author_name, body, resolved, created_at
       from public.board_comments
       where board_id = $1
       order by created_at asc`,
      [id]
    );
    return NextResponse.json(
      { threads: buildThreads(rows) },
      { headers: NO_STORE }
    );
  } catch {
    return NextResponse.json(
      { threads: [], migrationRequired: true },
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

  let body: {
    parentId?: string;
    targetType?: "element" | "step";
    targetId?: string;
    body?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400, headers: NO_STORE }
    );
  }

  const text = typeof body.body === "string" ? body.body.trim().slice(0, 1200) : "";
  if (!text) {
    return NextResponse.json(
      { error: "Comment body is required." },
      { status: 400, headers: NO_STORE }
    );
  }

  const authorName =
    session.user.displayName?.trim() || session.user.email || "Member";

  let parentId: string | null = null;
  let targetType: "element" | "step" = "element";
  let targetId = "";

  if (typeof body.parentId === "string" && UUID_RE.test(body.parentId)) {
    const parentRes = await pool.query<{
      id: string;
      target_type: "element" | "step";
      target_id: string;
    }>(
      `select id, target_type, target_id
       from public.board_comments
       where id = $1 and board_id = $2 and parent_id is null
       limit 1`,
      [body.parentId, id]
    );
    if (!parentRes.rows[0]) {
      return NextResponse.json(
        { error: "Parent comment thread not found." },
        { status: 404, headers: NO_STORE }
      );
    }
    parentId = parentRes.rows[0].id;
    targetType = parentRes.rows[0].target_type;
    targetId = parentRes.rows[0].target_id;
  } else {
    if (
      (body.targetType !== "element" && body.targetType !== "step") ||
      typeof body.targetId !== "string" ||
      !body.targetId.trim()
    ) {
      return NextResponse.json(
        { error: "targetType and targetId are required." },
        { status: 400, headers: NO_STORE }
      );
    }
    targetType = body.targetType;
    targetId = body.targetId.trim().slice(0, 120);
  }

  try {
    await pool.query(
      `insert into public.board_comments
         (board_id, parent_id, target_type, target_id, author_id, author_name, body)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [id, parentId, targetType, targetId, session.user.id, authorName, text]
    );

    const { rows } = await pool.query<CommentRow>(
      `select id, board_id, parent_id, target_type, target_id,
              author_id, author_name, body, resolved, created_at
       from public.board_comments
       where board_id = $1
       order by created_at asc`,
      [id]
    );
    return NextResponse.json(
      { threads: buildThreads(rows) },
      { status: 201, headers: NO_STORE }
    );
  } catch {
    return NextResponse.json(
      { error: "Could not save comment. Ensure the latest database migration has been applied." },
      { status: 500, headers: NO_STORE }
    );
  }
}
