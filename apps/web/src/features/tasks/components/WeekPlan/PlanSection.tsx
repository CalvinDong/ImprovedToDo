import { useId, useState, type ComponentProps } from "react";
import { useIsPinnedOverContent } from "../../hooks/useScrollEdges";
import ScrollFade from "../ScrollFade";
import { DEFAULT_SORT, sortTasks } from "../../model/taskSort";
import TaskCard from "../TaskList/TaskCard";
import AddTaskInput from "../AddTaskInput";
import SortableTaskList from "../SortableTaskList";
import TaskSortDropdown from "../TaskSortDropdown";

interface Props
  extends Omit<ComponentProps<typeof SortableTaskList>, "isSortable"> {
  title: string;
  subtitle: string;
  emptyText: string;
  addLabel: string;
  /** Leave out for a section that is always open */
  collapse?: { isCollapsed: boolean; onToggle: () => void };
  /**
   * Where the heading pins as the page scrolls in this area: just below the
   * page's own sticky title.
   */
  sticky: { top: number; scroller: HTMLElement | null };
  onAdd: (title: string, openPanel: boolean) => void;
}

export default function PlanSection({
  title,
  subtitle,
  emptyText,
  addLabel,
  tasks,
  today,
  collapse,
  sticky,
  onAdd,
  ...listProps
}: Props) {
  const contentId = useId();
  const [heading, setHeading] = useState<HTMLDivElement | null>(null);
  const isPinned = useIsPinnedOverContent(heading, sticky.scroller);
  const [sort, setSort] = useState(DEFAULT_SORT);
  const completedCount = tasks.filter((task) => task.completed).length;
  const isAllDone = tasks.length > 0 && completedCount === tasks.length;

  return (
    // The space between sections is in the heading's top padding rather than
    // after a section, so the next heading takes over just as this one is
    // pushed off by its section's end.
    <section className="flex flex-col" aria-label={title}>
      {/* Covers the page's padding, like the title. Raised while its sort menu
          is open, so the next section's heading doesn't cover the menu. */}
      <div
        ref={setHeading}
        data-section-heading
        className="sticky z-40 -mx-6 bg-base-300 px-6 pt-8 pb-3 focus-within:z-[45]"
        style={{ top: sticky.top }}
      >
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-3 gap-y-2">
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
        <div className="ml-auto flex flex-wrap items-center justify-end gap-x-3 gap-y-2 text-sm">
          <div>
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
          {tasks.length > 0 && !collapse?.isCollapsed && (
            <TaskSortDropdown label={title} sort={sort} onSortChange={setSort} />
          )}
        </div>
      </div>
      {/* Tasks blur and fade as they scroll up under the pinned heading. */}
      <ScrollFade edge="top" visible={isPinned} background="base-300" />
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

        <SortableTaskList
          tasks={sortTasks(tasks, sort, today)}
          today={today}
          isSortable={sort.field === "default"}
          {...listProps}
        />

        <TaskCard>
          <AddTaskInput label={addLabel} onAdd={onAdd} />
        </TaskCard>
      </div>
    </section>
  );
}
