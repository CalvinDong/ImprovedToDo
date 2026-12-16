export interface TagDto {
  id: string
  name: string
  color: string
}

export interface SubTaskDto {
  id: string
  title: string
  completed: boolean
  /** A calendar date ("YYYY-MM-DD") in the user's own time zone */
  dueDate?: string | null
  /** Its place among the other subtasks of its task */
  lexoRank: string
}

/** Calendar dates ("YYYY-MM-DD") in the user's own time zone. */
export interface TaskPlanDates {
  /** Monday of the planned week */
  plannedWeekStart?: string | null
  /** Null when planned for the week but no specific day */
  plannedDate?: string | null
}

/** The separate orders a task has a place in. */
export type TaskOrder = 'all' | 'week'

export interface TaskDto extends TaskPlanDates {
  /** A due date the user chose ("YYYY-MM-DD"); when null, the plan implies one */
  dueDate?: string | null
  id: string
  title: string
  description?: string | null
  completed: boolean
  /** Null when not completed, or completed before this was recorded */
  completedAtUtc?: string | null
  /** The list it is in; null when it is in none */
  todoListId?: string | null
  /** Its place among all tasks */
  lexoRank: string
  /** Its place among the tasks planned for the same week; null when unplanned */
  weekLexoRank?: string | null
  tags?: TagDto[]
  connectedTaskIds?: string[]
  /** In order. Completing them all doesn't complete the task. */
  subtasks: SubTaskDto[]
  createdAtUtc: string
  updatedAtUtc: string
}

export interface CreateTaskRequest extends TaskPlanDates {
  dueDate?: string | null
  title: string
  description?: string | null
  /** The list to add it to; left out for none */
  todoListId?: string | null
  lexoRank: string
  /** When left out, a planned task goes last in its week */
  weekLexoRank?: string
}

export interface UpdateTaskRequest extends TaskPlanDates {
  title?: string
  description?: string | null
  dueDateSet?: boolean
  dueDate?: string | null
  /** Must be true for the plan dates to be applied */
  planSet?: boolean
  /** When left out, the task keeps its place, or goes last if it is new to the week */
  weekLexoRank?: string
  completed?: boolean
  /** Must be true for todoListId to be applied; null then takes it out of its list */
  todoListIdSet?: boolean
  todoListId?: string | null
}

export interface UpdateTaskPositionRequest {
  order: TaskOrder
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

/** A new subtask always goes last. Each subtask request returns the updated task. */
export interface CreateSubtaskRequest {
  title: string
  dueDate?: string | null
}

/** Fields that are left out keep their current value. */
export interface UpdateSubtaskRequest {
  title?: string
  completed?: boolean
  /** Must be true for dueDate to be applied */
  dueDateSet?: boolean
  dueDate?: string | null
}

/** The subtasks it goes between; null when it goes first or last. */
export interface UpdateSubtaskPositionRequest {
  beforeSubtaskId: string | null
  afterSubtaskId: string | null
}
