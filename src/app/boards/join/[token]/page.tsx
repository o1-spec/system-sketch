"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";

function JoinBoardContent() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const token = params.token;

  const [status, setStatus] = useState<"joining" | "auth-required" | "error">(
    "joining"
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    let active = true;

    fetch(`/api/boards/join/${encodeURIComponent(token)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
    })
      .then(async (res) => {
        if (!active) return;
        if (res.status === 401) {
          setStatus("auth-required");
          return;
        }
        const data = (await res.json().catch(() => ({}))) as {
          boardId?: string;
          error?: string;
        };
        if (!res.ok || !data.boardId) {
          setStatus("error");
          setErrorMsg(data.error || "This invite link is no longer valid.");
          return;
        }
        router.replace(`/editor/cloud/${data.boardId}`);
      })
      .catch(() => {
        if (!active) return;
        setStatus("error");
        setErrorMsg("Network error while joining the shared board.");
      });

    return () => {
      active = false;
    };
  }, [token, router]);

  const nextParam = encodeURIComponent(`/boards/join/${token}`);

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-paper px-6 text-center text-ink">
      <div className="w-full max-w-md rounded-lg border border-rule-strong bg-sheet p-6 shadow-xs">
        {status === "joining" && (
          <>
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-cobalt">
              Shared Board Invite
            </p>
            <h1 className="mt-2 font-display text-xl font-semibold">
              Joining collaborative board…
            </h1>
            <p className="mt-2 text-xs text-ink-muted">
              Verifying your invite link and opening the editor.
            </p>
          </>
        )}

        {status === "auth-required" && (
          <>
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-cobalt">
              Collaboration Invite
            </p>
            <h1 className="mt-2 font-display text-xl font-semibold">
              Sign in to join this board
            </h1>
            <p className="mt-2 text-xs leading-relaxed text-ink-muted">
              You were invited to collaborate on a System Sketch board. Sign in or create a free account to open it.
            </p>
            <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-center">
              <Link
                href={`/auth/sign-in?next=${nextParam}`}
                className="inline-flex h-10 items-center justify-center rounded-md bg-ink px-4 text-xs font-medium text-sheet hover:bg-cobalt"
              >
                Sign in
              </Link>
              <Link
                href={`/auth/sign-up?next=${nextParam}`}
                className="inline-flex h-10 items-center justify-center rounded-md border border-rule-strong bg-paper px-4 text-xs font-medium text-ink hover:border-cobalt hover:text-cobalt"
              >
                Create account
              </Link>
            </div>
          </>
        )}

        {status === "error" && (
          <>
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-red-600">
              Invite Unavailable
            </p>
            <h1 className="mt-2 font-display text-xl font-semibold">
              Could not join board
            </h1>
            <p className="mt-2 text-xs text-ink-muted">{errorMsg}</p>
            <Link
              href="/boards"
              className="mt-5 inline-flex h-9 items-center justify-center rounded-md bg-cobalt px-4 text-xs font-medium text-white hover:bg-cobalt/90"
            >
              Go to My Boards
            </Link>
          </>
        )}
      </div>
    </div>
  );
}

export default function JoinBoardPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center bg-paper font-mono text-xs text-ink-subtle">
          Loading invite…
        </div>
      }
    >
      <JoinBoardContent />
    </Suspense>
  );
}
