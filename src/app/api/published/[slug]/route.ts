import { NextResponse, type NextRequest } from "next/server";
import {
  mapPublishedRow,
  type PublishedBoardDbRow,
} from "@/lib/supabase/mappers";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
};

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  if (!slug || slug.length > 64) {
    return NextResponse.json(
      { error: "Published board not found." },
      { status: 404, headers: NO_STORE_HEADERS }
    );
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  const { data, error } = await supabase
    .from("published_boards")
    .select(
      "slug, title, elements, steps, published_revision, published_at, updated_at"
    )
    .eq("slug", slug)
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: error.message },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }

  if (!data) {
    return NextResponse.json(
      { error: "This board is not published or is no longer available." },
      { status: 404, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    { snapshot: mapPublishedRow(data as PublishedBoardDbRow) },
    { headers: NO_STORE_HEADERS }
  );
}
