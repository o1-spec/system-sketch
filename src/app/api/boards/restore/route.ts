import { NextResponse, type NextRequest } from "next/server";
import { parseBackupBundle } from "@/lib/backup-codec";
import { mapBoardRow, type BoardDbRow } from "@/lib/supabase/mappers";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

/**
 * Safely restores boards from a validated `.systemsketch-backup.json` bundle
 * as new independent cloud boards without overwriting existing boards.
 */
export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  const rawText = await request.text();
  const parsed = parseBackupBundle(rawText);
  if (!parsed.ok) {
    return NextResponse.json(
      { error: parsed.message },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const rowsToInsert = parsed.bundle.boards.map((b) => ({
    owner_id: user.id,
    title: `${b.title} (Restored)`.slice(0, 140),
    elements: b.elements,
    steps: b.steps,
    source_local_id: null,
  }));

  const { data, error } = await supabase
    .from("boards")
    .insert(rowsToInsert)
    .select("*");

  if (error) {
    return NextResponse.json(
      { error: error.message || "Failed to restore backup." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }

  const restored = ((data ?? []) as BoardDbRow[]).map(mapBoardRow);
  return NextResponse.json(
    { restoredCount: restored.length, boards: restored },
    { status: 201, headers: NO_STORE_HEADERS }
  );
}
