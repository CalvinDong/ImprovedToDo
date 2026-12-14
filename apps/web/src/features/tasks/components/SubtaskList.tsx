import { useCallback, useRef, useState } from "react";
import { DragDropProvider, type DragEndEvent } from "@dnd-kit/react";
import { isSortableOperation, useSortable } from "@dnd-kit/react/sortable";
import type { UpdateSubtaskRequest } from "@todo/contracts";
import {
  useCreateSubtaskMutation,
  useDeleteSubtaskMutation,
  useMoveSubtaskMutation,
  useUpdateSubtaskMutation,
} from "../hooks/useSubtaskMutations";
import { useAutoResizeTextarea } from "../hooks/useAutoResizeTextArea";
import { getLateSubtasks, getSubtaskMove, sortSubtasks } from "../model/subtasks";
import type { SubtaskViewModel, TaskViewModel } from "../model/taskTypes";
import Checkbox from "./TaskCheckbox";
import { DueDateText } from "./DueDateLabel";
import { formatDueDate } from "../model/taskPlan";
import LateSubtaskWarning from "./LateSubtaskWarning";
import TaskProgress from "./TaskProgress";

const MAX_TITLE_LENGTH = 100;

/** Controls that stay out of the way until the row is hovered or tabbed into. */
const REVEAL_ON_ROW =
  "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100";

interface Props {
  list: string;
  task: TaskViewModel;
  today: string;
  /** True while the task itself hasn't been saved yet */
  disabled?: boolean;
}

export default function SubtaskList({ list, task, today, disabled }: Props) {
  const createSubtask = useCreateSubtaskMutation(list, task.id);
  const updateSubtask = useUpdateSubtaskMutation(list, task.id);
  const moveSubtask = useMoveSubtaskMutation(list, task.id);
  const deleteSubtask = useDeleteSubtaskMutation(list, task.id);
  const mutations = [createSubtask, updateSubtask, moveSubtask, deleteSubtask];

  const [newTitle, setNewTitle] = useState("");
  const [failedMoves, setFailedMoves] = useState(0);
  const subtasks = sortSubtasks(task.subtasks);
  const { taskDueDate, late } = getLateSubtasks(task, today);
  const lateWarning =
    taskDueDate && `Due after the task (${formatDueDate(taskDueDate, today)})`;

  function addSubtask() {
    const title = newTitle.trim();
    if (!title) return;
    createSubtask.mutate({ title });
    setNewTitle("");
  }

  function handleDragEnd(event: Parameters<DragEndEvent>[0]) {
    if (event.canceled || !isSortableOperation(event.operation)) return;

    const { source } = event.operation;
    if (!source || source.initialIndex === source.index) return;

    moveSubtask.mutate(getSubtaskMove(subtasks, source.initialIndex, source.index), {
      onError: () => setFailedMoves((count) => count + 1),
    });
  }

  return (
    <section className="flex flex-col gap-2" aria-label="Subtasks">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-semibold">Subtasks</h3>
        <TaskProgress task={task} />
      </div>

      {mutations.some((mutation) => mutation.isError) && (
        <div role="alert" className="flex items-center justify-between gap-2 text-sm text-error">
          <span>The subtask change could not be saved. Please try again.</span>
          <button
            type="button"
            className="btn btn-xs btn-ghost"
            onClick={() => mutations.forEach((mutation) => mutation.reset())}
          >
            Dismiss
          </button>
        </div>
      )}

      {/* dnd-kit moves the elements itself. If a move fails, the key makes React
          render the list afresh, as in SortableTaskList. */}
      <DragDropProvider key={failedMoves} onDragEnd={handleDragEnd}>
        <ul className="flex flex-col">
          {subtasks.map((subtask, index) => (
            <SubtaskRow
              key={subtask.id}
              subtask={subtask}
              index={index}
              today={today}
              lateWarning={
                late.some(({ id }) => id === subtask.id) ? lateWarning || undefined : undefined
              }
              onUpdate={(data) => updateSubtask.mutate({ subtaskId: subtask.id, data })}
              onDelete={() => deleteSubtask.mutate(subtask.id)}
            />
          ))}
        </ul>
      </DragDropProvider>

      {/* Plain like the notes field rather than a boxed input. The "+" and the
          text line up with the subtasks' checkboxes and titles, after the space
          their drag handles take. */}
      <label className="flex cursor-text items-start gap-3 py-1.5 pl-8">
        <span
          className="flex size-5 shrink-0 items-center justify-center text-base-content/40"
          aria-hidden="true"
        >
          +
        </span>
        <input
          type="text"
          className="min-w-0 flex-1 bg-transparent p-0 text-sm leading-5 outline-none disabled:cursor-not-allowed"
          aria-label="Add a subtask"
          placeholder="Add a subtask"
          maxLength={MAX_TITLE_LENGTH}
          value={newTitle}
          disabled={disabled}
          onChange={(e) => setNewTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addSubtask();
            }
            if (e.key === "Escape") setNewTitle("");
          }}
        />
      </label>
    </section>
  );
}

interface RowProps {
  subtask: SubtaskViewModel;
  index: number;
  today: string;
  onUpdate: (data: UpdateSubtaskRequest) => void;
  onDelete: () => void;
  /** Says why, when the subtask is due after its task */
  lateWarning?: string;
}

function SubtaskRow({ subtask, index, today, onUpdate, onDelete, lateWarning }: RowProps) {
  // Until the server has saved it, the subtask has no real id to change it by.
  const isSaving = !!subtask.isOptimistic;
  const name = `subtask "${subtask.title}"`;

  const [element, setElement] = useState<Element | null>(null);
  const handleRef = useRef<HTMLButtonElement | null>(null);
  const { isDragging } = useSortable({
    id: subtask.id,
    index,
    element,
    handle: handleRef,
    disabled: isSaving,
  });

  // The title wraps onto as many lines as it needs, re-measured as it is typed
  // and whenever the panel's width changes.
  const rowRef = useRef<HTMLLIElement | null>(null);
  const titleRef = useRef<HTMLTextAreaElement | null>(null);
  const resizeTitle = useAutoResizeTextarea({
    textareaRef: titleRef,
    containerRef: rowRef,
    value: subtask.title,
  });
  const setRow = useCallback((row: HTMLLIElement | null) => {
    rowRef.current = row;
    setElement(row);
  }, []);

  function resetTitle(textarea: HTMLTextAreaElement) {
    textarea.value = subtask.title;
    resizeTitle();
  }

  function saveTitle(textarea: HTMLTextAreaElement) {
    // A title is one line of text, only shown wrapped, so pasted line breaks
    // become spaces.
    const title = textarea.value.replace(/[\r\n]+/g, " ").trim();
    if (!title) {
      resetTitle(textarea);
      return;
    }
    if (title !== subtask.title) onUpdate({ title });
  }

  return (
    <li
      ref={setRow}
      data-shadow={isDragging || undefined}
      // Reaches into the panel's margin, like the plan options, so that the
      // drag handle lines up with the task's checkbox and the delete button
      // with the panel's close button.
      className="group -mx-3 flex items-start gap-1.5 rounded-field px-3 py-1.5 hover:bg-base-200 focus-within:bg-base-200"
    >
      {/* Each control sits in a box one line of text tall, so that it lines up
          with the first line of a wrapped title. */}
      {/* As wide as the task's own checkbox, so that it sits in the same column. */}
      <div className="mr-0.5 flex h-5 w-6 shrink-0 items-center justify-center">
        <button
          ref={handleRef}
          type="button"
          className={`cursor-grab text-xs text-base-content/40 ${REVEAL_ON_ROW}`}
          aria-label={`Drag ${name}`}
          disabled={isSaving}
        >
          ⋮⋮
        </button>
      </div>
      <div className="mr-1.5 flex h-5 shrink-0 items-center">
        <Checkbox
          size="sm"
          label={`Complete ${name}`}
          checked={subtask.completed}
          disabled={isSaving}
          onChange={(completed) => onUpdate({ completed })}
        />
      </div>
      {/* Uncontrolled, and keyed by the saved title, so that an edit from the
          server replaces whatever was being typed. */}
      <textarea
        key={subtask.title}
        ref={titleRef}
        rows={1}
        className={`min-w-0 flex-1 resize-none overflow-hidden bg-transparent p-0 text-sm leading-5 wrap-break-word outline-none ${
          subtask.completed ? "text-base-content/50 line-through" : ""
        }`}
        aria-label={`Title of ${name}`}
        defaultValue={subtask.title}
        maxLength={MAX_TITLE_LENGTH}
        disabled={isSaving}
        onInput={resizeTitle}
        onBlur={(e) => saveTitle(e.currentTarget)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            e.currentTarget.blur();
          }
          if (e.key === "Escape") {
            resetTitle(e.currentTarget);
            e.currentTarget.blur();
          }
        }}
      />
      <div className="flex h-5 shrink-0 items-center">
        <SubtaskDueDate
          name={name}
          dueDate={subtask.dueDate ?? null}
          completed={subtask.completed}
          today={today}
          lateWarning={lateWarning}
          disabled={isSaving}
          onChange={(dueDate) => onUpdate({ dueDateSet: true, dueDate })}
        />
      </div>
      <div className="flex h-5 shrink-0 items-center">
        <button
          type="button"
          className={`btn btn-ghost btn-xs btn-square text-base-content/50 ${REVEAL_ON_ROW}`}
          aria-label={`Delete ${name}`}
          disabled={isSaving}
          onClick={onDelete}
        >
          ✕
        </button>
      </div>
    </li>
  );
}

interface DueDateProps {
  name: string;
  dueDate: string | null;
  completed: boolean;
  today: string;
  lateWarning?: string;
  disabled: boolean;
  onChange: (dueDate: string | null) => void;
}

/**
 * A subtask's due date, worded like a task's. Without one there is only a
 * calendar icon. Either opens the browser's date picker, and a pick is saved
 * straight away.
 */
function SubtaskDueDate({
  name,
  dueDate,
  completed,
  today,
  lateWarning,
  disabled,
  onChange,
}: DueDateProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  function openPicker() {
    const input = inputRef.current;
    if (!input) return;
    try {
      input.showPicker();
    } catch {
      // Not every browser can open the picker; the date can still be typed in.
      input.focus();
    }
  }

  return (
    <div className="relative flex shrink-0 items-center">
      <button
        type="button"
        className={
          dueDate
            ? "flex cursor-pointer items-center gap-1 rounded-field px-1 hover:bg-base-300"
            : `btn btn-ghost btn-xs btn-square text-base-content/50 ${REVEAL_ON_ROW}`
        }
        aria-label={dueDate ? undefined : `Set due date of ${name}`}
        disabled={disabled}
        onClick={openPicker}
      >
        {dueDate ? (
          <>
            <span className="sr-only">Change due date of {name}: </span>
            {lateWarning && <LateSubtaskWarning label={lateWarning} />}
            <DueDateText
              dueDate={dueDate}
              today={today}
              completed={completed}
              highlightDueToday
              isFlagged={!!lateWarning}
            />
          </>
        ) : (
          <svg
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth={1.5}
            stroke="currentColor"
            className="size-4"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5"
            />
          </svg>
        )}
      </button>
      {/* Hidden, but positioned here so that the picker opens next to the date. */}
      <input
        ref={inputRef}
        type="date"
        className="sr-only bottom-0 right-0"
        tabIndex={-1}
        aria-label={`Due date of ${name}`}
        value={dueDate ?? ""}
        min={today}
        max="9999-12-31"
        disabled={disabled}
        onChange={(e) => {
          // Past and half-typed dates are invalid. Clearing is done with the button.
          if (e.target.validity.valid && e.target.value) onChange(e.target.value);
        }}
      />
      {dueDate && (
        <button
          type="button"
          className={`btn btn-ghost btn-xs btn-square text-base-content/50 ${REVEAL_ON_ROW}`}
          aria-label={`Clear due date of ${name}`}
          disabled={disabled}
          onClick={() => onChange(null)}
        >
          ×
        </button>
      )}
    </div>
  );
}
