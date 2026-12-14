import { fromDateKey, getDueDate } from "../model/taskPlan";
import type { TaskViewModel } from "../model/taskTypes";

interface Props {
  task: TaskViewModel;
  today: string;
}

function formatDueDate(dueDate: string, today: string) {
  const isThisYear = dueDate.slice(0, 4) === today.slice(0, 4);

  return fromDateKey(dueDate)
    .toLocaleDateString("en-AU", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: isThisYear ? undefined : "numeric",
    })
    .replace(",", "");
}

export default function DueDateLabel({ task, today }: Props) {
  const dueDate = getDueDate(task, today);
  if (!dueDate) return null;

  const isOverdue = !task.completed && dueDate < today;

  if (isOverdue) {
    return (
      <span className="text-xs font-semibold text-error">
        Overdue · {formatDueDate(dueDate, today)}
      </span>
    );
  }

  return (
    <span className="text-xs text-base-content/60">
      Due {dueDate === today ? "today" : formatDueDate(dueDate, today)}
    </span>
  );
}
