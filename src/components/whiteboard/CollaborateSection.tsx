"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { BoardAccessRole, BoardCollaborator } from "@/types/cloud";

interface CollaborateSectionProps {
  boardId: string;
  onToast?: (message: string) => void;
}

export function CollaborateSection({
  boardId,
  onToast,
}: CollaborateSectionProps) {
  const [loading, setLoading] = useState(true);
  const [isOwner, setIsOwner] = useState(false);
  const [accessRole, setAccessRole] = useState<BoardAccessRole>("owner");
  const [inviteToken, setInviteToken] = useState<string | null>(null);
  const [inviteRole, setInviteRole] = useState<"editor" | "viewer">("editor");
  const [collaborators, setCollaborators] = useState<BoardCollaborator[]>([]);

  const [emailInput, setEmailInput] = useState("");
  const [emailRole, setEmailRole] = useState<"editor" | "viewer">("editor");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(`/api/boards/${encodeURIComponent(boardId)}/collaborators`, {
      cache: "no-store",
    })
      .then(async (res) => {
        if (!active || !res.ok) return;
        const data = (await res.json()) as {
          isOwner: boolean;
          accessRole: BoardAccessRole;
          inviteToken: string | null;
          inviteRole: "editor" | "viewer";
          collaborators: BoardCollaborator[];
        };
        if (!active) return;
        setIsOwner(data.isOwner);
        setAccessRole(data.accessRole);
        setInviteToken(data.inviteToken);
        setInviteRole(data.inviteRole);
        setCollaborators(data.collaborators);
      })
      .catch(() => {
        if (active) setErrorMsg("Could not load collaborator settings.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [boardId]);

  const inviteUrl =
    inviteToken && typeof window !== "undefined"
      ? `${window.location.origin}/boards/join/${inviteToken}`
      : "";

  async function handleCreateLink(role: "editor" | "viewer") {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/boards/${encodeURIComponent(boardId)}/collaborators`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "create-link", role }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        inviteToken?: string | null;
        inviteRole?: "editor" | "viewer";
        error?: string;
      };
      if (!res.ok) {
        setErrorMsg(data.error || "Could not create invite link.");
        return;
      }
      setInviteToken(data.inviteToken ?? null);
      setInviteRole(data.inviteRole ?? role);
      onToast?.("Collaboration invite link ready");
    } catch {
      setErrorMsg("Network error while creating invite link.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRevokeLink() {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/boards/${encodeURIComponent(boardId)}/collaborators`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "revoke-link" }),
        }
      );
      if (res.ok) {
        setInviteToken(null);
        onToast?.("Invite link revoked");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleCopyInvite() {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedInvite(true);
      onToast?.("Invite link copied");
      window.setTimeout(() => setCopiedInvite(false), 1800);
    } catch {}
  }

  async function handleInviteEmail(e: FormEvent) {
    e.preventDefault();
    if (!emailInput.trim() || busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/boards/${encodeURIComponent(boardId)}/collaborators`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "invite-email",
            email: emailInput.trim(),
            role: emailRole,
          }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        collaborator?: BoardCollaborator;
        error?: string;
      };
      if (!res.ok || !data.collaborator) {
        setErrorMsg(data.error || "Could not invite collaborator.");
        return;
      }
      const added = data.collaborator;
      setCollaborators((prev) => [
        ...prev.filter((c) => c.userId !== added.userId),
        added,
      ]);
      setEmailInput("");
      onToast?.(`Invited ${added.displayName} (${added.role})`);
    } catch {
      setErrorMsg("Network error while inviting collaborator.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveCollaborator(userId: string) {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/boards/${encodeURIComponent(boardId)}/collaborators`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId }),
        }
      );
      if (res.ok) {
        setCollaborators((prev) => prev.filter((c) => c.userId !== userId));
        onToast?.("Collaborator removed");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-4 rounded-sm border border-rule-strong bg-sheet p-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="font-mono text-[10px] font-medium tracking-[0.1em] text-cobalt uppercase">
            Collaborate
          </p>
          <p className="mt-0.5 text-xs text-ink-muted">
            {isOwner
              ? "Invite teammates to edit this live board together."
              : `You have ${accessRole} access on this shared board.`}
          </p>
        </div>
        <span className="rounded border border-rule bg-paper px-2 py-0.5 font-mono text-[10px] text-ink-subtle">
          {collaborators.length + 1} member{collaborators.length === 0 ? "" : "s"}
        </span>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="mt-3 rounded-sm border border-red-200 bg-red-50 px-2.5 py-2 text-[11.5px] text-red-800"
        >
          {errorMsg}
        </div>
      )}

      {loading ? (
        <p className="mt-3 font-mono text-[11px] text-ink-subtle">
          Loading collaborators…
        </p>
      ) : (
        <div className="mt-3 space-y-3">
          {isOwner && (
            <>
              <div className="rounded-sm border border-rule bg-paper/75 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-ink">
                    Shareable invite link
                  </span>
                  <select
                    aria-label="Invite link permission"
                    value={inviteRole}
                    disabled={busy}
                    onChange={(e) => {
                      const next = e.target.value as "editor" | "viewer";
                      setInviteRole(next);
                      if (inviteToken) {
                        void handleCreateLink(next);
                      }
                    }}
                    className="rounded border border-rule bg-sheet px-2 py-0.5 font-mono text-[10.5px] text-ink"
                  >
                    <option value="editor">Can edit</option>
                    <option value="viewer">Can view</option>
                  </select>
                </div>

                {inviteToken ? (
                  <div className="mt-2 space-y-2">
                    <div className="truncate rounded border border-rule bg-sheet px-2 py-1.5 font-mono text-[10.5px] text-ink-muted">
                      {inviteUrl}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleCopyInvite}
                        className="cursor-pointer rounded-sm bg-cobalt px-3 py-1.5 text-xs font-medium text-white hover:bg-cobalt-deep"
                      >
                        {copiedInvite ? "Copied ✓" : "Copy invite link"}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleRevokeLink}
                        className="cursor-pointer rounded-sm border border-rule-strong bg-sheet px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:border-red-300 hover:text-red-700"
                      >
                        Revoke link
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleCreateLink(inviteRole)}
                    className="mt-2 inline-flex cursor-pointer items-center rounded-sm border border-cobalt/40 bg-cobalt-tint px-3 py-1.5 text-xs font-medium text-cobalt hover:bg-cobalt hover:text-white"
                  >
                    Create invite link
                  </button>
                )}
              </div>

              <form onSubmit={handleInviteEmail} className="flex flex-wrap gap-1.5">
                <input
                  type="email"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="Teammate's account email"
                  aria-label="Teammate email"
                  className="h-9 min-w-[160px] flex-1 rounded-sm border border-rule-strong bg-paper px-2.5 text-base text-ink placeholder:text-ink-subtle focus:border-cobalt focus:outline-none sm:text-xs"
                />
                <select
                  aria-label="Collaborator role"
                  value={emailRole}
                  onChange={(e) =>
                    setEmailRole(e.target.value as "editor" | "viewer")
                  }
                  className="h-9 rounded-sm border border-rule-strong bg-paper px-2 text-xs text-ink"
                >
                  <option value="editor">Editor</option>
                  <option value="viewer">Viewer</option>
                </select>
                <button
                  type="submit"
                  disabled={busy || !emailInput.trim()}
                  className="h-9 cursor-pointer rounded-sm bg-ink px-3 text-xs font-medium text-sheet hover:bg-cobalt disabled:opacity-45"
                >
                  Invite
                </button>
              </form>
            </>
          )}

          {collaborators.length > 0 && (
            <ul className="space-y-1.5 border-t border-rule pt-2.5">
              {collaborators.map((c) => (
                <li
                  key={c.userId}
                  className="flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-ink">
                      {c.displayName}
                    </div>
                    <div className="truncate font-mono text-[10px] text-ink-subtle">
                      {c.email}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="rounded border border-rule bg-paper px-1.5 py-0.5 font-mono text-[10px] capitalize text-ink-muted">
                      {c.role}
                    </span>
                    {isOwner && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleRemoveCollaborator(c.userId)}
                        className="cursor-pointer font-mono text-[10.5px] text-red-700 hover:underline"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
