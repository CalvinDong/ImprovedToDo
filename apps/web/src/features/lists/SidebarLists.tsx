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
  const [isAdding, setIsAdding] = useState(false);

  function addList(name: string) {
    createListMutation.mutate(name, {
      onSuccess: (list) => navigate(`/lists/${list.id}`),
    });
    setIsAdding(false);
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

      {isAdding ? (
        <input
          type="text"
          className="input input-sm mt-1 w-full"
          placeholder="List name"
          aria-label="New list name"
          maxLength={LIST_NAME_MAX_LENGTH}
          autoFocus
          onBlur={() => setIsAdding(false)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setIsAdding(false);
              return;
            }
            if (e.key !== "Enter") return;
            const name = e.currentTarget.value.trim();
            if (name) addList(name);
          }}
        />
      ) : (
        <button
          type="button"
          className="mt-1 flex items-center gap-1.5 rounded-field px-2 py-1 text-left text-sm text-base-content/60
                     transition-colors hover:bg-base-200 hover:text-base-content"
          onClick={() => setIsAdding(true)}
        >
          <span aria-hidden="true" className="text-base leading-none">+</span>
          New list
        </button>
      )}

      {createListMutation.isError && (
        <p role="alert" className="mt-1 text-sm text-error">
          The list could not be created. Please try again.
        </p>
      )}
    </nav>
  );
}
