import { useMemo, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { settingsQueryOptions } from "../../../settings/settingsApi";
import { tasksQueryOptions } from "../../api/taskQueries";
import { useAddTask } from "../../hooks/useAddTask";
import { useCompleteTaskMutation } from "../../hooks/useCompleteTaskMutation";
import { usePlanTask } from "../../hooks/usePlanTask";
import { useReorderTaskMutation } from "../../hooks/useReorderTaskMutation";
import { useToday } from "../../hooks/useToday";
import { findScrollParent, useElementHeight } from "../../hooks/useScrollEdges";
import {
  addDays,
  fromDateKey,
  getTaskPlan,
  getWeekStart,
  isFinishedFromEarlierDay,
  toPlanDates,
} from "../../model/taskPlan";
import { getWeekTasks } from "../../model/taskOrder";
import type { AppShellOutletContext, TaskViewModel } from "../../model/taskTypes";
import PlanSection from "./PlanSection";
import TaskListSkeleton from "../TaskListSkeleton";

const WEEK_COLLAPSED_KEY = "week_section_collapsed";

interface Props {
  list: string;
}

function formatDate(key: string, options: Intl.DateTimeFormatOptions) {
  return fromDateKey(key).toLocaleDateString("en-AU", options);
}

export default function WeekPlan({ list }: Props) {
  const { selectedTaskId, setSelectedTaskId, setSelectedTaskPanelKey } =
    useOutletContext<AppShellOutletContext>();

  const [isWeekCollapsed, setIsWeekCollapsed] = useState(
    () => localStorage.getItem(WEEK_COLLAPSED_KEY) === "true"
  );

  // The title stays at the top as the page scrolls, and each section's heading
  // pins just below it, so the page and the list in view are always named.
  const [titleBar, setTitleBar] = useState<HTMLDivElement | null>(null);
  const titleHeight = useElementHeight(titleBar);
  const scroller = useMemo(() => (titleBar ? findScrollParent(titleBar) : null), [titleBar]);

  const today = useToday();
  const weekStart = getWeekStart(today);

  const { data: tasks = [], isLoading, isLoadingError, error } = useQuery(
    tasksQueryOptions(list)
  );
  const {
    data: settings,
    isPending: isSettingsPending,
    failureCount: settingsFailureCount,
  } = useQuery(settingsQueryOptions);
  const addTaskMutation = useAddTask(list);
  const completeTaskMutation = useCompleteTaskMutation(list);
  const planTaskMutation = usePlanTask(list, today);
  const reorderTaskMutation = useReorderTaskMutation(list);

  // Waits for the settings, so that tasks don't appear and then vanish. If they
  // can't be loaded, the tasks are shown as if nothing had been changed.
  if (isLoading || (isSettingsPending && settingsFailureCount === 0)) {
    return <TaskListSkeleton title="The Week" />;
  }

  if (isLoadingError) {
    return <div>{error instanceof Error ? error.message : "Failed to load tasks."}</div>;
  }

  function toggleWeekSection() {
    const isCollapsed = !isWeekCollapsed;
    setIsWeekCollapsed(isCollapsed);
    localStorage.setItem(WEEK_COLLAPSED_KEY, String(isCollapsed));
  }

  function toggleTaskPanel(task: TaskViewModel) {
    const isOpen = task.id === selectedTaskId;
    setSelectedTaskId(isOpen ? null : task.id);
    setSelectedTaskPanelKey(isOpen ? null : task.clientId ?? task.id);
  }

  const weekTasks = getWeekTasks(tasks, weekStart);
  const keepFinishedTasks = settings?.keepFinishedTasksInWeek ?? true;

  const sectionProps = {
    sticky: { top: titleHeight, scroller },
    order: "week" as const,
    allTasks: weekTasks,
    showList: true,
    today,
    onMove: reorderTaskMutation.mutate,
    onOpen: toggleTaskPanel,
    onComplete: (id: string, completed: boolean) =>
      completeTaskMutation.mutate({ id, completed: { completed } }),
  };

  const errorMessage = addTaskMutation.isError
    ? "The task could not be added. Please try again."
    : planTaskMutation.isError || reorderTaskMutation.isError
      ? "The task could not be moved. Please try again."
      : completeTaskMutation.isError
        ? "The task could not be updated. Please try again."
        : null;

  const dayAndMonth = { day: "numeric", month: "short" } as const;

  return (
    <div className="flex flex-col">
      {/* Covers the page's padding, so the title stays put once it sticks. */}
      <div
        ref={setTitleBar}
        className="sticky top-0 z-50 -mx-6 -mt-6 bg-base-300 px-6 pt-6"
      >
        <h1 className="text-4xl font-bold">The Week</h1>
      </div>

      {errorMessage && (
        <div role="alert" className="alert alert-error mt-6">
          <span>{errorMessage}</span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              addTaskMutation.reset();
              planTaskMutation.reset();
              reorderTaskMutation.reset();
              completeTaskMutation.reset();
            }}
          >
            Dismiss
          </button>
        </div>
      )}

      <PlanSection
        title="Today"
        subtitle={formatDate(today, { weekday: "long", ...dayAndMonth })}
        emptyText="Nothing planned for today. Add a task, or open one from this week and set it to Today."
        addLabel="Add a task for today"
        tasks={weekTasks.filter((task) => getTaskPlan(task, today) === "today")}
        onAdd={(title, openPanel) =>
          addTaskMutation.addTask(title, openPanel, toPlanDates("today", today))
        }
        {...sectionProps}
      />

      <PlanSection
        title="This week"
        subtitle={`${formatDate(weekStart, dayAndMonth)} – ${formatDate(addDays(weekStart, 6), dayAndMonth)}`}
        emptyText="Nothing else planned for this week."
        addLabel="Add a task for this week"
        tasks={weekTasks.filter(
          (task) =>
            getTaskPlan(task, today) === "week" &&
            (keepFinishedTasks || !isFinishedFromEarlierDay(task, today))
        )}
        onAddToToday={(taskId) => planTaskMutation.planTask(taskId, "today")}
        collapse={{ isCollapsed: isWeekCollapsed, onToggle: toggleWeekSection }}
        onAdd={(title, openPanel) =>
          addTaskMutation.addTask(title, openPanel, toPlanDates("week", today))
        }
        {...sectionProps}
      />
    </div>
  );
}
