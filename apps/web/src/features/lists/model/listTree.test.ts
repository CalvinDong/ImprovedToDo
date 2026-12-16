import { describe, expect, it } from "vitest";
import type { ListsDto } from "@todo/contracts";
import {
  applyDrop,
  buildTree,
  canDropInto,
  END_OF_TOP_LEVEL,
  endOfFolder,
  getDropZone,
  listLabel,
  moveToEnd,
  resolveDrop,
  type TreeItem,
} from "./listTree";

// The panel used throughout: A, Folder F [B, C], D, Folder G [E]
// Ranks are given out of order to check the tree sorts them, capitals first.
const data: ListsDto = {
  folders: [
    { id: "G", name: "G", lexoRank: "w" },
    { id: "F", name: "F", lexoRank: "M" },
  ],
  lists: [
    { id: "D", name: "D", lexoRank: "d", folderId: null },
    { id: "C", name: "C", lexoRank: "k", folderId: "F" },
    { id: "A", name: "A", lexoRank: "C", folderId: null },
    { id: "E", name: "E", lexoRank: "U", folderId: "G" },
    { id: "B", name: "B", lexoRank: "U", folderId: "F" },
  ],
};
const tree = buildTree(data);

/** The tree as text: "A, F[B, C], D". */
function describeTree(items: TreeItem[]) {
  return items
    .map((item) =>
      item.kind === "folder"
        ? `${item.folder.name}[${item.lists.map((list) => list.name).join(", ")}]`
        : item.list.name
    )
    .join(", ");
}

const list = (id: string) => ({ kind: "list" as const, id });
const folder = (id: string) => ({ kind: "folder" as const, id });

describe("buildTree", () => {
  it("puts folders and lists outside them in one order, each folder's lists in theirs", () => {
    expect(describeTree(tree)).toBe("A, F[B, C], D, G[E]");
  });

  it("orders ranks by code unit, so capitals come before lowercase letters", () => {
    const mixed = buildTree({
      folders: [],
      lists: [
        { id: "x", name: "lower", lexoRank: "a", folderId: null },
        { id: "y", name: "upper", lexoRank: "Z", folderId: null },
      ],
    });
    expect(describeTree(mixed)).toBe("upper, lower");
  });
});

describe("getDropZone", () => {
  it("splits an item that can be dropped into into quarters, the middle half for into", () => {
    expect(getDropZone(100, 100, 40, true)).toBe("before");
    expect(getDropZone(109, 100, 40, true)).toBe("before");
    expect(getDropZone(111, 100, 40, true)).toBe("into");
    expect(getDropZone(129, 100, 40, true)).toBe("into");
    expect(getDropZone(131, 100, 40, true)).toBe("after");
  });

  it("splits any other item into halves", () => {
    expect(getDropZone(119, 100, 40, false)).toBe("before");
    expect(getDropZone(121, 100, 40, false)).toBe("after");
  });
});

describe("canDropInto", () => {
  it("lets a list go into a folder or a list outside folders, but nothing go into a list in a folder", () => {
    expect(canDropInto(tree, "list", "F")).toBe(true);
    expect(canDropInto(tree, "list", "A")).toBe(true);
    expect(canDropInto(tree, "list", "B")).toBe(false);
  });

  it("never lets a folder go into anything", () => {
    expect(canDropInto(tree, "folder", "A")).toBe(false);
    expect(canDropInto(tree, "folder", "F")).toBe(false);
  });
});

describe("resolveDrop", () => {
  it("groups a list dropped on the middle of a list outside folders", () => {
    expect(resolveDrop(tree, list("D"), "A", "into")).toEqual({
      kind: "group",
      targetListId: "A",
      listId: "D",
    });
  });

  it("puts a list dropped on the middle of a folder last in it", () => {
    expect(resolveDrop(tree, list("A"), "F", "into")).toEqual({
      kind: "moveList",
      listId: "A",
      folderId: "F",
      beforeId: "C",
      afterId: null,
    });
  });

  it("places a list beside a list at the top level, between it and its neighbour", () => {
    expect(resolveDrop(tree, list("A"), "D", "before")).toEqual({
      kind: "moveList",
      listId: "A",
      folderId: null,
      beforeId: "F",
      afterId: "D",
    });
    expect(resolveDrop(tree, list("A"), "D", "after")).toEqual({
      kind: "moveList",
      listId: "A",
      folderId: null,
      beforeId: "D",
      afterId: "G",
    });
  });

  it("leaves the dragged list out of its own neighbours", () => {
    // A is first; placing it before F would make A its own neighbour if counted.
    expect(resolveDrop(tree, list("A"), "F", "before")).toEqual({
      kind: "moveList",
      listId: "A",
      folderId: null,
      beforeId: null,
      afterId: "F",
    });
  });

  it("places a list beside a list in a folder, in that folder, from anywhere", () => {
    expect(resolveDrop(tree, list("E"), "B", "after")).toEqual({
      kind: "moveList",
      listId: "E",
      folderId: "F",
      beforeId: "B",
      afterId: "C",
    });
    // The middle of a list in a folder places after it, as nothing goes into it.
    expect(resolveDrop(tree, list("A"), "C", "into")).toEqual({
      kind: "moveList",
      listId: "A",
      folderId: "F",
      beforeId: "C",
      afterId: null,
    });
  });

  it("moves a list out of a folder when placed beside a top-level item", () => {
    expect(resolveDrop(tree, list("B"), "A", "before")).toEqual({
      kind: "moveList",
      listId: "B",
      folderId: null,
      beforeId: null,
      afterId: "A",
    });
  });

  it("puts a list dropped just below an open folder's name first in it, and after it when closed", () => {
    expect(resolveDrop(tree, list("A"), "F", "after")).toEqual({
      kind: "moveList",
      listId: "A",
      folderId: "F",
      beforeId: null,
      afterId: "B",
    });
    expect(resolveDrop(tree, list("A"), "F", "after", () => false)).toEqual({
      kind: "moveList",
      listId: "A",
      folderId: null,
      beforeId: "F",
      afterId: "D",
    });
  });

  it("places a folder beside top-level items, and beside the folder of a list in one", () => {
    expect(resolveDrop(tree, folder("G"), "A", "after")).toEqual({
      kind: "moveFolder",
      folderId: "G",
      beforeId: "A",
      afterId: "F",
    });
    expect(resolveDrop(tree, folder("G"), "C", "before")).toEqual({
      kind: "moveFolder",
      folderId: "G",
      beforeId: "A",
      afterId: "F",
    });
  });

  it("does nothing when an item is dropped on itself, or a folder on one of its own lists", () => {
    expect(resolveDrop(tree, list("A"), "A", "into")).toBeNull();
    expect(resolveDrop(tree, folder("F"), "B", "after")).toBeNull();
    expect(resolveDrop(tree, list("A"), "missing", "before")).toBeNull();
  });
});

describe("applyDrop", () => {
  const settings = { removeEmptyFolders: true };

  it("shows a moved list in its new place, from a folder to the top level", () => {
    const action = resolveDrop(tree, list("B"), "D", "after")!;
    expect(describeTree(buildTree(applyDrop(data, action, settings)))).toBe("A, F[C], D, B, G[E]");
  });

  it("removes a folder once its last list leaves, unless the user keeps empty folders", () => {
    const action = resolveDrop(tree, list("E"), "A", "before")!;
    expect(describeTree(buildTree(applyDrop(data, action, settings)))).toBe("E, A, F[B, C], D");
    expect(describeTree(buildTree(applyDrop(data, action, { removeEmptyFolders: false })))).toBe(
      "E, A, F[B, C], D, G[]"
    );
  });

  it("keeps a folder when its last list is moved within it", () => {
    const action = { kind: "moveList" as const, listId: "E", folderId: "G", beforeId: null, afterId: null };
    expect(describeTree(buildTree(applyDrop(data, action, settings)))).toBe("A, F[B, C], D, G[E]");
  });

  it("makes a new folder in the target's place, with the target first", () => {
    const action = resolveDrop(tree, list("D"), "A", "into")!;
    const result = applyDrop(data, action, { ...settings, newFolderName: "New folder" });
    expect(describeTree(buildTree(result))).toBe("New folder[A, D], F[B, C], G[E]");
  });

  it("removes the folder a grouped list came from when that leaves it empty", () => {
    const action = resolveDrop(tree, list("E"), "A", "into")!;
    expect(describeTree(buildTree(applyDrop(data, action, settings)))).toBe("New folder[A, E], F[B, C], D");
  });

  it("shows a moved folder in its new place", () => {
    const action = resolveDrop(tree, folder("G"), "A", "before")!;
    expect(describeTree(buildTree(applyDrop(data, action, settings)))).toBe("G[E], A, F[B, C], D");
  });
});

describe("moveToEnd", () => {
  it("puts a list last in a folder, or last at the top level, leaving itself out", () => {
    expect(moveToEnd(tree, "A", "F")).toEqual({
      kind: "moveList", listId: "A", folderId: "F", beforeId: "C", afterId: null,
    });
    expect(moveToEnd(tree, "B", null)).toEqual({
      kind: "moveList", listId: "B", folderId: null, beforeId: "G", afterId: null,
    });
    expect(moveToEnd(tree, "C", "F")).toEqual({
      kind: "moveList", listId: "C", folderId: "F", beforeId: "B", afterId: null,
    });
  });
});

describe("dropping at the end of a place", () => {
  // The panel ends with folder G, so only these targets reach the space after it.
  it("puts a list last at the top level, after a folder that comes last, from anywhere", () => {
    expect(resolveDrop(tree, list("A"), END_OF_TOP_LEVEL, "before")).toEqual({
      kind: "moveList", listId: "A", folderId: null, beforeId: "G", afterId: null,
    });
    expect(resolveDrop(tree, list("E"), END_OF_TOP_LEVEL, "after")).toEqual({
      kind: "moveList", listId: "E", folderId: null, beforeId: "G", afterId: null,
    });
    const action = resolveDrop(tree, list("B"), END_OF_TOP_LEVEL, "before")!;
    expect(describeTree(buildTree(applyDrop(data, action, { removeEmptyFolders: true })))).toBe(
      "A, F[C], D, G[E], B"
    );
  });

  it("puts a folder last at the top level", () => {
    expect(resolveDrop(tree, folder("F"), END_OF_TOP_LEVEL, "before")).toEqual({
      kind: "moveFolder", folderId: "F", beforeId: "G", afterId: null,
    });
  });

  it("puts a list last in a folder", () => {
    expect(resolveDrop(tree, list("A"), endOfFolder("F"), "before")).toEqual({
      kind: "moveList", listId: "A", folderId: "F", beforeId: "C", afterId: null,
    });
    // Into a folder from another, which leaves the first empty.
    expect(resolveDrop(tree, list("E"), endOfFolder("F"), "after")).toEqual({
      kind: "moveList", listId: "E", folderId: "F", beforeId: "C", afterId: null,
    });
  });

  it("doesn't put a folder at the end of a folder", () => {
    expect(resolveDrop(tree, folder("G"), endOfFolder("F"), "before")).toBeNull();
  });

  it("does nothing for an item that is already last there", () => {
    expect(resolveDrop(tree, folder("G"), END_OF_TOP_LEVEL, "before")).toBeNull();
    expect(resolveDrop(tree, list("C"), endOfFolder("F"), "before")).toBeNull();
  });
});

describe("listLabel", () => {
  it("names a list with its folder, or alone outside folders", () => {
    expect(listLabel(data, "B")).toBe("F / B");
    expect(listLabel(data, "A")).toBe("A");
  });

  it("has nothing for a task in no list, or a list that is gone", () => {
    expect(listLabel(data, null)).toBeNull();
    expect(listLabel(data, undefined)).toBeNull();
    expect(listLabel(data, "missing")).toBeNull();
  });
});
