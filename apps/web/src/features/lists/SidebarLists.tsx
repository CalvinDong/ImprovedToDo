import { useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { listsQueryOptions } from "./listApi";
import { useCreateListMutation } from "./useListMutations";
import { LIST_NAME_MAX_LENGTH } from "./listRules";

/** The user's own lists, in the left panel, with a way to make another. */
export default function SidebarLists() {
  const navigate = useNavigate();
  const { data: lists = [], isError } = useQuery(listsQueryOptions);
  const createListMutation = useCreateListMutation();
  const [newName, setNewName] = useState("");

  function addList() {
    const name = newName.trim();
    if (!name) return;
    createListMutation.mutate(name, {
      onSuccess: (list) => navigate(`/lists/${list.id}`),
    });
    setNewName("");
  }

  return (
    <nav aria-label="Lists" className="flex flex-col">
      <h2 className="mb-1 text-xs font-semibold uppercase tracking-wide text-base-content/50">
        Lists
      </h2>

      {isError && (
        <p role="alert" className="text-sm text-error">
          Your lists could not be loaded.
        </p>
      )}

      <ul className="flex flex-col">
        {lists.map((list) => (
          <li key={list.id}>
            <NavLink
              to={`/lists/${list.id}`}
              className={({ isActive }) =>
                `my-0.5 block rounded-field px-2 py-1 wrap-break-word transition-colors hover:bg-base-200 ${
                  isActive ? "bg-base-200 font-semibold" : ""
                }`
              }
            >
              {list.name}
            </NavLink>
          </li>
        ))}
      </ul>

      {/* Plain like "Add a subtask" in the task panel rather than a boxed input,
          and always there, so there is nothing to open first. Unshaded, so the
          only shaded row is the list being shown; it brightens on hover instead. */}
      <label className="group mt-0.5 flex cursor-text items-center gap-1.5 px-2 py-1">
        <span
          aria-hidden="true"
          className="text-base-content/40 transition-colors group-hover:text-base-content/70"
        >
          +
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
