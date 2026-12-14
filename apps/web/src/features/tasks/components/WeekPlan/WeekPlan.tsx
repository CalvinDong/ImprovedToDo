import { useState } from "react";
import { useOutletContext } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { tasksQueryOptions } from "../../api/taskQueries";
import { useCompleteTaskMutation } from "../../hooks/useCompleteTaskMutation";
import { useCreateTaskMutation } from "../../hooks/useCreateTaskMutation";
import { useToday } from "../../hooks/useToday";
import { LexoRank } from "../../model/lexoRank";
import {
  addDays,
  fromDateKey,
  getTaskPlan,
  getWeekStart,
  toPlanDates,
} from "../../model/taskPlan";
import type {
  AppShellOutletContext,
  TaskPlan,
  TaskViewModel,
} from "../../model/taskTypes";
import PlanSection from "./PlanSection";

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

  const today = useToday();
  const weekStart = getWeekStart(today);

  const { data: tasks = [], isLoading, isError, error } = useQuery(
    tasksQueryOptions(list)
  );
  // A task opened while it is still being created is selected by its client id.
  const createTaskMutation = useCreateTaskMutation(list, {
    onSuccess: (newTask, { clientId }) =>
      setSelectedTaskId((current) => (current === clientId ? newTask.id : current)),
    onError: (_error, { clientId }) => {
      setSelectedTaskId((current) => (current === clientId ? null : current));
      setSelectedTaskPanelKey((current) => (current === clientId ? null : current));
    },
  });
  const completeTaskMutation = useCompleteTaskMutation(list);

  if (isLoading) {
    return <div>Loading tasks...</div>;
  }

  if (isError) {
    return <div>{error instanceof Error ? error.message : "Failed to load tasks."}</div>;
  }

  function addTask(title: string, plan: TaskPlan, openPanel: boolean) {
    const clientId = crypto.randomUUID();

    if (openPanel) {
      setSelectedTaskId(clientId);
      setSelectedTaskPanelKey(clientId);
    }

    createTaskMutation.mutate({
      clientId,
      title,
      description: null,
      listId: "",
      lexoRank: LexoRank.between(tasks.at(-1)?.lexoRank),
      ...toPlanDates(plan, today),
    });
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

  const sectionProps = {
    today,
    onOpen: toggleTaskPanel,
    onComplete: (id: string, completed: boolean) =>
      completeTaskMutation.mutate({ id, completed: { completed } }),
  };

  const errorMessage = createTaskMutation.isError
    ? "The task could not be added. Please try again."
    : completeTaskMutation.isError
      ? "The task could not be updated. Please try again."
      : null;

  const dayAndMonth = { day: "numeric", month: "short" } as const;

  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-4xl font-bold">The Week</h1>

      {errorMessage && (
        <div role="alert" className="alert alert-error">
          <span>{errorMessage}</span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              createTaskMutation.reset();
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
        tasks={tasks.filter((task) => getTaskPlan(task, today) === "today")}
        onAdd={(title, openPanel) => addTask(title, "today", openPanel)}
        {...sectionProps}
      />

      <PlanSection
        title="This week"
        subtitle={`${formatDate(weekStart, dayAndMonth)} – ${formatDate(addDays(weekStart, 6), dayAndMonth)}`}
        emptyText="Nothing else planned for this week."
        addLabel="Add a task for this week"
        tasks={tasks.filter((task) => getTaskPlan(task, today) === "week")}
        collapse={{ isCollapsed: isWeekCollapsed, onToggle: toggleWeekSection }}
        onAdd={(title, openPanel) => addTask(title, "week", openPanel)}
        {...sectionProps}
      />
    </div>
  );
}
