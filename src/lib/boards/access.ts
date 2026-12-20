import type { Pool } from "pg";
import type { BoardDbRow } from "@/lib/auth/mappers";
import type { BoardAccessRole } from "@/types/cloud";

export interface BoardAccessResult {
  row: BoardDbRow & {
    collab_invite_token?: string | null;
    collab_invite_role?: string | null;
  };
  role: BoardAccessRole;
}

export async function getBoardAccess(
  pool: Pool,
  boardId: string,
  userId: string
): Promise<BoardAccessResult | null> {
  const { rows } = await pool.query<
    BoardDbRow & {
      collab_invite_token?: string | null;
      collab_invite_role?: string | null;
      collab_role?: string | null;
    }
  >(
    `select b.*,
            bc.role as collab_role
     from public.boards b
     left join public.board_collaborators bc
       on bc.board_id = b.id and bc.user_id = $2
     where b.id = $1
       and (b.owner_id = $2 or bc.user_id is not null)
     limit 1`,
    [boardId, userId]
  );

  const row = rows[0];
  if (!row) return null;

  const role: BoardAccessRole =
    row.owner_id === userId
      ? "owner"
      : row.collab_role === "viewer"
        ? "viewer"
        : "editor";

  return { row, role };
}
