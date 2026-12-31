import { NextResponse, type NextRequest } from "next/server";
import { isSameOriginRequest } from "@/lib/auth/csrf";
import { getServerAuthSession, isAppAuthConfigured } from "@/lib/auth/session";
import { getBoardAccess } from "@/lib/boards/access";
import { getPool } from "@/lib/db";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string; checkpointId: string }> }
) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json(
      { error: "Cross-origin requests are not allowed." },
      { status: 403, headers: NO_STORE }
    );
  }
  const { id, checkpointId } = await context.params;
  if (!UUID_RE.test(id) || !UUID_RE.test(checkpointId)) {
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
  if (access.role === "viewer") {
    return NextResponse.json(
      { error: "View-only members cannot delete checkpoints." },
      { status: 403, headers: NO_STORE }
    );
  }

  const result = await pool.query(
    `delete from public.board_checkpoints where id = $1 and board_id = $2`,
    [checkpointId, id]
  );

  if (!result.rowCount) {
    return NextResponse.json(
      { error: "Checkpoint not found." },
      { status: 404, headers: NO_STORE }
    );
  }

  return NextResponse.json({ deleted: true }, { headers: NO_STORE });
}
