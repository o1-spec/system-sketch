import { NextResponse, type NextRequest } from "next/server";
import { mapBoardRow, type BoardDbRow } from "@/lib/supabase/mappers";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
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

  const { data: source, error: fetchError } = await supabase
    .from("boards")
    .select("*")
    .eq("id", id)
    .eq("owner_id", user.id)
    .maybeSingle();

  if (fetchError) {
    return NextResponse.json(
      { error: fetchError.message },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
  if (!source) {
    return NextResponse.json(
      { error: "Board not found." },
      { status: 404, headers: NO_STORE_HEADERS }
    );
  }

  const { data: copy, error: insertError } = await supabase
    .from("boards")
    .insert({
      owner_id: user.id,
      title: `${source.title} (Copy)`.slice(0, 140),
      elements: source.elements,
      steps: source.steps,
      source_local_id: null,
    })
    .select("*")
    .single();

  if (insertError || !copy) {
    return NextResponse.json(
      { error: insertError?.message ?? "Failed to duplicate board." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    { board: mapBoardRow(copy as BoardDbRow) },
    { status: 201, headers: NO_STORE_HEADERS }
  );
}
