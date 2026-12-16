import { useEffect, useRef, useState } from "react";
import type { TodoListDto } from "@todo/contracts";
import { LIST_NAME_MAX_LENGTH } from "./listRules";

interface Props {
  list: TodoListDto;
  /** How many tasks deleting the list would delete with it */
  taskCount: number;
  /** Why the last change to the list failed */
  error?: string;
  onRename: (name: string) => void;
  onDelete: () => void;
}

/** A list's title, with a menu to rename or delete the list. */
export default function ListHeading({ list, taskCount, error, onRename, onDelete }: Props) {
  const [mode, setMode] = useState<"view" | "menu" | "rename" | "confirmDelete">("view");
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (mode !== "menu") return;
    function onMouseDown(e: MouseEvent) {
      if (!menuRef.current?.contains(e.target as Node)) setMode("view");
    }
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [mode]);

  function finishRename(value: string) {
    const name = value.trim();
    if (name && name !== list.name) onRename(name);
    setMode("view");
  }

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex min-w-0 items-center gap-2">
        {mode === "rename" ? (
          <input
            type="text"
            className="input input-lg w-full min-w-0 text-2xl font-bold"
            aria-label="List name"
            defaultValue={list.name}
            maxLength={LIST_NAME_MAX_LENGTH}
            autoFocus
            onFocus={(e) => e.currentTarget.select()}
            onBlur={(e) => finishRename(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") finishRename(e.currentTarget.value);
              if (e.key === "Escape") setMode("view");
            }}
          />
        ) : (
          <h1 className="truncate text-4xl font-bold">{list.name}</h1>
        )}

        <div ref={menuRef} className="relative shrink-0">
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
                <button type="button" role="menuitem" onClick={() => setMode("rename")}>
                  Rename list
                </button>
              </li>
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
