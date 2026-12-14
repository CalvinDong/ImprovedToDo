import type {
  CreateTaskRequest,
  SubTaskDto,
  TaskDto,
  UpdateTaskRequest,
} from "@todo/contracts";

export type SubtaskViewModel = SubTaskDto & {
    /** True until the server has saved a newly added subtask and given it its real id */
    isOptimistic?: boolean;
};

export type TaskViewModel = Omit<TaskDto, "subtasks"> & {
    subtasks: SubtaskViewModel[];
    isOptimistic?: boolean;
    clientId?: string;
};

export type TaskPlan = "today" | "week" | "none";

export type UpdateTaskMutationInput = {
  taskId: string;
  data: UpdateTaskRequest;
};

export type CreateTaskMutationInput = CreateTaskRequest & {
  clientId: string;
};

export type AppShellOutletContext = {
  selectedTaskId: string | null;
  setSelectedTaskId: React.Dispatch<React.SetStateAction<string | null>>;
  selectedTaskPanelKey: string | null;
  setSelectedTaskPanelKey: React.Dispatch<React.SetStateAction<string | null>>;
};
