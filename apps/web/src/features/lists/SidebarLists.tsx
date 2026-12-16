import { useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { DragDropProvider, type DragDropEvents } from "@dnd-kit/react";
import { settingsQueryOptions } from "../settings/settingsApi";
import { listsQueryOptions } from "./listApi";
import { useDropMutation } from "./useListMutations";
import NewListField from "./NewListField";
import { buildTree, canDropInto, END_OF_TOP_LEVEL, getDropZone, resolveDrop } from "./model/listTree";
import EndDropZone from "./EndDropZone";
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
  const { data, isLoadingError } = useQuery(listsQueryOptions);
  const { data: settings } = useQuery(settingsQueryOptions);
  const tree = useMemo(() => (data ? buildTree(data) : []), [data]);
  const dropMutation = useDropMutation();
  // Remembered, so folders stay as the user left them.
  const [closedFolders, setClosedFolders] = useState(readClosedFolders);
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [intent, setIntent] = useState<DropIntent>(null);
  const intentRef = useRef<DropIntent>(null);
  // A drag ends with a click on whatever is under the pointer, which mustn't
  // open a list or a folder.
  const isDraggingRef = useRef(false);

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

      {isLoadingError && (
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

          {/* Below everything, so an item can go last even after an open folder.
              The space under the field counts too, as a bigger place to aim. */}
          <EndDropZone id={END_OF_TOP_LEVEL} acceptsFolders className="mt-1 pb-6">
            <NewListField label="New list name" />
          </EndDropZone>
        </DropIntentContext.Provider>
      </DragDropProvider>

      {dropMutation.isError && (
        <p role="alert" className="mt-1 px-3 text-sm text-error">
          That could not be moved. Its previous place has been restored.
        </p>
      )}
    </nav>
  );
}
