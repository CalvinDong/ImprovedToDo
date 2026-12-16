import { useEffect, useRef, useState } from "react";
import { useMatch, useNavigate } from "react-router-dom";
import type { ListFolderDto, TodoListDto } from "@todo/contracts";
import { SidebarIconSlot, SidebarLink } from "../../layouts/SidebarLink";
import DropIndicator from "./DropIndicator";
import NewListField from "./NewListField";
import EndDropZone from "./EndDropZone";
import { endOfFolder } from "./model/listTree";
import { LIST_NAME_MAX_LENGTH } from "./listRules";
import { useTreeItemDrag } from "./sidebarDrag";
import { useDeleteFolderMutation, useRenameFolderMutation } from "./useListMutations";

interface ListItemProps {
  list: TodoListDto;
  folderId: string | null;
  /** Stops a link that was just dragged from also being followed */
  onLinkClick: (event: React.MouseEvent<HTMLAnchorElement>) => void;
}

/** A list in the navigation panel, which can be dragged and dropped on. */
export function SidebarListItem({ list, folderId, onLinkClick }: ListItemProps) {
  const { ref, isDragSource, zone } = useTreeItemDrag(list.id, "list", folderId);

  return (
    <div className={`relative ${isDragSource ? "opacity-60" : ""}`}>
      <SidebarLink
        to={`/lists/${list.id}`}
        icon="listBullet"
        label={list.name}
        linkRef={ref}
        onClick={onLinkClick}
      />
      <DropIndicator zone={zone} />
    </div>
  );
}

interface FolderProps {
  folder: ListFolderDto;
  lists: TodoListDto[];
  isOpen: boolean;
  onToggle: () => void;
  /** True for a folder just made, whose name is ready to type over */
  isRenaming: boolean;
  onRenamingChange: (isRenaming: boolean) => void;
  /** The user's setting: whether deleting a folder deletes its lists too */
  deletesLists: boolean;
  onLinkClick: (event: React.MouseEvent<HTMLAnchorElement>) => void;
}

/** A folder of lists in the navigation panel, which opens and closes, and can be dragged. */
export function SidebarFolder({
  folder,
  lists,
  isOpen,
  onToggle,
  isRenaming,
  onRenamingChange,
  deletesLists,
  onLinkClick,
}: FolderProps) {
  const navigate = useNavigate();
  const openList = useMatch("/lists/:listId");
  const { ref, isDragSource, zone } = useTreeItemDrag(folder.id, "folder");
  const renameFolderMutation = useRenameFolderMutation();
  const deleteFolderMutation = useDeleteFolderMutation();
  const [mode, setMode] = useState<"view" | "menu" | "confirmDelete">("view");
  const menuRef = useRef<HTMLDivElement | null>(null);
  // Set once Enter or Escape has settled the rename, so the blur that follows
  // as the field goes away doesn't settle it again.
  const isRenameSettledRef = useRef(false);
  const listsId = `folder-${folder.id}-lists`;
  // A closed folder stands in for the open list hidden inside it, so it takes
  // the open page's highlight until it is opened.
  const holdsOpenList = !isOpen && lists.some(({ id }) => id === openList?.params.listId);

  useEffect(() => {
    if (mode !== "menu") return;
    function onMouseDown(e: MouseEvent) {
      if (!menuRef.current?.contains(e.target as Node)) setMode("view");
    }
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [mode]);

  function startRename() {
    isRenameSettledRef.current = false;
    setMode("view");
    onRenamingChange(true);
  }

  function finishRename(value: string | null) {
    if (isRenameSettledRef.current) return;
    isRenameSettledRef.current = true;
    // null when cancelled; a blank name keeps the old one.
    const name = value?.trim();
    if (name && name !== folder.name) renameFolderMutation.mutate({ folderId: folder.id, name });
    onRenamingChange(false);
  }

  function deleteFolder() {
    setMode("view");
    const isShowingOneOfItsLists = lists.some(({ id }) => id === openList?.params.listId);
    deleteFolderMutation.mutate(folder.id, {
      onSuccess: () => {
        if (deletesLists && isShowingOneOfItsLists) navigate("/all-tasks");
      },
    });
  }

  return (
    <li className={isDragSource ? "opacity-60" : ""}>
      <div
        className={`group relative flex items-center rounded-md transition-colors ${
          holdsOpenList ? "bg-primary/10 font-semibold text-primary" : "hover:bg-base-200"
        }`}
      >
        {isRenaming ? (
          <label className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2 text-sm">
            <SidebarIconSlot icon="folderOpen" />
            <input
              type="text"
              className="min-w-0 flex-1 rounded-sm bg-base-200 px-1 -mx-1 outline-none"
              aria-label="Folder name"
              defaultValue={folder.name}
              maxLength={LIST_NAME_MAX_LENGTH}
              autoFocus
              onFocus={(e) => e.currentTarget.select()}
              onBlur={(e) => finishRename(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") finishRename(e.currentTarget.value);
                if (e.key === "Escape") finishRename(null);
              }}
            />
          </label>
        ) : (
          <button
            ref={ref}
            type="button"
            className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-left text-sm
                       focus-visible:outline-2 focus-visible:outline-primary"
            aria-expanded={isOpen}
            aria-controls={listsId}
            onClick={onToggle}
          >
            <SidebarIconSlot icon={isOpen ? "folderOpen" : "folder"} />
            <span className="min-w-0 flex-1 wrap-break-word">{folder.name}</span>
            <svg
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={2}
              stroke="currentColor"
              className={`size-3.5 shrink-0 transition-transform ${isOpen ? "rotate-90" : ""} ${
                holdsOpenList ? "" : "text-base-content/50"
              }`}
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
            </svg>
            {/* Part of its name while it applies. Not a description, since dnd-kit
                gives the button its own one, for how to drag it. */}
            {holdsOpenList && <span className="sr-only">, contains the open list</span>}
          </button>
        )}

        <div ref={menuRef} className="relative shrink-0 pr-1">
          <button
            type="button"
            className={`btn btn-ghost btn-xs btn-square opacity-0 group-hover:opacity-100 focus-visible:opacity-100 ${
              mode === "menu" ? "opacity-100" : ""
            }`}
            aria-label={`Folder options for ${folder.name}`}
            aria-haspopup="menu"
            aria-expanded={mode === "menu"}
            onClick={() => setMode(mode === "menu" ? "view" : "menu")}
          >
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="size-4" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 12a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0ZM12.75 12a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0ZM18.75 12a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Z" />
            </svg>
          </button>
          {mode === "menu" && (
            <ul
              role="menu"
              aria-label={`Folder options for ${folder.name}`}
              className="menu absolute right-0 top-full z-60 mt-1 w-48 rounded-box bg-base-100 p-1 text-sm shadow-lg"
            >
              <li role="none">
                <button type="button" role="menuitem" onClick={startRename}>
                  Rename folder
                </button>
              </li>
              <li role="none">
                {deletesLists ? (
                  <button
                    type="button"
                    role="menuitem"
                    className="text-error"
                    onClick={() => setMode("confirmDelete")}
                  >
                    Delete folder
                  </button>
                ) : (
                  // Keeps the lists, so there is nothing to confirm.
                  <button type="button" role="menuitem" onClick={deleteFolder}>
                    Ungroup
                  </button>
                )}
              </li>
            </ul>
          )}
        </div>

        <DropIndicator zone={zone} />
      </div>

      {mode === "confirmDelete" && (
        <div
          role="alertdialog"
          aria-label={`Delete ${folder.name}?`}
          className="mt-1 flex flex-col gap-2 rounded-box bg-base-200 p-3 text-sm"
        >
          <span>
            Delete “{folder.name}”
            {lists.length > 0 &&
              ` and its ${lists.length} ${lists.length === 1 ? "list" : "lists"}, with their tasks`}
            ? This can't be undone.
          </span>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-sm" autoFocus onClick={() => setMode("view")}>
              Cancel
            </button>
            <button type="button" className="btn btn-sm btn-error" onClick={deleteFolder}>
              Delete
            </button>
          </div>
        </div>
      )}

      {(renameFolderMutation.isError || deleteFolderMutation.isError) && (
        <p role="alert" className="mt-1 px-3 text-sm text-error">
          {deleteFolderMutation.isError
            ? "The folder could not be changed. Please try again."
            : "The folder could not be renamed. Its previous name has been restored."}
        </p>
      )}

      {/* Indented under the folder, with a faint guide line. */}
      <ul
        id={listsId}
        aria-label={folder.name}
        hidden={!isOpen}
        className="mt-1 ml-5 flex flex-col gap-1 border-l border-base-300 pl-1"
      >
        {isOpen &&
          lists.map((list) => (
            <li key={list.id}>
              <SidebarListItem list={list} folderId={folder.id} onLinkClick={onLinkClick} />
            </li>
          ))}
        {isOpen && (
          <li>
            {/* Dropping here puts a list last in the folder. */}
            <EndDropZone id={endOfFolder(folder.id)} acceptsFolders={false}>
              <NewListField folderId={folder.id} label={`New list in ${folder.name}`} />
            </EndDropZone>
          </li>
        )}
      </ul>
    </li>
  );
}
