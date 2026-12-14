import { useMutation, useQueryClient } from "@tanstack/react-query";
import { setCompleteTask } from "../api/taskApi";
import type { SetTaskCompletedRequest } from "@todo/contracts";
import type { TaskViewModel } from "../model/taskTypes";
import { settingsQueryOptions } from "../../settings/settingsApi";

export function useCompleteTaskMutation(list: string) {
  const queryClient = useQueryClient();
  const queryKey = ["tasks", list];

  return useMutation({
    mutationFn: ({
      id,
      completed,
    }: {
      id: string;
      completed: SetTaskCompletedRequest;
    }) => setCompleteTask(list, id, completed),

    onMutate: async ({ id, completed }) => {
      await queryClient.cancelQueries({ queryKey });

      const previousTasks = queryClient.getQueryData<TaskViewModel[]>(queryKey);
      // Shown the way the server will apply it, if the settings have been loaded.
      const completesSubtasks =
        completed.completed &&
        !!queryClient.getQueryData(settingsQueryOptions.queryKey)?.completeSubtasksWithTask;

      queryClient.setQueryData<TaskViewModel[]>(queryKey, (old = []) =>
        old.map((task) =>
          task.id === id
            ? {
                ...task,
                completed: completed.completed,
                completedAtUtc: completed.completed ? new Date().toISOString() : null,
                ...(completesSubtasks && !task.completed && {
                  subtasks: task.subtasks.map((subtask) => ({ ...subtask, completed: true })),
                }),
              }
            : task
        )
      );

      return { previousTasks };
    },

    onError: (_error, _variables, context) => {
      if (context?.previousTasks) {
        queryClient.setQueryData(queryKey, context.previousTasks);
      }
    },

    onSuccess: (updatedTask) => {
      queryClient.setQueryData<TaskViewModel[]>(queryKey, (old = []) =>
        old.map((task) =>
          task.id === updatedTask.id ? updatedTask : task
        )
      );
    },

    onSettled: () => {
      queryClient.invalidateQueries({ queryKey });
    },
  });
}
