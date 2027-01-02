import { NextResponse, type NextRequest } from "next/server";
import { isSameOriginRequest } from "@/lib/auth/csrf";
import { mapBoardRow, type BoardDbRow } from "@/lib/auth/mappers";
import { getServerAuthSession, isAppAuthConfigured } from "@/lib/auth/session";
import { parseBackupBundle } from "@/lib/backup-codec";
import { withTransaction } from "@/lib/db";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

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

  const rawText = await request.text();
  const parsed = parseBackupBundle(rawText);
  if (!parsed.ok) {
    return NextResponse.json(
      { error: parsed.message },
      { status: 400, headers: NO_STORE }
    );
  }

  try {
    const restored = await withTransaction(async (client) => {
      const inserted: BoardDbRow[] = [];
      for (const b of parsed.bundle.boards) {
        const { rows } = await client.query<BoardDbRow>(
          `insert into public.boards (owner_id, title, canvas_background, elements, steps, source_local_id)
           values ($1, $2, $3, $4::jsonb, $5::jsonb, null)
           returning *`,
          [
            session.user.id,
            `${b.title} (Restored)`.slice(0, 140),
            b.canvasBackground ?? "paper",
            JSON.stringify(b.elements),
            JSON.stringify(b.steps),
          ]
        );
        inserted.push(rows[0]);
      }
      return inserted.map(mapBoardRow);
    });

    return NextResponse.json(
      { restoredCount: restored.length, boards: restored },
      { status: 201, headers: NO_STORE }
    );
  } catch {
    return NextResponse.json(
      { error: "Failed to restore backup." },
      { status: 500, headers: NO_STORE }
    );
  }
}
