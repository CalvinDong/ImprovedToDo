import { getSubtaskProgress } from "../model/subtasks";
import type { TaskViewModel } from "../model/taskTypes";

interface Props {
  task: Pick<TaskViewModel, "subtasks">;
}

/**
 * How many of a task's subtasks are done, turning green with a tick once they
 * all are. Shows nothing for a task without any.
 */
export default function TaskProgress({ task }: Props) {
  const { done, total } = getSubtaskProgress(task);
  if (total === 0) return null;

  const isAllDone = done === total;
  const label = `${done} of ${total} subtasks done`;

  return (
    <div className="flex items-center gap-2" title={label}>
      <progress
        className={`progress h-1.5 w-24 ${isAllDone ? "progress-success" : "progress-primary"}`}
        value={done}
        max={total}
        aria-label={label}
      />
      {/* The bar's label already says it all; these just show it. */}
      <span
        className="flex items-center gap-1 text-xs text-base-content/60"
        aria-hidden="true"
      >
        {done}/{total}
        {isAllDone && (
          <svg
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth={2.5}
            stroke="currentColor"
            className="size-3.5 text-success"
            data-all-done-tick
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
          </svg>
        )}
      </span>
    </div>
  );
}
