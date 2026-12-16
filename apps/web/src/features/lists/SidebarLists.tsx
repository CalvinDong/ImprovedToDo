import { useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { DragDropProvider, type DragDropEvents } from "@dnd-kit/react";
import { settingsQueryOptions } from "../settings/settingsApi";
import { listsQueryOptions } from "./listApi";
import { useCreateListMutation, useDropMutation } from "./useListMutations";
import { LIST_NAME_MAX_LENGTH } from "./listRules";
import { SidebarIconSlot } from "../../layouts/SidebarLink";
import { buildTree, canDropInto, getDropZone, resolveDrop } from "./model/listTree";
import { DropIntentContext, type DropIntent } from "./sidebarDrag";
import { SidebarFolder, SidebarListItem } from "./SidebarFolder";

type DragOperation = Parameters<DragDropEvents["dragmove"]>[0]["operation"];

const CLOSED_FOLDERS_KEY = "closed_list_folders";

function readClosedFolders(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(CLOSED_FOLDERS_KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}

/**
 * The user's own lists, in the left panel, with a way to make another. Dropping
 * a list on another makes a folder of the two; lists and folders can be dragged
 * into, out of and between folders.
 */
export default function SidebarLists() {
  const navigate = useNavigate();
  const { data, isError } = useQuery(listsQueryOptions);
  const { data: settings } = useQuery(settingsQueryOptions);
  const tree = useMemo(() => (data ? buildTree(data) : []), [data]);
  const createListMutation = useCreateListMutation();
  const dropMutation = useDropMutation();
  const [newName, setNewName] = useState("");
  // Remembered, so folders stay as the user left them.
  const [closedFolders, setClosedFolders] = useState(readClosedFolders);
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [intent, setIntent] = useState<DropIntent>(null);
  const intentRef = useRef<DropIntent>(null);
  // A drag ends with a click on whatever is under the pointer, which mustn't
  // open a list or a folder.
  const isDraggingRef = useRef(false);

  function addList() {
    const name = newName.trim();
    if (!name) return;
    createListMutation.mutate(name, {
      onSuccess: (list) => navigate(`/lists/${list.id}`),
    });
    setNewName("");
  }

  function toggleFolder(folderId: string) {
    if (isDraggingRef.current) return;
    setClosedFolders((current) => {
      const next = new Set(current);
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      try {
        localStorage.setItem(CLOSED_FOLDERS_KEY, JSON.stringify([...next]));
      } catch {
        // Not remembered, but still works.
      }
      return next;
    });
  }

  function onLinkClick(event: React.MouseEvent<HTMLAnchorElement>) {
    if (isDraggingRef.current) event.preventDefault();
  }

  /** @param pointerY Where the pointer is; a move event gives it before the operation has caught up */
  function updateIntent({ source, target, position }: DragOperation, pointerY = position.current.y) {
    let next: DropIntent = null;
    const rect = target?.shape?.boundingRectangle;
    if (source && target && rect) {
      const kind = source.type === "folder" ? "folder" : "list";
      const targetId = String(target.id);
      const zone = getDropZone(pointerY, rect.top, rect.height, canDropInto(tree, kind, targetId));
      next = { targetId, zone };
    }
    const current = intentRef.current;
    if (next?.targetId !== current?.targetId || next?.zone !== current?.zone) {
      intentRef.current = next;
      setIntent(next);
    }
  }

  const handleDragEnd: DragDropEvents["dragend"] = ({ operation, canceled }) => {
    const current = intentRef.current;
    intentRef.current = null;
    setIntent(null);
    setTimeout(() => (isDraggingRef.current = false), 0);

    const { source } = operation;
    if (canceled || !current || !source) return;

    const action = resolveDrop(
      tree,
      { kind: source.type === "folder" ? "folder" : "list", id: String(source.id) },
      current.targetId,
      current.zone,
      (folderId) => !closedFolders.has(folderId)
    );
    if (!action) return;

    dropMutation.mutate(action, {
      onSuccess: (lists) => {
        // A new folder's name is ready to type over.
        if (action.kind !== "group") return;
        const folderId = lists.lists.find(({ id }) => id === action.targetListId)?.folderId;
        if (folderId) setRenamingFolderId(folderId);
      },
    });
  };

  return (
    <nav aria-label="Lists" className="flex flex-col">
      <h2 className="mb-1 px-3 text-xs font-semibold uppercase tracking-wide text-base-content/50">
        Lists
      </h2>

      {isError && (
        <p role="alert" className="text-sm text-error">
          Your lists could not be loaded.
        </p>
      )}

      <DragDropProvider
        onDragStart={() => (isDraggingRef.current = true)}
        onDragMove={({ operation, to, by }) =>
          updateIntent(operation, to?.y ?? operation.position.current.y + (by?.y ?? 0))
        }
        onDragOver={({ operation }) => updateIntent(operation)}
        onDragEnd={handleDragEnd}
      >
        <DropIntentContext.Provider value={intent}>
          <ul className="flex flex-col gap-1">
            {tree.map((item) =>
              item.kind === "folder" ? (
                <SidebarFolder
                  key={item.folder.id}
                  folder={item.folder}
                  lists={item.lists}
                  isOpen={!closedFolders.has(item.folder.id)}
                  onToggle={() => toggleFolder(item.folder.id)}
                  isRenaming={renamingFolderId === item.folder.id}
                  onRenamingChange={(isRenaming) =>
                    setRenamingFolderId(isRenaming ? item.folder.id : null)
                  }
                  deletesLists={settings?.deleteListsWithFolder ?? false}
                  onLinkClick={onLinkClick}
                />
              ) : (
                <li key={item.list.id}>
                  <SidebarListItem list={item.list} folderId={null} onLinkClick={onLinkClick} />
                </li>
              )
            )}
          </ul>
        </DropIntentContext.Provider>
      </DragDropProvider>

      {dropMutation.isError && (
        <p role="alert" className="mt-1 px-3 text-sm text-error">
          That could not be moved. Its previous place has been restored.
        </p>
      )}

      {/* Plain like "Add a subtask" in the task panel rather than a boxed input,
          and always there, so there is nothing to open first. Unshaded, so the
          only shaded row is the list being shown; it brightens on hover instead. */}
      {/* The "+" sits in the icon column, so the name lines up with the lists'. */}
      <label className="group mt-1 flex cursor-text items-center gap-3 px-3 py-2 text-sm">
        <span className="text-base-content/40 transition-colors group-hover:text-base-content/70">
          <SidebarIconSlot icon="plus" />
        </span>
        <input
          type="text"
          className="min-w-0 flex-1 bg-transparent p-0 outline-none placeholder:text-base-content/50
                     group-hover:placeholder:text-base-content/75"
          placeholder="New list"
          aria-label="New list name"
          maxLength={LIST_NAME_MAX_LENGTH}
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addList();
            }
            if (e.key === "Escape") {
              setNewName("");
              e.currentTarget.blur();
            }
          }}
        />
      </label>

      {createListMutation.isError && (
        <p role="alert" className="mt-1 text-sm text-error">
          The list could not be created. Please try again.
        </p>
      )}
    </nav>
  );
}
