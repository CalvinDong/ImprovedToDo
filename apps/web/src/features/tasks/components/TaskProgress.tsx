import { getSubtaskProgress } from "../model/subtasks";
import type { TaskViewModel } from "../model/taskTypes";

interface Props {
  task: Pick<TaskViewModel, "subtasks">;
}

/** How many of a task's subtasks are done. Shows nothing for a task without any. */
export default function TaskProgress({ task }: Props) {
  const { done, total } = getSubtaskProgress(task);
  if (total === 0) return null;

  const label = `${done} of ${total} subtasks done`;

  return (
    <div className="flex items-center gap-2" title={label}>
      <progress
        className="progress progress-primary h-1.5 w-24"
        value={done}
        max={total}
        aria-label={label}
      />
      <span className="text-xs text-base-content/60" aria-hidden="true">
        {done}/{total}
      </span>
    </div>
  );
}
