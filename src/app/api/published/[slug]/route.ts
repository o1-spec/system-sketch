import { NextResponse, type NextRequest } from "next/server";
import {
  mapPublishedRow,
  type PublishedBoardDbRow,
} from "@/lib/auth/mappers";
import { getPool, isDatabaseConfigured } from "@/lib/db";

const NO_STORE = {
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
      { status: 404, headers: NO_STORE }
    );
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "Database is not configured." },
      { status: 503, headers: NO_STORE }
    );
  }

  const pool = getPool();
  if (!pool) {
    return NextResponse.json(
      { error: "Database is not configured." },
      { status: 503, headers: NO_STORE }
    );
  }

  const { rows } = await pool.query<PublishedBoardDbRow>(
    `select slug, title, canvas_background, elements, steps, published_revision, published_at, updated_at
     from public.published_boards
     where slug = $1
     limit 1`,
    [slug]
  );

  if (!rows[0]) {
    return NextResponse.json(
      { error: "This board is not published or is no longer available." },
      { status: 404, headers: NO_STORE }
    );
  }

  return NextResponse.json(
    { snapshot: mapPublishedRow(rows[0]) },
    { headers: NO_STORE }
  );
}
