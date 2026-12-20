import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { isSameOriginRequest } from "@/lib/auth/csrf";
import { getServerAuthSession, isAppAuthConfigured } from "@/lib/auth/session";
import { getBoardAccess } from "@/lib/boards/access";
import { getPool } from "@/lib/db";
import type { BoardCollaborator } from "@/types/cloud";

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

  const { rows } = await pool.query<{
    user_id: string;
    email: string;
    display_name: string | null;
    role: string;
    created_at: string | Date;
  }>(
    `select bc.user_id, u.email, u.display_name, bc.role, bc.created_at
     from public.board_collaborators bc
     join public.app_users u on u.id = bc.user_id
     where bc.board_id = $1
     order by bc.created_at asc`,
    [id]
  );

  const collaborators: BoardCollaborator[] = rows.map((r) => ({
    userId: r.user_id,
    email: r.email,
    displayName: r.display_name?.trim() || r.email.split("@")[0] || "Collaborator",
    role: r.role === "viewer" ? "viewer" : "editor",
    createdAt:
      r.created_at instanceof Date
        ? r.created_at.toISOString()
        : String(r.created_at),
  }));

  return NextResponse.json(
    {
      isOwner: access.role === "owner",
      accessRole: access.role,
      inviteToken:
        access.role === "owner" ? access.row.collab_invite_token ?? null : null,
      inviteRole:
        access.row.collab_invite_role === "viewer" ? "viewer" : "editor",
      collaborators,
    },
    { headers: NO_STORE }
  );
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
  if (access.role !== "owner") {
    return NextResponse.json(
      { error: "Only the board owner can manage collaborators." },
      { status: 403, headers: NO_STORE }
    );
  }

  let body: {
    action?: "create-link" | "revoke-link" | "invite-email";
    email?: string;
    role?: "editor" | "viewer";
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400, headers: NO_STORE }
    );
  }

  const role: "editor" | "viewer" =
    body.role === "viewer" ? "viewer" : "editor";

  if (body.action === "revoke-link") {
    await pool.query(
      `update public.boards
       set collab_invite_token = null
       where id = $1 and owner_id = $2`,
      [id, session.user.id]
    );
    return NextResponse.json(
      { inviteToken: null, inviteRole: role },
      { headers: NO_STORE }
    );
  }

  if (body.action === "create-link") {
    const token = randomBytes(16).toString("base64url");
    await pool.query(
      `update public.boards
       set collab_invite_token = $1,
           collab_invite_role = $2
       where id = $3 and owner_id = $4`,
      [token, role, id, session.user.id]
    );
    return NextResponse.json(
      { inviteToken: token, inviteRole: role },
      { headers: NO_STORE }
    );
  }

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!email || !email.includes("@")) {
    return NextResponse.json(
      { error: "Please enter a valid email address." },
      { status: 400, headers: NO_STORE }
    );
  }

  const userRes = await pool.query<{
    id: string;
    email: string;
    display_name: string | null;
  }>(
    `select id, email, display_name
     from public.app_users
     where lower(email) = $1
     limit 1`,
    [email]
  );

  const targetUser = userRes.rows[0];
  if (!targetUser) {
    return NextResponse.json(
      {
        error:
          "No System Sketch account found for that email yet. Share the Invite link instead so they can sign up and join.",
      },
      { status: 404, headers: NO_STORE }
    );
  }

  if (targetUser.id === session.user.id) {
    return NextResponse.json(
      { error: "You already own this board." },
      { status: 400, headers: NO_STORE }
    );
  }

  await pool.query(
    `insert into public.board_collaborators (board_id, user_id, role, added_by)
     values ($1, $2, $3, $4)
     on conflict (board_id, user_id)
     do update set role = excluded.role`,
    [id, targetUser.id, role, session.user.id]
  );

  return NextResponse.json(
    {
      collaborator: {
        userId: targetUser.id,
        email: targetUser.email,
        displayName:
          targetUser.display_name?.trim() ||
          targetUser.email.split("@")[0] ||
          "Collaborator",
        role,
        createdAt: new Date().toISOString(),
      },
    },
    { status: 201, headers: NO_STORE }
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
  if (!access || access.role !== "owner") {
    return NextResponse.json(
      { error: "Only the board owner can remove collaborators." },
      { status: 403, headers: NO_STORE }
    );
  }

  let body: { userId?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400, headers: NO_STORE }
    );
  }

  if (!body.userId || !UUID_RE.test(body.userId)) {
    return NextResponse.json(
      { error: "Valid userId is required." },
      { status: 400, headers: NO_STORE }
    );
  }

  await pool.query(
    `delete from public.board_collaborators
     where board_id = $1 and user_id = $2`,
    [id, body.userId]
  );

  return NextResponse.json({ removed: true }, { headers: NO_STORE });
}
