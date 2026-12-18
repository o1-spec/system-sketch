import { NextResponse } from "next/server";
import {
  getServerAuthSession,
  isAppAuthConfigured,
} from "@/lib/auth/session";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

export async function GET() {
  const configured = isAppAuthConfigured();
  if (!configured) {
    return NextResponse.json(
      { configured: false, user: null },
      { headers: NO_STORE }
    );
  }

  const session = await getServerAuthSession();
  return NextResponse.json(
    {
      configured: true,
      user: session ? session.user : null,
    },
    { headers: NO_STORE }
  );
}
