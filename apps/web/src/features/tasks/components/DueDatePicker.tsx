import { useEffect, useRef, useState } from "react";

interface Props {
  value: string | null;
  min: string;
  canClear: boolean;
  disabled?: boolean;
  onChange: (dueDate: string | null) => void;
}

export default function DueDatePicker({
  value,
  min,
  canClear,
  disabled,
  onChange,
}: Props) {
  const [draft, setDraft] = useState<string | null>(null);

  // A date being typed passes through other valid dates, so typed dates are
  // only saved once the user is done. Calendar picks are saved immediately.
  const isTypingRef = useRef(false);
  const pendingRef = useRef<string | null | undefined>(undefined);

  function savePending() {
    const pending = pendingRef.current;
    pendingRef.current = undefined;
    if (pending !== undefined && pending !== value) onChange(pending);
  }

  // Clicking the page background closes the panel without a blur event.
  const savePendingRef = useRef(savePending);
  useEffect(() => {
    savePendingRef.current = savePending;
  });
  useEffect(() => () => savePendingRef.current(), []);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="flex shrink-0 items-center gap-2 whitespace-nowrap text-sm">
        Due date
        <input
          type="date"
          className="input input-sm w-36"
          value={draft ?? value ?? ""}
          min={min}
          max="9999-12-31"
          disabled={disabled}
          onPointerDown={() => {
            isTypingRef.current = false;
          }}
          onKeyDown={(e) => {
            isTypingRef.current = true;
            if (e.key === "Enter") savePending();
          }}
          onChange={(e) => {
            const next = e.target.value;
            setDraft(next);
            // Past and half-typed dates are invalid; an emptied field is not.
            pendingRef.current = e.target.validity.valid ? next || null : undefined;
            if (!isTypingRef.current) savePending();
          }}
          onBlur={() => {
            savePending();
            setDraft(null);
          }}
        />
      </label>
      {canClear && (
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          aria-label="Clear due date"
          disabled={disabled}
          onClick={() => {
            setDraft(null);
            onChange(null);
          }}
        >
          Clear
        </button>
      )}
    </div>
  );
}
