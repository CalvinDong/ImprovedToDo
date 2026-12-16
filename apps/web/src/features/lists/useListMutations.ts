import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ListsDto } from "@todo/contracts";
import { settingsQueryOptions } from "../settings/settingsApi";
import { tasksQueryOptions } from "../tasks/api/taskQueries";
import {
  createFolder,
  createList,
  deleteFolder,
  deleteList,
  listsQueryOptions,
  updateFolder,
  updateFolderPosition,
  updateList,
  updateListPosition,
} from "./listApi";
import { applyDrop, type DropAction } from "./model/listTree";

const listsKey = listsQueryOptions.queryKey;
// Every page shares the one cache of all tasks.
const tasksKey = tasksQueryOptions("tasks").queryKey;

/** The name a folder made by dropping one list on another starts with. */
export const NEW_FOLDER_NAME = "New folder";

export function useCreateListMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ name, folderId = null }: { name: string; folderId?: string | null }) =>
      createList({ name, folderId }),
    onSuccess: (list) => {
      queryClient.setQueryData<ListsDto>(listsKey, (old) =>
        old ? { ...old, lists: [...old.lists, list] } : old
      );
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
      const previous = queryClient.getQueryData<ListsDto>(listsKey);
      queryClient.setQueryData<ListsDto>(listsKey, (old) =>
        old && { ...old, lists: old.lists.map((list) => (list.id === listId ? { ...list, name } : list)) }
      );
      return { previous };
    },

    onError: (_error, _variables, context) => {
      if (context?.previous) queryClient.setQueryData(listsKey, context.previous);
    },

    onSuccess: (updated) => {
      queryClient.setQueryData<ListsDto>(listsKey, (old) =>
        old && { ...old, lists: old.lists.map((list) => (list.id === updated.id ? updated : list)) }
      );
    },
  });
}

/** Deleting a list deletes its tasks too, so they leave every page. */
export function useDeleteListMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (listId: string) => deleteList(listId),
    onSuccess: async (_result, listId) => {
      queryClient.setQueryData<ListsDto>(listsKey, (old) =>
        old && { ...old, lists: old.lists.filter((list) => list.id !== listId) }
      );
      queryClient.setQueryData(tasksKey, (old = []) =>
        old.filter((task) => task.todoListId !== listId)
      );
      // Its folder may have gone with it.
      await queryClient.invalidateQueries({ queryKey: listsKey });
    },
  });
}

/**
 * Moves lists and folders, and groups lists into new folders, showing the change
 * straight away and putting things back if the API refuses it.
 */
export function useDropMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (action: DropAction): Promise<ListsDto> => {
      switch (action.kind) {
        case "moveList":
          return updateListPosition(action.listId, {
            folderId: action.folderId,
            beforeId: action.beforeId,
            afterId: action.afterId,
          });
        case "moveFolder":
          return updateFolderPosition(action.folderId, {
            beforeId: action.beforeId,
            afterId: action.afterId,
          });
        case "group":
          return createFolder({
            name: NEW_FOLDER_NAME,
            targetListId: action.targetListId,
            listId: action.listId,
          });
      }
    },

    onMutate: async (action) => {
      await queryClient.cancelQueries({ queryKey: listsKey });
      const previous = queryClient.getQueryData<ListsDto>(listsKey);
      const removeEmptyFolders =
        queryClient.getQueryData(settingsQueryOptions.queryKey)?.removeEmptyFolders ?? true;
      if (previous) {
        queryClient.setQueryData(
          listsKey,
          applyDrop(previous, action, { removeEmptyFolders, newFolderName: NEW_FOLDER_NAME })
        );
      }
      return { previous };
    },

    onError: (_error, _action, context) => {
      if (context?.previous) queryClient.setQueryData(listsKey, context.previous);
    },

    onSuccess: (lists) => queryClient.setQueryData(listsKey, lists),
  });
}

export function useRenameFolderMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ folderId, name }: { folderId: string; name: string }) =>
      updateFolder(folderId, { name }),

    onMutate: async ({ folderId, name }) => {
      await queryClient.cancelQueries({ queryKey: listsKey });
      const previous = queryClient.getQueryData<ListsDto>(listsKey);
      queryClient.setQueryData<ListsDto>(listsKey, (old) =>
        old && {
          ...old,
          folders: old.folders.map((folder) => (folder.id === folderId ? { ...folder, name } : folder)),
        }
      );
      return { previous };
    },

    onError: (_error, _variables, context) => {
      if (context?.previous) queryClient.setQueryData(listsKey, context.previous);
    },

    onSuccess: (lists) => queryClient.setQueryData(listsKey, lists),
  });
}

/** Ungroups a folder, or deletes it with its lists and their tasks, as the user has chosen. */
export function useDeleteFolderMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (folderId: string) => deleteFolder(folderId),
    onSuccess: (lists) => {
      queryClient.setQueryData(listsKey, lists);
      // Tasks of any lists deleted with the folder leave every page.
      const remaining = new Set(lists.lists.map((list) => list.id));
      queryClient.setQueryData(tasksKey, (old = []) =>
        old.filter((task) => !task.todoListId || remaining.has(task.todoListId))
      );
    },
  });
}
