import { NextResponse, type NextRequest } from "next/server";
import { mapBoardRow, type BoardDbRow } from "@/lib/supabase/mappers";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

export async function GET(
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

  const { data, error } = await supabase
    .from("boards")
    .select("*")
    .eq("id", id)
    .eq("owner_id", user.id)
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: error.message },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
  if (!data) {
    return NextResponse.json(
      { error: "Board not found." },
      { status: 404, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    { board: mapBoardRow(data as BoardDbRow) },
    { headers: NO_STORE_HEADERS }
  );
}

export async function PATCH(
  request: NextRequest,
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

  let body: {
    expectedRevision?: number;
    title?: string;
    elements?: unknown[];
    steps?: unknown[];
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  // Title-only rename (used from My Boards) or full optimistic-concurrency draft save
  if (
    typeof body.title === "string" &&
    body.elements === undefined &&
    body.steps === undefined &&
    body.expectedRevision === undefined
  ) {
    const { data, error } = await supabase
      .from("boards")
      .update({
        title: body.title.trim().slice(0, 140) || "Untitled Board",
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("owner_id", user.id)
      .select("*")
      .maybeSingle();

    if (error) {
      return NextResponse.json(
        { error: error.message },
        { status: 500, headers: NO_STORE_HEADERS }
      );
    }
    if (!data) {
      return NextResponse.json(
        { error: "Board not found." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { board: mapBoardRow(data as BoardDbRow) },
      { headers: NO_STORE_HEADERS }
    );
  }

  if (
    typeof body.expectedRevision !== "number" ||
    !Array.isArray(body.elements) ||
    !Array.isArray(body.steps)
  ) {
    return NextResponse.json(
      { error: "expectedRevision, elements, and steps are required." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const { data: rpcRows, error: rpcError } = await supabase.rpc(
    "save_board_draft",
    {
      p_board_id: id,
      p_expected_revision: body.expectedRevision,
      p_title:
        typeof body.title === "string" && body.title.trim()
          ? body.title.trim().slice(0, 140)
          : "Untitled Board",
      p_elements: body.elements,
      p_steps: body.steps,
    }
  );

  if (rpcError) {
    return NextResponse.json(
      { error: rpcError.message },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }

  const updated = Array.isArray(rpcRows) ? rpcRows[0] : rpcRows;
  if (!updated) {
    // Distinguish 404 (not owned / deleted) vs 409 (revision conflict)
    const { data: current } = await supabase
      .from("boards")
      .select("id, revision, updated_at")
      .eq("id", id)
      .eq("owner_id", user.id)
      .maybeSingle();

    if (!current) {
      return NextResponse.json(
        { error: "Board not found." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        error: "conflict",
        serverRevision: Number(current.revision),
        serverUpdatedAt: current.updated_at,
      },
      { status: 409, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    {
      revision: Number(updated.revision),
      title: updated.title,
      publicSlug: updated.public_slug ?? null,
      publishedRevision:
        updated.published_revision !== null &&
        updated.published_revision !== undefined
          ? Number(updated.published_revision)
          : null,
      publishedAt: updated.published_at ?? null,
      updatedAt: updated.updated_at,
    },
    { headers: NO_STORE_HEADERS }
  );
}

export async function DELETE(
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

  const { error, count } = await supabase
    .from("boards")
    .delete({ count: "exact" })
    .eq("id", id)
    .eq("owner_id", user.id);

  if (error) {
    return NextResponse.json(
      { error: error.message },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
  if (count === 0) {
    return NextResponse.json(
      { error: "Board not found." },
      { status: 404, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json({ deleted: true }, { headers: NO_STORE_HEADERS });
}
