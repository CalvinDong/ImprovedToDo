import { queryOptions } from "@tanstack/react-query";
import type { CreateListRequest, TodoListDto, UpdateListRequest } from "@todo/contracts";
import { deleteRequest, getJson, sendJson } from "../../shared/apiHelper";

export const listsQueryOptions = queryOptions({
  queryKey: ["lists"],
  queryFn: () => getJson<TodoListDto[]>("lists"),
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
