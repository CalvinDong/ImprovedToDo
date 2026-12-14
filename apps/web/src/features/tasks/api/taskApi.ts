import { apiFetch } from "../../../shared/apiFetch";
import { deleteRequest, sendJson } from "../../../shared/apiHelper";
import type {
  CreateSubtaskRequest,
  CreateTaskRequest,
  SetTaskCompletedRequest,
  TaskDto,
  UpdateSubtaskPositionRequest,
  UpdateSubtaskRequest,
  UpdateTaskPositionRequest,
  UpdateTaskRequest,
} from "@todo/contracts";

export function createTask(
  list: string,
  data: CreateTaskRequest
): Promise<TaskDto> {
  return sendJson<CreateTaskRequest, TaskDto>(list, "POST", data);
}

export function updateTask(
  list: string,
  taskId: string,
  data: UpdateTaskRequest
): Promise<TaskDto> {
  return sendJson<UpdateTaskRequest, TaskDto>(
    `${list}/${taskId}`,
    "PATCH",
    data
  );
}

export function updateTaskPosition(
  list: string,
  taskId: string,
  data: UpdateTaskPositionRequest
): Promise<TaskDto> {
  return sendJson<UpdateTaskPositionRequest, TaskDto>(
    `${list}/${taskId}/position`,
    "PATCH",
    data
  );
}

export function setCompleteTask(
  list: string,
  taskId: string,
  data: SetTaskCompletedRequest
): Promise<TaskDto> {
  return sendJson<SetTaskCompletedRequest, TaskDto>(
    `${list}/${taskId}/complete`,
    "PATCH",
    data
  );
}

export function deleteTask(list: string, taskId: string): Promise<void> {
  return deleteRequest(`${list}/${taskId}`);
}

// Each subtask request returns the task it belongs to, with all of its subtasks.

export function createSubtask(
  list: string,
  taskId: string,
  data: CreateSubtaskRequest
): Promise<TaskDto> {
  return sendJson<CreateSubtaskRequest, TaskDto>(
    `${list}/${taskId}/subtasks`,
    "POST",
    data
  );
}

export function updateSubtask(
  list: string,
  taskId: string,
  subtaskId: string,
  data: UpdateSubtaskRequest
): Promise<TaskDto> {
  return sendJson<UpdateSubtaskRequest, TaskDto>(
    `${list}/${taskId}/subtasks/${subtaskId}`,
    "PATCH",
    data
  );
}

export function updateSubtaskPosition(
  list: string,
  taskId: string,
  subtaskId: string,
  data: UpdateSubtaskPositionRequest
): Promise<TaskDto> {
  return sendJson<UpdateSubtaskPositionRequest, TaskDto>(
    `${list}/${taskId}/subtasks/${subtaskId}/position`,
    "PATCH",
    data
  );
}

export async function deleteSubtask(
  list: string,
  taskId: string,
  subtaskId: string
): Promise<TaskDto> {
  const response = await apiFetch(`${list}/${taskId}/subtasks/${subtaskId}`, {
    method: "DELETE",
  });

  if (!response.ok) {
    throw new Error(`Request failed: ${response.status}`);
  }

  return response.json();
}
