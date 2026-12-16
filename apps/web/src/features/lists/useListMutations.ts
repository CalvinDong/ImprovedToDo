import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { TodoListDto } from "@todo/contracts";
import { tasksQueryOptions } from "../tasks/api/taskQueries";
import { createList, deleteList, listsQueryOptions, updateList } from "./listApi";

const listsKey = listsQueryOptions.queryKey;
// Every page shares the one cache of all tasks.
const tasksKey = tasksQueryOptions("tasks").queryKey;

export function useCreateListMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (name: string) => createList({ name }),
    onSuccess: (list) => {
      queryClient.setQueryData<TodoListDto[]>(listsKey, (old = []) => [...old, list]);
    },
  });
}

export function useRenameListMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ listId, name }: { listId: string; name: string }) =>
      updateList(listId, { name }),

    onMutate: async ({ listId, name }) => {
      await queryClient.cancelQueries({ queryKey: listsKey });
      const previousLists = queryClient.getQueryData<TodoListDto[]>(listsKey);
      queryClient.setQueryData<TodoListDto[]>(listsKey, (old = []) =>
        old.map((list) => (list.id === listId ? { ...list, name } : list))
      );
      return { previousLists };
    },

    onError: (_error, _variables, context) => {
      if (context?.previousLists) queryClient.setQueryData(listsKey, context.previousLists);
    },

    onSuccess: (updated) => {
      queryClient.setQueryData<TodoListDto[]>(listsKey, (old = []) =>
        old.map((list) => (list.id === updated.id ? updated : list))
      );
    },
  });
}

/** Deleting a list deletes its tasks too, so they leave every page. */
export function useDeleteListMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (listId: string) => deleteList(listId),
    onSuccess: (_result, listId) => {
      queryClient.setQueryData<TodoListDto[]>(listsKey, (old = []) =>
        old.filter((list) => list.id !== listId)
      );
      queryClient.setQueryData(tasksKey, (old = []) =>
        old.filter((task) => task.todoListId !== listId)
      );
    },
  });
}
