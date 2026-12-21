const FOLDERS_KEY = "ss_board_folders_v1";

export interface BoardFoldersState {
  folders: string[];
  assignments: Record<string, string>;
}

const DEFAULT_FOLDERS: BoardFoldersState = {
  folders: ["System Design", "Drafts"],
  assignments: {},
};

export function loadBoardFolders(): BoardFoldersState {
  if (typeof window === "undefined") return DEFAULT_FOLDERS;
  try {
    const raw = window.localStorage.getItem(FOLDERS_KEY);
    if (!raw) return DEFAULT_FOLDERS;
    const parsed = JSON.parse(raw) as Partial<BoardFoldersState>;
    const folders =
      Array.isArray(parsed.folders) && parsed.folders.length > 0
        ? parsed.folders.filter((f): f is string => typeof f === "string" && f.trim().length > 0)
        : DEFAULT_FOLDERS.folders;
    const assignments =
      parsed.assignments && typeof parsed.assignments === "object"
        ? (parsed.assignments as Record<string, string>)
        : {};
    return { folders, assignments };
  } catch {
    return DEFAULT_FOLDERS;
  }
}

export function saveBoardFolders(state: BoardFoldersState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(FOLDERS_KEY, JSON.stringify(state));
  } catch {
    return;
  }
}

export function addBoardFolder(name: string): BoardFoldersState {
  const trimmed = name.trim().slice(0, 32);
  const current = loadBoardFolders();
  if (!trimmed || current.folders.includes(trimmed)) return current;
  const next: BoardFoldersState = {
    ...current,
    folders: [...current.folders, trimmed],
  };
  saveBoardFolders(next);
  return next;
}

export function assignBoardToFolder(
  boardId: string,
  folder: string | null
): BoardFoldersState {
  const current = loadBoardFolders();
  const nextAssignments = { ...current.assignments };
  if (!folder) {
    delete nextAssignments[boardId];
  } else {
    nextAssignments[boardId] = folder;
  }
  const next: BoardFoldersState = {
    ...current,
    assignments: nextAssignments,
  };
  saveBoardFolders(next);
  return next;
}
