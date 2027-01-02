import { NextResponse } from "next/server";
import { mapBoardRow, type BoardDbRow } from "@/lib/auth/mappers";
import { getServerAuthSession, isAppAuthConfigured } from "@/lib/auth/session";
import { buildBackupBundle } from "@/lib/backup-codec";
import { getPool } from "@/lib/db";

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

  const { rows } = await pool.query<BoardDbRow>(
    `select * from public.boards
     where owner_id = $1
     order by updated_at desc`,
    [session.user.id]
  );

  const boards = rows.map(mapBoardRow);
  const bundle = buildBackupBundle(
    boards.map((b) => ({
      title: b.title,
      canvasBackground: b.canvasBackground,
      elements: b.elements,
      steps: b.steps,
    }))
  );

  return new NextResponse(JSON.stringify(bundle, null, 2), {
    status: 200,
    headers: {
      ...NO_STORE,
      "Content-Type": "application/json",
      "Content-Disposition":
        'attachment; filename="system-sketch-cloud-backup.systemsketch-backup.json"',
    },
  });
}
