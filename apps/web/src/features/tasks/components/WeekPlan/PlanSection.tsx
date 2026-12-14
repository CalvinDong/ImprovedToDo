import { useId } from "react";
import { getDueDate } from "../../model/taskPlan";
import type { TaskViewModel } from "../../model/taskTypes";
import TaskCard from "../TaskList/TaskCard";
import AddTaskInput from "../AddTaskInput";
import Checkbox from "../TaskCheckbox";
import DueDateLabel from "../DueDateLabel";

interface Props {
  title: string;
  subtitle: string;
  emptyText: string;
  addLabel: string;
  tasks: TaskViewModel[];
  today: string;
  /** Leave out for a section that is always open */
  collapse?: { isCollapsed: boolean; onToggle: () => void };
  onAdd: (title: string, openPanel: boolean) => void;
  /** When given, tasks that are due or overdue are flagged and can be added to today */
  onAddToToday?: (taskId: string) => void;
  onOpen: (task: TaskViewModel) => void;
  onComplete: (taskId: string, completed: boolean) => void;
}

export default function PlanSection({
  title,
  subtitle,
  emptyText,
  addLabel,
  tasks,
  today,
  collapse,
  onAdd,
  onAddToToday,
  onOpen,
  onComplete,
}: Props) {
  const contentId = useId();
  const completedCount = tasks.filter((task) => task.completed).length;
  const isAllDone = tasks.length > 0 && completedCount === tasks.length;

  return (
    <section className="flex flex-col gap-3" aria-label={title}>
      <div className="flex items-baseline justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h2 className="text-2xl font-bold">
            {collapse ? (
              <button
                type="button"
                className="flex cursor-pointer items-center gap-2 rounded-sm
                           focus-visible:outline-2 focus-visible:outline-primary"
                aria-expanded={!collapse.isCollapsed}
                aria-controls={contentId}
                onClick={collapse.onToggle}
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                  strokeWidth={2.5}
                  stroke="currentColor"
                  className={`size-4 shrink-0 transition-transform ${
                    collapse.isCollapsed ? "" : "rotate-90"
                  }`}
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="m8.25 4.5 7.5 7.5-7.5 7.5"
                  />
                </svg>
                {title}
              </button>
            ) : (
              title
            )}
          </h2>
          <span className="text-sm text-base-content/60">{subtitle}</span>
        </div>
        <div className="shrink-0 text-sm">
          {tasks.length > 0 && !isAllDone && (
            <span className="text-base-content/60">
              {completedCount} of {tasks.length} done
            </span>
          )}
          {/* Always rendered, so screen readers announce the text when it appears. */}
          <span role="status">
            {isAllDone && (
              <span className="flex items-center gap-1 font-semibold text-green-700 dark:text-green-400">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                  strokeWidth={2}
                  stroke="currentColor"
                  className="size-5 shrink-0"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"
                  />
                </svg>
                All done
              </span>
            )}
          </span>
        </div>
      </div>

      {/* Hidden rather than unmounted, so a half-typed task isn't lost. */}
      <div
        id={contentId}
        className="flex flex-col gap-3"
        hidden={collapse?.isCollapsed}
      >
        {tasks.length === 0 && (
          <p className="text-sm text-base-content/60">{emptyText}</p>
        )}

        {tasks.map((task) => {
          // Until the server responds, the task only has a temporary client id.
          const isBeingCreated = task.id === task.clientId;
          const dueDate = getDueDate(task, today);
          const isDue = !task.completed && dueDate !== null && dueDate <= today;

          return (
            <TaskCard
              key={task.clientId ?? task.id}
              completed={task.completed}
              onClick={() => {
                if (!isBeingCreated) onOpen(task);
              }}
            >
              <div className="flex w-full min-w-0 items-center gap-3">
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
                    <DueDateLabel
                      task={task}
                      today={today}
                      highlightDueToday={!!onAddToToday}
                    />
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
          );
        })}

        <TaskCard>
          <AddTaskInput label={addLabel} onAdd={onAdd} />
        </TaskCard>
      </div>
    </section>
  );
}
