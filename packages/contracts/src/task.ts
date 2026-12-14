export interface TagDto {
  id: string
  name: string
  color: string
}

export interface SubTaskDto {
  id: string
  title: string
  completed: boolean
  order: number
}

/** Calendar dates ("YYYY-MM-DD") in the user's own time zone. */
export interface TaskPlanDates {
  /** Monday of the planned week */
  plannedWeekStart?: string | null
  /** Null when planned for the week but no specific day */
  plannedDate?: string | null
}

export interface TaskDto extends TaskPlanDates {
  /** A due date the user chose ("YYYY-MM-DD"); when null, the plan implies one */
  dueDate?: string | null
  id: string
  title: string
  description?: string | null
  completed: boolean
  listId?: string
  lexoRank: string
  tags?: TagDto[]
  connectedTaskIds?: string[]
  subtasks?: SubTaskDto[]
  createdAtUtc: string
  updatedAtUtc: string
}

export interface CreateTaskRequest extends TaskPlanDates {
  dueDate?: string | null
  title: string
  description?: string | null
  listId?: string
  lexoRank: string
}

export interface UpdateTaskRequest extends TaskPlanDates {
  title?: string
  description?: string | null
  dueDateSet?: boolean
  dueDate?: string | null
  /** Must be true for the plan dates to be applied */
  planSet?: boolean
  completed?: boolean
  todoListId?: string
}

export interface UpdateTaskPositionRequest {
  beforeTaskId: string | null
  afterTaskId: string | null
}

export interface MoveTaskRequest {
  taskId: string
  sourceListId: string
  destinationListId: string
  newOrder: number
}

export interface SetTaskCompletedRequest {
  completed: boolean
}
