import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { TaskDto, UpdateSubtaskRequest } from "@todo/contracts";
import {
  createSubtask,
  deleteSubtask,
  updateSubtask,
  updateSubtaskPosition,
} from "../api/taskApi";
import { getRankAtEndOfSubtasks, sortSubtasks, type SubtaskMove } from "../model/subtasks";
import type { TaskViewModel } from "../model/taskTypes";

type SubtaskContext = { previousTasks?: TaskViewModel[] };

/**
 * A change to one task's subtasks. It is shown straight away, undone if the
 * request fails, and replaced by the task the server sends back.
 */
function useSubtaskMutation<TVariables>(
  list: string,
  taskId: string,
  {
    request,
    applyChange,
  }: {
    request: (variables: TVariables) => Promise<TaskDto>;
    applyChange: (task: TaskViewModel, variables: TVariables) => TaskViewModel;
  }
) {
  const queryClient = useQueryClient();
  const queryKey = ["tasks", list];
  const mutationKey = ["subtasks", list, taskId];

  return useMutation<TaskDto, Error, TVariables, SubtaskContext>({
    mutationKey,
    mutationFn: request,

    onMutate: async (variables) => {
      await queryClient.cancelQueries({ queryKey });

      const previousTasks = queryClient.getQueryData<TaskViewModel[]>(queryKey);

      queryClient.setQueryData<TaskViewModel[]>(queryKey, (old = []) =>
        old.map((task) =>
          task.id === taskId
            ? { ...applyChange(task, variables), updatedAtUtc: new Date().toISOString() }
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
      // While another change to these subtasks is on its way, this response
      // doesn't include it yet, and would briefly undo it on screen.
      if (queryClient.isMutating({ mutationKey }) > 1) return;

      queryClient.setQueryData<TaskViewModel[]>(queryKey, (old = []) =>
        old.map((task) =>
          task.id === updatedTask.id ? { ...task, ...updatedTask } : task
        )
      );
    },

    onSettled: () => {
      if (queryClient.isMutating({ mutationKey }) === 1) {
        queryClient.invalidateQueries({ queryKey });
      }
    },
  });
}

/** Adds a subtask after the task's other subtasks. */
export function useCreateSubtaskMutation(list: string, taskId: string) {
  return useSubtaskMutation(list, taskId, {
    request: ({ title }: { title: string }) => createSubtask(list, taskId, { title }),
    applyChange: (task, { title }) => ({
      ...task,
      subtasks: [
        ...task.subtasks,
        {
          id: `pending-${crypto.randomUUID()}`,
          title,
          completed: false,
          dueDate: null,
          lexoRank: getRankAtEndOfSubtasks(task.subtasks),
          isOptimistic: true,
        },
      ],
    }),
  });
}

export function useUpdateSubtaskMutation(list: string, taskId: string) {
  return useSubtaskMutation(list, taskId, {
    request: ({ subtaskId, data }: { subtaskId: string; data: UpdateSubtaskRequest }) =>
      updateSubtask(list, taskId, subtaskId, data),
    applyChange: (task, { subtaskId, data }) => ({
      ...task,
      subtasks: task.subtasks.map((subtask) =>
        subtask.id === subtaskId
          ? {
              ...subtask,
              ...(data.title !== undefined && { title: data.title }),
              ...(data.completed !== undefined && { completed: data.completed }),
              ...(data.dueDateSet && { dueDate: data.dueDate ?? null }),
            }
          : subtask
      ),
    }),
  });
}

export function useMoveSubtaskMutation(list: string, taskId: string) {
  return useSubtaskMutation(list, taskId, {
    request: ({ subtaskId, beforeSubtaskId, afterSubtaskId }: SubtaskMove) =>
      updateSubtaskPosition(list, taskId, subtaskId, { beforeSubtaskId, afterSubtaskId }),
    applyChange: (task, { subtaskId, rank }) => ({
      ...task,
      subtasks: sortSubtasks(
        task.subtasks.map((subtask) =>
          subtask.id === subtaskId ? { ...subtask, lexoRank: rank } : subtask
        )
      ),
    }),
  });
}

export function useDeleteSubtaskMutation(list: string, taskId: string) {
  return useSubtaskMutation(list, taskId, {
    request: (subtaskId: string) => deleteSubtask(list, taskId, subtaskId),
    applyChange: (task, subtaskId) => ({
      ...task,
      subtasks: task.subtasks.filter((subtask) => subtask.id !== subtaskId),
    }),
  });
}
