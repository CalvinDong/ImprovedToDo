import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { SidebarIconSlot } from "../../layouts/SidebarLink";
import { LIST_NAME_MAX_LENGTH } from "./listRules";
import { useCreateListMutation } from "./useListMutations";

interface Props {
  /** The folder to make lists in; the top level when left out */
  folderId?: string | null;
  /** Names the field for screen readers, as there may be one per folder */
  label: string;
}

/**
 * Makes a new list on Enter and opens it. Plain like "Add a subtask" in the task
 * panel rather than a boxed input, and always there, so there is nothing to open
 * first. Unshaded, so the only shaded row is the list being shown; it brightens
 * on hover instead.
 */
export default function NewListField({ folderId = null, label }: Props) {
  const navigate = useNavigate();
  const createListMutation = useCreateListMutation();
  const [name, setName] = useState("");

  function addList() {
    const trimmed = name.trim();
    if (!trimmed) return;
    createListMutation.mutate(
      { name: trimmed, folderId },
      { onSuccess: (list) => navigate(`/lists/${list.id}`) }
    );
    setName("");
  }

  return (
    <>
      {/* The "+" sits in the icon column, so the name lines up with the lists'. */}
      <label className="group flex cursor-text items-center gap-3 px-3 py-2 text-sm">
        <span className="text-base-content/40 transition-colors group-hover:text-base-content/70">
          <SidebarIconSlot icon="plus" />
        </span>
        <input
          type="text"
          className="min-w-0 flex-1 bg-transparent p-0 outline-none placeholder:text-base-content/50
                     group-hover:placeholder:text-base-content/75"
          placeholder="New list"
          aria-label={label}
          maxLength={LIST_NAME_MAX_LENGTH}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addList();
            }
            if (e.key === "Escape") {
              setName("");
              e.currentTarget.blur();
            }
          }}
        />
      </label>

      {createListMutation.isError && (
        <p role="alert" className="px-3 text-sm text-error">
          The list could not be created. Please try again.
        </p>
      )}
    </>
  );
}
