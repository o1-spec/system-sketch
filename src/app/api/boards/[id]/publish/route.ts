import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

function generatePublicSlug(): string {
  return randomBytes(9).toString("base64url");
}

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

  const { data, error } = await supabase.rpc("publish_board_snapshot", {
    p_board_id: id,
    p_slug: generatePublicSlug(),
  });

  if (error) {
    const status = error.message.includes("BOARD_NOT_FOUND") ? 404 : 500;
    return NextResponse.json(
      {
        error:
          status === 404
            ? "Board not found."
            : error.message || "Failed to publish snapshot.",
      },
      { status, headers: NO_STORE_HEADERS }
    );
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    return NextResponse.json(
      { error: "Failed to publish snapshot." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    {
      publicSlug: row.public_slug,
      publishedRevision: Number(row.published_revision),
      publishedAt: row.published_at,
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

  const { error } = await supabase.rpc("unpublish_board_snapshot", {
    p_board_id: id,
  });

  if (error) {
    return NextResponse.json(
      { error: error.message || "Failed to unpublish board." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json({ unpublished: true }, { headers: NO_STORE_HEADERS });
}
