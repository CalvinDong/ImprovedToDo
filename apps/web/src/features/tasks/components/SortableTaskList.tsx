import { useRef, useState } from "react";
import { DragDropProvider, type DragEndEvent } from "@dnd-kit/react";
import { isSortableOperation, useSortable } from "@dnd-kit/react/sortable";
import type { TaskOrder } from "@todo/contracts";
import { getDueDate } from "../model/taskPlan";
import { getTaskMove, type TaskMove } from "../model/taskOrder";
import type { TaskViewModel } from "../model/taskTypes";
import TaskCard from "./TaskList/TaskCard";
import Checkbox from "./TaskCheckbox";
import DueDateLabel from "./DueDateLabel";
import TaskProgress from "./TaskProgress";
import LateSubtaskWarning from "./LateSubtaskWarning";
import { getLateSubtasks, lateSubtasksLabel } from "../model/subtasks";

interface CardProps {
  today: string;
  /** False when the list is sorted by something other than the user's own order */
  isSortable?: boolean;
  onOpen: (task: TaskViewModel) => void;
  onComplete: (taskId: string, completed: boolean) => void;
  /** When given, tasks that are due or overdue are flagged and can be added to today */
  onAddToToday?: (taskId: string) => void;
}

interface Props extends CardProps {
  /** The tasks to show, in order */
  tasks: TaskViewModel[];
  /** Which of the user's own orders dragging changes */
  order: TaskOrder;
  /** Every task with a place in that order, including any that aren't shown */
  allTasks: TaskViewModel[];
  onMove: (move: TaskMove, options: { onError: () => void }) => void;
}

export default function SortableTaskList({
  tasks,
  order,
  allTasks,
  onMove,
  ...cardProps
}: Props) {
  const [failedMoves, setFailedMoves] = useState(0);

  function handleDragEnd(event: Parameters<DragEndEvent>[0]) {
    if (event.canceled || !isSortableOperation(event.operation)) return;

    const { source } = event.operation;
    if (!source || source.initialIndex === source.index) return;

    onMove(
      getTaskMove(order, allTasks, tasks, source.initialIndex, source.index),
      { onError: () => setFailedMoves((count) => count + 1) }
    );
  }

  return (
    // dnd-kit moves the elements itself. If a move fails before React has rendered
    // it, React sees no change to undo, so the key makes it render the list afresh.
    <DragDropProvider key={failedMoves} onDragEnd={handleDragEnd}>
      {tasks.map((task, index) => (
        // Not clientId, which would keep the same card when a new task gets its
        // real id. dnd-kit never forgets a card's old id, and that stops later drags.
        <SortableTask
          key={task.id}
          task={task}
          index={index}
          {...cardProps}
        />
      ))}
    </DragDropProvider>
  );
}

interface SortableTaskProps extends CardProps {
  task: TaskViewModel;
  index: number;
}

function SortableTask({
  task,
  index,
  today,
  isSortable = true,
  onOpen,
  onComplete,
  onAddToToday,
}: SortableTaskProps) {
  // Until the server responds, the task only has a temporary client id.
  const isBeingCreated = task.id === task.clientId;
  const dueDate = getDueDate(task, today);
  const isDue = !task.completed && dueDate !== null && dueDate <= today;
  const lateSubtasks = getLateSubtasks(task, today).late;

  const [element, setElement] = useState<Element | null>(null);
  const handleRef = useRef<HTMLButtonElement | null>(null);
  const { isDragging } = useSortable({
    id: task.id,
    index,
    element,
    handle: handleRef,
    disabled: !isSortable || isBeingCreated,
  });

  return (
    <div ref={setElement} data-shadow={isDragging || undefined}>
      <TaskCard completed={task.completed} onClick={() => onOpen(task)}>
        <div className="flex w-full min-w-0 items-center gap-3">
          {/* Leftmost, as on subtasks, so it is clear of the checkbox. */}
          {isSortable && (
            <button
              ref={handleRef}
              type="button"
              className="shrink-0 cursor-grab"
              aria-label={`Drag "${task.title}"`}
            >
              ⋮⋮
            </button>
          )}
          <Checkbox
            checked={task.completed}
            onChange={(checked) => {
              if (!isBeingCreated) onComplete(task.id, checked);
            }}
          />
          {/* The button drops below the title when there is little room. */}
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2">
            <div className="min-w-0 grow basis-32">
              <p
                className={`card-title hover:cursor-default whitespace-pre-wrap wrap-anywhere leading-tight ${
                  task.completed ? "text-base-content/50 line-through" : ""
                }`}
              >
                {task.title}
              </p>
              {/* The progress drops below the date when the card is too narrow. */}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <DueDateLabel
                  task={task}
                  today={today}
                  highlightDueToday={!!onAddToToday}
                />
                <TaskProgress task={task} />
                {lateSubtasks.length > 0 && (
                  <LateSubtaskWarning label={lateSubtasksLabel(lateSubtasks.length)} />
                )}
              </div>
            </div>
            {onAddToToday && isDue && (
              <button
                type="button"
                className="btn btn-sm shrink-0"
                aria-label={`Add "${task.title}" to Today`}
                disabled={isBeingCreated}
                onClick={(e) => {
                  e.stopPropagation();
                  onAddToToday(task.id);
                }}
              >
                Add to Today
              </button>
            )}
          </div>
        </div>
      </TaskCard>
    </div>
  );
}
