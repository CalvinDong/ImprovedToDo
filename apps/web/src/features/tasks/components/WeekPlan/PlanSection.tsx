import { useId, type ComponentProps } from "react";
import TaskCard from "../TaskList/TaskCard";
import AddTaskInput from "../AddTaskInput";
import SortableTaskList from "../SortableTaskList";

interface Props extends ComponentProps<typeof SortableTaskList> {
  title: string;
  subtitle: string;
  emptyText: string;
  addLabel: string;
  /** Leave out for a section that is always open */
  collapse?: { isCollapsed: boolean; onToggle: () => void };
  onAdd: (title: string, openPanel: boolean) => void;
}

export default function PlanSection({
  title,
  subtitle,
  emptyText,
  addLabel,
  tasks,
  collapse,
  onAdd,
  ...listProps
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

        <SortableTaskList tasks={tasks} {...listProps} />

        <TaskCard>
          <AddTaskInput label={addLabel} onAdd={onAdd} />
        </TaskCard>
      </div>
    </section>
  );
}
