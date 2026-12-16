import type { ListFolderDto, ListsDto, TodoListDto } from "@todo/contracts";
import { LexoRank } from "../../tasks/model/lexoRank";

// The navigation panel's lists section as a tree. Folders and the lists outside
// them share one order, the top level; each folder's lists have one of their own.
// Folders never hold other folders.

export type TreeItem =
  | { kind: "folder"; folder: ListFolderDto; lists: TodoListDto[] }
  | { kind: "list"; list: TodoListDto };

/** Where something is dropped, relative to the item under it. */
export type DropZone = "before" | "after" | "into";

export type DropAction =
  | { kind: "moveList"; listId: string; folderId: string | null; beforeId: string | null; afterId: string | null }
  | { kind: "group"; targetListId: string; listId: string }
  | { kind: "moveFolder"; folderId: string; beforeId: string | null; afterId: string | null };

// Ranks are compared by code unit, as the API compares them.
const byRank = <T extends { lexoRank: string }>(a: T, b: T) =>
  a.lexoRank < b.lexoRank ? -1 : a.lexoRank > b.lexoRank ? 1 : 0;

export function buildTree({ folders, lists }: ListsDto): TreeItem[] {
  const items: (TreeItem & { lexoRank: string })[] = [
    ...folders.map((folder) => ({
      kind: "folder" as const,
      folder,
      lists: lists.filter((list) => list.folderId === folder.id).sort(byRank),
      lexoRank: folder.lexoRank,
    })),
    ...lists
      .filter((list) => !list.folderId)
      .map((list) => ({ kind: "list" as const, list, lexoRank: list.lexoRank })),
  ];
  return items.sort(byRank).map(({ lexoRank: _rank, ...item }) => {
    void _rank;
    return item;
  });
}

/**
 * Drop targets for the end of a place rather than an item: below everything at
 * the top level, or below a folder's lists. Without the first, nothing could be
 * put after an open folder that comes last.
 */
export const END_OF_TOP_LEVEL = "end:top";
export const endOfFolder = (folderId: string) => `end:${folderId}`;
const END_PREFIX = "end:";

const itemId = (item: TreeItem) => (item.kind === "folder" ? item.folder.id : item.list.id);

/** The ids and ranks of the items in a folder, or at the top level when folderId is null, in order. */
function itemsIn(tree: TreeItem[], folderId: string | null) {
  if (folderId === null) {
    return tree.map((item) => ({
      id: itemId(item),
      lexoRank: item.kind === "folder" ? item.folder.lexoRank : item.list.lexoRank,
    }));
  }
  const folder = tree.find((item) => item.kind === "folder" && item.folder.id === folderId);
  return folder?.kind === "folder" ? folder.lists.map(({ id, lexoRank }) => ({ id, lexoRank })) : [];
}

/** The neighbours an item gets when placed by another in the same place, leaving itself out. */
function neighbours(
  tree: TreeItem[],
  folderId: string | null,
  movingId: string,
  targetId: string,
  zone: "before" | "after"
) {
  const others = itemsIn(tree, folderId).filter(({ id }) => id !== movingId);
  const index = others.findIndex(({ id }) => id === targetId);
  return zone === "before"
    ? { beforeId: others[index - 1]?.id ?? null, afterId: targetId }
    : { beforeId: targetId, afterId: others[index + 1]?.id ?? null };
}

/** Where a list is: its folder, or null at the top level. Undefined when it isn't there at all. */
function folderOf(tree: TreeItem[], listId: string): string | null | undefined {
  for (const item of tree) {
    if (item.kind === "list" && item.list.id === listId) return null;
    if (item.kind === "folder" && item.lists.some(({ id }) => id === listId)) return item.folder.id;
  }
  return undefined;
}

/**
 * Whether dropping on the middle of an item does something other than placing
 * the dragged item beside it: a list dropped on a list outside folders makes a
 * folder, and one dropped on a folder goes into it. Folders only ever go beside.
 */
export function canDropInto(tree: TreeItem[], draggedKind: "list" | "folder", targetId: string) {
  if (draggedKind === "folder") return false;
  return tree.some((item) => itemId(item) === targetId);
}

/**
 * Which part of an item a point is over. Where dropping into it means something,
 * its middle half does that and its top and bottom quarters place beside it;
 * otherwise its top and bottom halves place beside it.
 */
export function getDropZone(pointY: number, top: number, height: number, canInto: boolean): DropZone {
  const offset = (pointY - top) / height;
  if (!canInto) return offset < 0.5 ? "before" : "after";
  if (offset < 0.25) return "before";
  if (offset > 0.75) return "after";
  return "into";
}

/**
 * What dropping an item does, or null when it does nothing.
 *
 * @param isOpen Whether a folder target is open, so that its lists show under it
 */
export function resolveDrop(
  tree: TreeItem[],
  dragged: { kind: "list" | "folder"; id: string },
  targetId: string,
  zone: DropZone,
  isOpen: (folderId: string) => boolean = () => true
): DropAction | null {
  if (dragged.id === targetId) return null;

  if (targetId.startsWith(END_PREFIX)) {
    const folderId = targetId === END_OF_TOP_LEVEL ? null : targetId.slice(END_PREFIX.length);
    // Folders can't go inside folders.
    if (dragged.kind === "folder" && folderId !== null) return null;
    // Already last there: nothing to do.
    if (itemsIn(tree, folderId).at(-1)?.id === dragged.id) return null;
    const beforeId = itemsIn(tree, folderId).filter(({ id }) => id !== dragged.id).at(-1)?.id ?? null;
    return dragged.kind === "folder"
      ? { kind: "moveFolder", folderId: dragged.id, beforeId, afterId: null }
      : { kind: "moveList", listId: dragged.id, folderId, beforeId, afterId: null };
  }

  const targetFolder = tree.find((item) => item.kind === "folder" && item.folder.id === targetId);
  const targetListFolder = folderOf(tree, targetId);

  if (dragged.kind === "folder") {
    // Folders stay at the top level: beside a list in a folder means beside that folder.
    const topLevelTarget = targetFolder ? targetId : targetListFolder ?? targetId;
    if (topLevelTarget === dragged.id || zone === "into") return null;
    return { kind: "moveFolder", folderId: dragged.id, ...neighbours(tree, null, dragged.id, topLevelTarget, zone) };
  }

  if (targetFolder?.kind === "folder") {
    const lists = targetFolder.lists.filter(({ id }) => id !== dragged.id);
    if (zone === "into") {
      return { kind: "moveList", listId: dragged.id, folderId: targetId, beforeId: lists.at(-1)?.id ?? null, afterId: null };
    }
    // Just below an open folder's name is above its first list, so inside it.
    if (zone === "after" && isOpen(targetId) && lists.length > 0) {
      return { kind: "moveList", listId: dragged.id, folderId: targetId, beforeId: null, afterId: lists[0].id };
    }
    return { kind: "moveList", listId: dragged.id, folderId: null, ...neighbours(tree, null, dragged.id, targetId, zone) };
  }

  if (targetListFolder === undefined) return null;

  if (zone === "into") {
    // Lists in a folder can't hold others, so the middle of one places beside it.
    if (targetListFolder !== null) {
      return { kind: "moveList", listId: dragged.id, folderId: targetListFolder, ...neighbours(tree, targetListFolder, dragged.id, targetId, "after") };
    }
    return { kind: "group", targetListId: targetId, listId: dragged.id };
  }

  return { kind: "moveList", listId: dragged.id, folderId: targetListFolder, ...neighbours(tree, targetListFolder, dragged.id, targetId, zone) };
}

const rankOf = (data: ListsDto, id: string | null) =>
  id === null
    ? null
    : data.lists.find((list) => list.id === id)?.lexoRank ??
      data.folders.find((folder) => folder.id === id)?.lexoRank ??
      null;

/**
 * The panel as it will be once the API has made a change, so it can show
 * straight away. The API's reply replaces it.
 *
 * @param removeEmptyFolders The user's setting: whether a folder left empty goes away
 * @param newFolderId An id to show a new folder under until it has its real one
 */
export function applyDrop(
  data: ListsDto,
  action: DropAction,
  { removeEmptyFolders, newFolderId = "new-folder", newFolderName = "New folder" }: {
    removeEmptyFolders: boolean;
    newFolderId?: string;
    newFolderName?: string;
  }
): ListsDto {
  const leaving = (listId: string, destination: string | null) => {
    const from = data.lists.find((list) => list.id === listId)?.folderId ?? null;
    const isLast = from !== null && from !== destination &&
      !data.lists.some((list) => list.folderId === from && list.id !== listId);
    return removeEmptyFolders && isLast ? from : null;
  };

  if (action.kind === "moveFolder") {
    const lexoRank = LexoRank.between(rankOf(data, action.beforeId), rankOf(data, action.afterId));
    return {
      ...data,
      folders: data.folders.map((folder) => (folder.id === action.folderId ? { ...folder, lexoRank } : folder)),
    };
  }

  if (action.kind === "moveList") {
    const lexoRank = LexoRank.between(rankOf(data, action.beforeId), rankOf(data, action.afterId));
    const emptied = leaving(action.listId, action.folderId);
    return {
      folders: data.folders.filter((folder) => folder.id !== emptied),
      lists: data.lists.map((list) =>
        list.id === action.listId ? { ...list, folderId: action.folderId, lexoRank } : list
      ),
    };
  }

  const target = data.lists.find((list) => list.id === action.targetListId);
  if (!target) return data;
  const emptied = leaving(action.listId, newFolderId);
  const first = LexoRank.between();
  const second = LexoRank.between(first);
  return {
    folders: [
      ...data.folders.filter((folder) => folder.id !== emptied),
      { id: newFolderId, name: newFolderName, lexoRank: target.lexoRank },
    ],
    lists: data.lists.map((list) =>
      list.id === action.targetListId
        ? { ...list, folderId: newFolderId, lexoRank: first }
        : list.id === action.listId
          ? { ...list, folderId: newFolderId, lexoRank: second }
          : list
    ),
  };
}

/** Moving a list to the end of a folder, or of the top level when folderId is null. */
export function moveToEnd(tree: TreeItem[], listId: string, folderId: string | null): DropAction {
  const others = itemsIn(tree, folderId).filter(({ id }) => id !== listId);
  return { kind: "moveList", listId, folderId, beforeId: others.at(-1)?.id ?? null, afterId: null };
}

/**
 * Where a list is, as shown on its tasks: "Folder / List", or just the list's
 * name outside folders. Null when there is no such list.
 */
export function listLabel(data: ListsDto, listId: string | null | undefined): string | null {
  const list = listId ? data.lists.find(({ id }) => id === listId) : undefined;
  if (!list) return null;
  const folder = list.folderId ? data.folders.find(({ id }) => id === list.folderId) : undefined;
  return folder ? `${folder.name} / ${list.name}` : list.name;
}
