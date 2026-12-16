/** A list of tasks the user made. A task is in at most one list. */
export interface TodoListDto {
  id: string
  name: string
  /** Its place among the user's lists */
  order: number
}

/** A new list always goes last. */
export interface CreateListRequest {
  name: string
}

/** Fields that are left out keep their current value. */
export interface UpdateListRequest {
  name?: string
}
