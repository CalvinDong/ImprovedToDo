import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { listsQueryOptions } from "./listApi";
import { useCreateListMutation } from "./useListMutations";
import { LIST_NAME_MAX_LENGTH } from "./listRules";
import { SidebarIconSlot, SidebarLink } from "../../layouts/SidebarLink";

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
      <h2 className="mb-1 px-3 text-xs font-semibold uppercase tracking-wide text-base-content/50">
        Lists
      </h2>

      {isError && (
        <p role="alert" className="text-sm text-error">
          Your lists could not be loaded.
        </p>
      )}

      <ul className="flex flex-col gap-1">
        {lists.map((list) => (
          <li key={list.id}>
            <SidebarLink to={`/lists/${list.id}`} icon="listBullet" label={list.name} />
          </li>
        ))}
      </ul>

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
