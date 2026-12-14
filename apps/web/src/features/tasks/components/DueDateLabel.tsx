import { formatDueDate, getDueDate } from "../model/taskPlan";
import type { TaskViewModel } from "../model/taskTypes";

interface Props {
  task: TaskViewModel;
  today: string;
  /** Also show a task that is due today in red */
  highlightDueToday?: boolean;
}

export default function DueDateLabel({ task, today, highlightDueToday }: Props) {
  const dueDate = getDueDate(task, today);
  if (!dueDate) return null;

  return (
    <DueDateText
      dueDate={dueDate}
      today={today}
      completed={task.completed}
      highlightDueToday={highlightDueToday}
    />
  );
}

interface DueDateTextProps {
  dueDate: string;
  today: string;
  /** A completed item is never shown as overdue */
  completed: boolean;
  /** Also show a date of today in red */
  highlightDueToday?: boolean;
  /** Show the date in red, as it needs attention for another reason */
  isFlagged?: boolean;
}

/** How a due date reads, for a task or a subtask alike. */
export function DueDateText({
  dueDate,
  today,
  completed,
  highlightDueToday,
  isFlagged,
}: DueDateTextProps) {
  const isOverdue = !completed && dueDate < today;

  if (isOverdue) {
    return (
      <span className="text-xs font-semibold text-error">
        Overdue · {formatDueDate(dueDate, today)}
      </span>
    );
  }

  const isHighlighted =
    isFlagged || (highlightDueToday && !completed && dueDate === today);

  return (
    <span
      className={`text-xs ${
        isHighlighted ? "font-semibold text-error" : "text-base-content/60"
      }`}
    >
      Due {dueDate === today ? "today" : formatDueDate(dueDate, today)}
    </span>
  );
}
