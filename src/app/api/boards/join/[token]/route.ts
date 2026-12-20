import { NextResponse, type NextRequest } from "next/server";
import { isSameOriginRequest } from "@/lib/auth/csrf";
import { getServerAuthSession, isAppAuthConfigured } from "@/lib/auth/session";
import { getPool } from "@/lib/db";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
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
      { error: "Please sign in to join this shared board." },
      { status: 401, headers: NO_STORE }
    );
  }

  const { token } = await context.params;
  if (!token || token.length < 10 || token.length > 128) {
    return NextResponse.json(
      { error: "Invalid or expired invite link." },
      { status: 404, headers: NO_STORE }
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
    owner_id: string;
    title: string;
    collab_invite_role: string;
  }>(
    `select id, owner_id, title, collab_invite_role
     from public.boards
     where collab_invite_token = $1
     limit 1`,
    [token]
  );

  const board = rows[0];
  if (!board) {
    return NextResponse.json(
      { error: "This invite link is no longer active or has been revoked." },
      { status: 404, headers: NO_STORE }
    );
  }

  if (board.owner_id === session.user.id) {
    return NextResponse.json(
      { boardId: board.id, title: board.title, role: "owner" },
      { headers: NO_STORE }
    );
  }

  const role = board.collab_invite_role === "viewer" ? "viewer" : "editor";
  await pool.query(
    `insert into public.board_collaborators (board_id, user_id, role, added_by)
     values ($1, $2, $3, $4)
     on conflict (board_id, user_id)
     do update set role = case
       when public.board_collaborators.role = 'editor' then 'editor'
       else excluded.role
     end`,
    [board.id, session.user.id, role, board.owner_id]
  );

  return NextResponse.json(
    { boardId: board.id, title: board.title, role },
    { headers: NO_STORE }
  );
}
