import { useQueryClient } from "@tanstack/react-query";
import type { UpdateTaskRequest } from "@todo/contracts";
import {
  toClearedDueDateUpdate,
  toDueDateUpdate,
  toPlanDates,
} from "../model/taskPlan";
import type { TaskPlan, TaskViewModel } from "../model/taskTypes";
import { useUpdateTaskMutation } from "./useUpdateTaskMutation";

export function usePlanTask(list: string, today: string) {
  const queryClient = useQueryClient();
  const { mutate, isError, reset } = useUpdateTaskMutation(list);

  function update(taskId: string, data: UpdateTaskRequest) {
    mutate(
      { taskId, data },
      {
        // Clicking a plan button can also blur-save the title. Refetch so the
        // response to that save can't leave the old dates on screen.
        onSettled: () =>
          queryClient.invalidateQueries({ queryKey: ["tasks", list] }),
      }
    );
  }

  function planTask(taskId: string, plan: TaskPlan) {
    update(taskId, { planSet: true, ...toPlanDates(plan, today) });
  }

  function setDueDate(task: TaskViewModel, dueDate: string | null) {
    update(
      task.id,
      dueDate ? toDueDateUpdate(dueDate) : toClearedDueDateUpdate(task, today)
    );
  }

  return { planTask, setDueDate, isError, reset };
}
