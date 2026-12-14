import { useEffect, useId, useRef, useState } from "react";
import {
  DEFAULT_SORT,
  TASK_SORT_OPTIONS,
  type SortDirection,
  type TaskSort,
} from "../model/taskSort";

interface Props {
  /** What is being sorted, for screen readers */
  label: string;
  sort: TaskSort;
  onSortChange: (sort: TaskSort) => void;
}

const DIRECTIONS: SortDirection[] = ["asc", "desc"];

export default function TaskSortDropdown({ label, sort, onSortChange }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const menuId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const isSorted = sort.field !== DEFAULT_SORT.field;
  const selectedOption = TASK_SORT_OPTIONS.find(({ field }) => field === sort.field);
  const directions = selectedOption?.directions;
  const otherDirection = sort.direction === "asc" ? "desc" : "asc";

  useEffect(() => {
    if (!isOpen) return;

    function closeIfOutside(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setIsOpen(false);
    }

    // Listens while capturing, as the pages stop some presses from bubbling up.
    document.addEventListener("pointerdown", closeIfOutside, true);
    return () => document.removeEventListener("pointerdown", closeIfOutside, true);
  }, [isOpen]);

  function close() {
    setIsOpen(false);
    triggerRef.current?.focus();
  }

  function choose(newSort: TaskSort) {
    onSortChange(newSort);
    close();
  }

  const buttonClass = `btn btn-sm join-item font-medium ${
    isSorted
      ? "border-primary/20 bg-primary/10 text-primary hover:bg-primary/20"
      : "border-base-300 bg-base-100"
  }`;

  return (
    <div
      ref={containerRef}
      role="group"
      aria-label={`Sort ${label}`}
      className={`dropdown dropdown-end ${isOpen ? "dropdown-open" : ""}`}
      onKeyDown={(e) => {
        if (e.key === "Escape" && isOpen) close();
      }}
      onBlur={(e) => {
        // Only when tabbing away. Pressing on something that can't be focused also
        // blurs, without a related target.
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) {
          setIsOpen(false);
        }
      }}
    >
      <div className="join">
        <button
          ref={triggerRef}
          type="button"
          className={buttonClass}
          aria-label={isSorted ? `Sort: ${selectedOption?.label}` : "Sort"}
          aria-expanded={isOpen}
          aria-controls={isOpen ? menuId : undefined}
          onClick={() => setIsOpen(!isOpen)}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth={2}
            stroke="currentColor"
            className="size-4"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M3 7.5 7.5 3m0 0L12 7.5M7.5 3v13.5m13.5 0L16.5 21m0 0L12 16.5m4.5 4.5V7.5"
            />
          </svg>
          {isSorted ? selectedOption?.label : "Sort"}
        </button>
        {directions && (
          <button
            type="button"
            className={`${buttonClass} px-2`}
            aria-label={`${directions[sort.direction]}. Switch to ${directions[otherDirection]}`}
            title={directions[sort.direction]}
            onClick={() => onSortChange({ ...sort, direction: otherDirection })}
          >
            {sort.direction === "asc" ? "↑" : "↓"}
          </button>
        )}
      </div>

      {isOpen && (
        <div
          id={menuId}
          className="dropdown-content z-100 mt-2 w-52 rounded-2xl border border-base-300 bg-base-100 p-2 shadow-lg"
        >
          <OptionGroup label="Sort by">
            {TASK_SORT_OPTIONS.map(({ field, label }) => (
              <Option
                key={field}
                label={label}
                isSelected={field === sort.field}
                onClick={() =>
                  choose(field === "default" ? DEFAULT_SORT : { ...sort, field })
                }
              />
            ))}
          </OptionGroup>

          {directions && (
            <>
              <div className="my-2 border-t border-base-300" />
              <OptionGroup label="Order">
                {DIRECTIONS.map((direction) => (
                  <Option
                    key={direction}
                    label={directions[direction]}
                    isSelected={direction === sort.direction}
                    onClick={() => choose({ ...sort, direction })}
                  />
                ))}
              </OptionGroup>
              <p className="px-3 pt-2 pb-1 text-xs text-base-content/60">
                Switch to My order to drag tasks.
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function OptionGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={label}>
      <div className="px-3 py-2 text-xs font-semibold text-base-content/60">{label}</div>
      <ul className="menu w-full gap-1 p-0">{children}</ul>
    </div>
  );
}

interface OptionProps {
  label: string;
  isSelected: boolean;
  onClick: () => void;
}

function Option({ label, isSelected, onClick }: OptionProps) {
  return (
    <li>
      <button
        type="button"
        aria-pressed={isSelected}
        className={`justify-between rounded-lg px-3 py-2 text-sm ${
          isSelected ? "bg-primary/10 font-semibold text-primary" : ""
        }`}
        onClick={onClick}
      >
        {label}
        {isSelected && <span aria-hidden="true">✓</span>}
      </button>
    </li>
  );
}
