import { queryOptions } from "@tanstack/react-query";
import type {
  CreateFolderRequest,
  CreateListRequest,
  ListsDto,
  TodoListDto,
  UpdateFolderPositionRequest,
  UpdateFolderRequest,
  UpdateListPositionRequest,
  UpdateListRequest,
} from "@todo/contracts";
import { deleteRequest, getJson, sendJson } from "../../shared/apiHelper";
import { apiFetch } from "../../shared/apiFetch";

/** The user's folders and lists. */
export const listsQueryOptions = queryOptions({
  queryKey: ["lists"],
  queryFn: () => getJson<ListsDto>("lists"),
  staleTime: 1000 * 60,
});

export function createList(data: CreateListRequest): Promise<TodoListDto> {
  return sendJson<CreateListRequest, TodoListDto>("lists", "POST", data);
}

export function updateList(listId: string, data: UpdateListRequest): Promise<TodoListDto> {
  return sendJson<UpdateListRequest, TodoListDto>(`lists/${listId}`, "PATCH", data);
}

/** Deletes the list and every task in it. */
export function deleteList(listId: string): Promise<void> {
  return deleteRequest(`lists/${listId}`);
}

// The rest each return every folder and list, since a folder may be removed.

export function updateListPosition(listId: string, data: UpdateListPositionRequest): Promise<ListsDto> {
  return sendJson<UpdateListPositionRequest, ListsDto>(`lists/${listId}/position`, "PATCH", data);
}

export function createFolder(data: CreateFolderRequest): Promise<ListsDto> {
  return sendJson<CreateFolderRequest, ListsDto>("folders", "POST", data);
}

export function updateFolder(folderId: string, data: UpdateFolderRequest): Promise<ListsDto> {
  return sendJson<UpdateFolderRequest, ListsDto>(`folders/${folderId}`, "PATCH", data);
}

export function updateFolderPosition(folderId: string, data: UpdateFolderPositionRequest): Promise<ListsDto> {
  return sendJson<UpdateFolderPositionRequest, ListsDto>(`folders/${folderId}/position`, "PATCH", data);
}

/** Moves the folder's lists out, or deletes them and their tasks, as the user has chosen. */
export async function deleteFolder(folderId: string): Promise<ListsDto> {
  const response = await apiFetch(`folders/${folderId}`, { method: "DELETE" });
  if (!response.ok) throw new Error(`Request failed: ${response.status}`);
  return response.json();
}
