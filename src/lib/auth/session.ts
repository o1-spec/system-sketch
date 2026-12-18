import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import type { AccountProfile } from "@/lib/auth-user";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import {
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
  clearSessionCookie,
  isJwtConfigured,
  setSessionCookie,
  signSessionToken,
  verifySessionToken,
} from "./jwt";

export interface AuthenticatedContext {
  user: AccountProfile;
  sessionId: string;
}

export function isAppAuthConfigured(): boolean {
  return isDatabaseConfigured() && isJwtConfigured();
}

export function sanitizeNextPath(raw: string | null | undefined): string {
  if (!raw) return "/boards";
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return "/boards";
  }
  return trimmed;
}

export async function createAuthSession(
  userId: string,
  response: NextResponse
): Promise<string> {
  const pool = getPool();
  if (!pool) {
    throw new Error("DATABASE_NOT_CONFIGURED");
  }

  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000);
  const { rows } = await pool.query<{ id: string }>(
    `insert into public.auth_sessions (user_id, expires_at)
     values ($1, $2)
     returning id`,
    [userId, expiresAt.toISOString()]
  );

  const sessionId = rows[0].id;
  const token = await signSessionToken({ sub: userId, sid: sessionId });
  setSessionCookie(response, token);
  return sessionId;
}

export async function getServerAuthSession(): Promise<AuthenticatedContext | null> {
  if (!isAppAuthConfigured()) return null;

  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const verified = await verifySessionToken(token);
  if (!verified) return null;

  const pool = getPool();
  if (!pool) return null;

  const { rows } = await pool.query<{
    session_id: string;
    user_id: string;
    email: string;
    display_name: string;
  }>(
    `select
       s.id as session_id,
       u.id as user_id,
       u.email,
       u.display_name
     from public.auth_sessions s
     join public.app_users u on u.id = s.user_id
     where s.id = $1
       and s.user_id = $2
       and s.revoked_at is null
       and s.expires_at > now()
     limit 1`,
    [verified.sid, verified.sub]
  );

  const row = rows[0];
  if (!row) return null;

  return {
    sessionId: row.session_id,
    user: {
      id: row.user_id,
      email: row.email,
      displayName: row.display_name ?? "",
    },
  };
}

export async function revokeCurrentSession(
  sessionId: string,
  response: NextResponse
): Promise<void> {
  const pool = getPool();
  if (pool) {
    await pool.query(
      `update public.auth_sessions
       set revoked_at = now()
       where id = $1 and revoked_at is null`,
      [sessionId]
    );
  }
  clearSessionCookie(response);
}

export async function revokeOtherSessions(
  userId: string,
  keepSessionId: string
): Promise<void> {
  const pool = getPool();
  if (!pool) return;
  await pool.query(
    `update public.auth_sessions
     set revoked_at = now()
     where user_id = $1
       and id <> $2
       and revoked_at is null`,
    [userId, keepSessionId]
  );
}
