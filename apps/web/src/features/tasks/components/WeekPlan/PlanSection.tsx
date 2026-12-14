import { useId } from "react";
import type { TaskViewModel } from "../../model/taskTypes";
import TaskCard from "../TaskList/TaskCard";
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
                <div className="min-w-0 flex-1">
                  <p
                    className={`card-title hover:cursor-default whitespace-pre-wrap wrap-anywhere leading-tight ${
                      task.completed ? "text-base-content/50 line-through" : ""
                    }`}
                  >
                    {task.title}
                  </p>
                  <DueDateLabel task={task} today={today} />
                </div>
              </div>
            </TaskCard>
          );
        })}

        <TaskCard>
          <input
            type="text"
            className="input shadow-none p-0 leading-none border-none bg-transparent w-full
                       focus:outline-none focus:ring-0 focus:border-none focus:shadow-none"
            placeholder={addLabel}
            aria-label={addLabel}
            maxLength={100}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              const value = e.currentTarget.value.trim();
              if (!value) return;
              onAdd(value, e.shiftKey);
              e.currentTarget.value = "";
            }}
          />
        </TaskCard>
      </div>
    </section>
  );
}
