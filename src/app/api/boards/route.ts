import { NextResponse, type NextRequest } from "next/server";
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
  return NextResponse.json({ boards }, { headers: NO_STORE_HEADERS });
}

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

  let body: {
    title?: string;
    elements?: unknown[];
    steps?: unknown[];
    sourceLocalId?: string | null;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const title =
    typeof body.title === "string" && body.title.trim()
      ? body.title.trim().slice(0, 140)
      : "Untitled Board";
  const elements = Array.isArray(body.elements) ? body.elements : [];
  const steps = Array.isArray(body.steps) ? body.steps : [];
  const sourceLocalId =
    typeof body.sourceLocalId === "string" && body.sourceLocalId.trim()
      ? body.sourceLocalId.trim()
      : null;

  // Idempotent local-board import: reuse existing cloud board if already imported
  if (sourceLocalId) {
    const { data: existing } = await supabase
      .from("boards")
      .select("*")
      .eq("owner_id", user.id)
      .eq("source_local_id", sourceLocalId)
      .maybeSingle();

    if (existing) {
      return NextResponse.json(
        { board: mapBoardRow(existing as BoardDbRow), reused: true },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }
  }

  const { data, error } = await supabase
    .from("boards")
    .insert({
      owner_id: user.id,
      title,
      elements,
      steps,
      source_local_id: sourceLocalId,
    })
    .select("*")
    .single();

  // Handle race condition on unique (owner_id, source_local_id)
  if (error && error.code === "23505" && sourceLocalId) {
    const { data: existing } = await supabase
      .from("boards")
      .select("*")
      .eq("owner_id", user.id)
      .eq("source_local_id", sourceLocalId)
      .maybeSingle();
    if (existing) {
      return NextResponse.json(
        { board: mapBoardRow(existing as BoardDbRow), reused: true },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }
  }

  if (error || !data) {
    return NextResponse.json(
      { error: error?.message ?? "Failed to create board." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    { board: mapBoardRow(data as BoardDbRow), reused: false },
    { status: 201, headers: NO_STORE_HEADERS }
  );
}
