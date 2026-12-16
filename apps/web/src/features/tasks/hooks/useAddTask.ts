import { useQueryClient } from "@tanstack/react-query";
import { useOutletContext } from "react-router-dom";
import type { TaskPlanDates } from "@todo/contracts";
import { tasksQueryOptions } from "../api/taskQueries";
import { LexoRank } from "../model/lexoRank";
import { getRankAtEndOfWeek } from "../model/taskOrder";
import { addDays } from "../model/taskPlan";
import type { AppShellOutletContext } from "../model/taskTypes";
import { useCreateTaskMutation } from "./useCreateTaskMutation";

/**
 * Adds tasks to the end of the list and of their week, optionally opening them in the side panel.
 * @param todoListId The user's own list to add them to; none when left out
 */
export function useAddTask(list: string, todoListId?: string) {
  const queryClient = useQueryClient();
  const { setSelectedTaskId, setSelectedTaskPanelKey } =
    useOutletContext<AppShellOutletContext>();

  // A task opened while it is still being created is selected by its client id.
  // These callbacks belong here rather than in mutate(), which only runs them
  // for the latest task when several are added quickly.
  const { mutate, isError, reset } = useCreateTaskMutation(list, {
    onSuccess: (newTask, { clientId }) =>
      setSelectedTaskId((current) => (current === clientId ? newTask.id : current)),
    onError: (_error, { clientId }) => {
      setSelectedTaskId((current) => (current === clientId ? null : current));
      setSelectedTaskPanelKey((current) => (current === clientId ? null : current));
    },
  });

  function addTask(title: string, openPanel: boolean, planDates?: TaskPlanDates) {
    const clientId = crypto.randomUUID();
    const tasks = queryClient.getQueryData(tasksQueryOptions(list).queryKey) ?? [];
    const weekStart = planDates?.plannedWeekStart;

    if (openPanel) {
      setSelectedTaskId(clientId);
      setSelectedTaskPanelKey(clientId);
    }

    mutate({
      clientId,
      title,
      description: null,
      todoListId: todoListId ?? null,
      lexoRank: LexoRank.between(tasks.at(-1)?.lexoRank),
      ...(weekStart && {
        weekLexoRank: getRankAtEndOfWeek(tasks, weekStart),
        // A planned task is due by its planned day, or the end of its week.
        dueDate: planDates?.plannedDate ?? addDays(weekStart, 6),
      }),
      ...planDates,
    });
  }

  return { addTask, isError, reset };
}
