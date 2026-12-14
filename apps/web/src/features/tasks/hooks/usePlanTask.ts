import { useQueryClient } from "@tanstack/react-query";
import type { UpdateTaskRequest } from "@todo/contracts";
import { tasksQueryOptions } from "../api/taskQueries";
import { getRankAtEndOfWeek } from "../model/taskOrder";
import {
  getTaskPlan,
  toClearedDueDateUpdate,
  toDueDateUpdate,
  toPlanUpdate,
} from "../model/taskPlan";
import type { TaskPlan, TaskViewModel } from "../model/taskTypes";
import { useUpdateTaskMutation } from "./useUpdateTaskMutation";

export function usePlanTask(list: string, today: string) {
  const queryClient = useQueryClient();
  const { mutate, isError, reset } = useUpdateTaskMutation(list);

  /** A rank at the end of the task's new section or week, if that is changing. */
  function getNewWeekRank(taskId: string, data: UpdateTaskRequest) {
    if (!data.planSet || !data.plannedWeekStart) return undefined;

    const tasks = queryClient.getQueryData(tasksQueryOptions(list).queryKey) ?? [];
    const task = tasks.find(({ id }) => id === taskId);
    const staysInPlace =
      task?.plannedWeekStart === data.plannedWeekStart &&
      getTaskPlan(task, today) === getTaskPlan(data, today);

    return staysInPlace
      ? undefined
      : getRankAtEndOfWeek(tasks, data.plannedWeekStart);
  }

  function update(taskId: string, data: UpdateTaskRequest) {
    const weekLexoRank = getNewWeekRank(taskId, data);

    mutate(
      { taskId, data: { ...data, ...(weekLexoRank && { weekLexoRank }) } },
      {
        // Clicking a plan button can also blur-save the title. Refetch so the
        // response to that save can't leave the old dates on screen.
        onSettled: () =>
          queryClient.invalidateQueries({ queryKey: ["tasks", list] }),
      }
    );
  }

  function planTask(taskId: string, plan: TaskPlan) {
    const tasks = queryClient.getQueryData(tasksQueryOptions(list).queryKey) ?? [];
    const task = tasks.find(({ id }) => id === taskId);
    update(taskId, toPlanUpdate({ dueDate: task?.dueDate }, plan, today));
  }

  function setDueDate(task: TaskViewModel, dueDate: string | null) {
    update(
      task.id,
      dueDate ? toDueDateUpdate(dueDate) : toClearedDueDateUpdate(task, today)
    );
  }

  return { planTask, setDueDate, isError, reset };
}
