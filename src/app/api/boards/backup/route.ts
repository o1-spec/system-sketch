import { NextResponse } from "next/server";
import { buildBackupBundle } from "@/lib/backup-codec";
import { mapBoardRow, type BoardDbRow } from "@/lib/supabase/mappers";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

export async function GET() {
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

  const { data, error } = await supabase
    .from("boards")
    .select("*")
    .eq("owner_id", user.id)
    .order("updated_at", { ascending: false });

  if (error) {
    return NextResponse.json(
      { error: error.message },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }

  const boards = ((data ?? []) as BoardDbRow[]).map(mapBoardRow);
  const bundle = buildBackupBundle(
    boards.map((b) => ({
      title: b.title,
      elements: b.elements,
      steps: b.steps,
    }))
  );

  return new NextResponse(JSON.stringify(bundle, null, 2), {
    status: 200,
    headers: {
      ...NO_STORE_HEADERS,
      "Content-Type": "application/json",
      "Content-Disposition":
        'attachment; filename="system-sketch-cloud-backup.systemsketch-backup.json"',
    },
  });
}
