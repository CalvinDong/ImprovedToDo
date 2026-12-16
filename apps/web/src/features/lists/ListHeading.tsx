import { useEffect, useRef, useState } from "react";
import type { ListFolderDto, TodoListDto } from "@todo/contracts";
import { useAutoResizeTextarea } from "../tasks/hooks/useAutoResizeTextArea";
import { LIST_NAME_MAX_LENGTH } from "./listRules";

interface Props {
  list: TodoListDto;
  /** How many tasks deleting the list would delete with it */
  taskCount: number;
  /** Why the last change to the list failed */
  error?: string;
  /** The folders the list could be moved to */
  folders: ListFolderDto[];
  onRename: (name: string) => void;
  /** Moves the list to the end of a folder, or out of folders when null */
  onMove: (folderId: string | null) => void;
  onDelete: () => void;
}

/** A list's title, which can be clicked to rename the list, with a menu to rename, move or delete it. */
export default function ListHeading({ list, taskCount, error, folders, onRename, onMove, onDelete }: Props) {
  const [mode, setMode] = useState<"view" | "menu" | "rename" | "chooseFolder" | "confirmDelete">("view");
  // Somewhere to move it to: a folder, or out of the one it is in.
  const canMove = folders.length > 0 || !!list.folderId;
  const menuRef = useRef<HTMLDivElement | null>(null);
  // Set once Enter or Escape has settled the rename, so the blur that follows
  // as the field goes away doesn't settle it again.
  const isRenameSettledRef = useRef(false);
  const [draftName, setDraftName] = useState(list.name);
  const rowRef = useRef<HTMLDivElement | null>(null);
  const nameFieldRef = useRef<HTMLTextAreaElement | null>(null);

  // The field grows to show the whole name, and refits when the panel is resized.
  useAutoResizeTextarea({ textareaRef: nameFieldRef, containerRef: rowRef, value: draftName });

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
    setDraftName(list.name);
    setMode("rename");
  }

  function finishRename(value: string | null) {
    if (isRenameSettledRef.current) return;
    isRenameSettledRef.current = true;

    // null when cancelled; a blank name keeps the old one.
    const name = value?.trim();
    if (name && name !== list.name) onRename(name);
    setMode("view");
  }

  // The title and the field it turns into share a size, so the heading doesn't
  // shift when editing starts. Both wrap, so a long name is always shown in full.
  // Each is pulled out by its padding so the letters line up with the tasks below.
  const titleClasses = "rounded-field px-1 py-1 text-4xl font-bold leading-tight wrap-break-word";

  return (
    // Takes all the room beside the task count and sort menu.
    <div className="flex min-w-0 flex-1 flex-col gap-2">
      {/* Top-aligned, so the menu button stays by the first line of a long title. */}
      <div ref={rowRef} className="flex min-w-0 items-start gap-2">
        {mode === "rename" ? (
          <textarea
            ref={nameFieldRef}
            rows={1}
            className={`${titleClasses} -mx-1 w-full min-w-0 resize-none overflow-hidden bg-base-content/5 outline-none`}
            aria-label="List name"
            value={draftName}
            maxLength={LIST_NAME_MAX_LENGTH}
            autoFocus
            // A name is one line, even when pasted from several.
            onChange={(e) => setDraftName(e.target.value.replace(/\s*[\r\n]+\s*/g, " "))}
            onFocus={(e) => e.currentTarget.select()}
            onBlur={(e) => finishRename(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                finishRename(e.currentTarget.value);
              }
              if (e.key === "Escape") finishRename(null);
            }}
          />
        ) : (
          // The pull is on the heading, not its button: a negative margin on the
          // button makes the heading size itself a little narrower than the
          // name, so a name that fits on one line would wrap.
          <h1 className="-mx-1 min-w-0">
            <button
              type="button"
              title="Click to rename"
              className={`${titleClasses} block max-w-full cursor-text text-left transition-colors
                          hover:bg-base-content/5 focus-visible:bg-base-content/5 focus-visible:outline-none`}
              onClick={startRename}
            >
              {list.name}
            </button>
          </h1>
        )}

        {/* Nudged down to sit level with the middle of the title's first line. */}
        <div ref={menuRef} className="relative mt-2.5 shrink-0">
          <button
            type="button"
            className="btn btn-ghost btn-sm btn-square"
            aria-label="List options"
            aria-haspopup="menu"
            aria-expanded={mode === "menu"}
            onClick={() => setMode(mode === "menu" ? "view" : "menu")}
          >
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="size-5" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 12a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0ZM12.75 12a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0ZM18.75 12a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Z" />
            </svg>
          </button>
          {mode === "menu" && (
            <ul
              role="menu"
              aria-label="List options"
              className="menu absolute left-0 top-full z-60 mt-1 w-44 rounded-box bg-base-100 p-1 text-sm font-normal shadow-lg"
            >
              <li role="none">
                <button type="button" role="menuitem" onClick={startRename}>
                  Rename list
                </button>
              </li>
              {canMove && (
                <li role="none">
                  <button type="button" role="menuitem" onClick={() => setMode("chooseFolder")}>
                    Move to folder…
                  </button>
                </li>
              )}
              <li role="none">
                <button
                  type="button"
                  role="menuitem"
                  className="text-error"
                  onClick={() => setMode("confirmDelete")}
                >
                  Delete list
                </button>
              </li>
            </ul>
          )}
        </div>
      </div>

      {error && (
        <p role="alert" className="text-sm font-normal text-error">
          {error}
        </p>
      )}

      {mode === "chooseFolder" && (
        // Also how to move a list without dragging it in the navigation panel.
        <div
          role="group"
          aria-label={`Move ${list.name} to`}
          className="flex flex-wrap items-center gap-2 rounded-box bg-base-200 p-3 text-sm font-normal"
        >
          <span className="grow">Move to</span>
          {[{ id: null, name: "No folder" }, ...folders].map((folder) => {
            const isCurrent = (list.folderId ?? null) === folder.id;
            return (
              <button
                key={folder.id ?? "none"}
                type="button"
                className={`btn btn-sm ${isCurrent ? "btn-active" : ""}`}
                aria-pressed={isCurrent}
                onClick={() => {
                  setMode("view");
                  if (!isCurrent) onMove(folder.id);
                }}
              >
                {folder.name}
              </button>
            );
          })}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMode("view")}>
            Cancel
          </button>
        </div>
      )}

      {mode === "confirmDelete" && (
        <div
          role="alertdialog"
          aria-label={`Delete ${list.name}?`}
          className="flex flex-wrap items-center gap-3 rounded-box bg-base-200 p-3 text-sm font-normal"
        >
          <span className="grow">
            Delete “{list.name}”
            {taskCount > 0 && ` and its ${taskCount} ${taskCount === 1 ? "task" : "tasks"}`}?
            This can't be undone.
          </span>
          <button type="button" className="btn btn-sm" autoFocus onClick={() => setMode("view")}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-sm btn-error"
            onClick={() => {
              setMode("view");
              onDelete();
            }}
          >
            Delete
          </button>
        </div>
      )}
    </div>
  );
}
