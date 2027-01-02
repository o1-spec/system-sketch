import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { isSameOriginRequest } from "@/lib/auth/csrf";
import type { BoardDbRow } from "@/lib/auth/mappers";
import { getServerAuthSession, isAppAuthConfigured } from "@/lib/auth/session";
import { withTransaction } from "@/lib/db";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function generatePublicSlug(): string {
  return randomBytes(9).toString("base64url");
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

  try {
    const result = await withTransaction(async (client) => {
      const { rows } = await client.query<BoardDbRow>(
        `select * from public.boards
         where id = $1 and owner_id = $2
         for update`,
        [id, session.user.id]
      );

      const board = rows[0];
      if (!board) {
        return null;
      }

      const slug = board.public_slug || generatePublicSlug();
      const nowIso = new Date().toISOString();
      const publishedAt = board.published_at
        ? board.published_at instanceof Date
          ? board.published_at.toISOString()
          : String(board.published_at)
        : nowIso;

      await client.query(
        `insert into public.published_boards (
           slug, board_id, owner_id, title, canvas_background, elements, steps, published_revision, published_at, updated_at
         )
         values ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9, $10)
         on conflict (board_id) do update
         set title = excluded.title,
             canvas_background = excluded.canvas_background,
             elements = excluded.elements,
             steps = excluded.steps,
             published_revision = excluded.published_revision,
             updated_at = excluded.updated_at`,
        [
          slug,
          board.id,
          board.owner_id,
          board.title,
          board.canvas_background ?? "paper",
          JSON.stringify(board.elements ?? []),
          JSON.stringify(board.steps ?? []),
          board.revision,
          publishedAt,
          nowIso,
        ]
      );

      await client.query(
        `update public.boards
         set public_slug = $1,
             published_revision = $2,
             published_at = $3
         where id = $4 and owner_id = $5`,
        [slug, board.revision, publishedAt, board.id, session.user.id]
      );

      return {
        publicSlug: slug,
        publishedRevision: Number(board.revision),
        publishedAt,
      };
    });

    if (!result) {
      return NextResponse.json(
        { error: "Board not found." },
        { status: 404, headers: NO_STORE }
      );
    }

    return NextResponse.json(result, { headers: NO_STORE });
  } catch {
    return NextResponse.json(
      { error: "Failed to publish snapshot." },
      { status: 500, headers: NO_STORE }
    );
  }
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

  try {
    const found = await withTransaction(async (client) => {
      const check = await client.query<{ id: string }>(
        `select id from public.boards where id = $1 and owner_id = $2 for update`,
        [id, session.user.id]
      );
      if (!check.rows[0]) return false;

      await client.query(
        `delete from public.published_boards where board_id = $1 and owner_id = $2`,
        [id, session.user.id]
      );

      await client.query(
        `update public.boards
         set published_revision = null, published_at = null
         where id = $1 and owner_id = $2`,
        [id, session.user.id]
      );

      return true;
    });

    if (!found) {
      return NextResponse.json(
        { error: "Board not found." },
        { status: 404, headers: NO_STORE }
      );
    }

    return NextResponse.json({ unpublished: true }, { headers: NO_STORE });
  } catch {
    return NextResponse.json(
      { error: "Failed to unpublish board." },
      { status: 500, headers: NO_STORE }
    );
  }
}
