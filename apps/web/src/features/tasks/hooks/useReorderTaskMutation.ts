import { useMutation, useQueryClient } from "@tanstack/react-query";
import { updateTaskPosition } from "../api/taskApi";
import { RANK_FIELDS, sortByOrder, type TaskMove } from "../model/taskOrder";
import type { TaskViewModel } from "../model/taskTypes";

type ReorderTaskContext = {
  previousTasks?: TaskViewModel[];
};

export function useReorderTaskMutation(list: string) {
  const queryClient = useQueryClient();
  const queryKey = ["tasks", list];

  return useMutation<
    TaskViewModel,
    Error,
    TaskMove,
    ReorderTaskContext
  >({
    mutationFn: ({ taskId, order, beforeTaskId, afterTaskId }) =>
      updateTaskPosition(list, taskId, { order, beforeTaskId, afterTaskId }),

    onMutate: async ({ taskId, order, rank }) => {
      await queryClient.cancelQueries({ queryKey });

      const previousTasks =
        queryClient.getQueryData<TaskViewModel[]>(queryKey);

      queryClient.setQueryData<TaskViewModel[]>(queryKey, (old = []) => {
        const tasks = old.map((task) =>
          task.id === taskId
            ? { ...task, [RANK_FIELDS[order]]: rank, isOptimistic: true }
            : task
        );

        // The list is always kept in the order of all tasks.
        return order === "all" ? sortByOrder(tasks, "all") : tasks;
      });

      return { previousTasks };
    },

    onError: (_error, _variables, context) => {
      if (context?.previousTasks) {
        queryClient.setQueryData(queryKey, context.previousTasks);
      }
    },

    onSuccess: (updatedTask, variables) => {
      queryClient.setQueryData<TaskViewModel[]>(queryKey, (old = []) =>
        old.map((task) =>
          task.id === variables.taskId ? updatedTask : task
        )
      );
    },

    onSettled: () => {
      queryClient.invalidateQueries({ queryKey });
    },
  });
}
