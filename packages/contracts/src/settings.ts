export interface SettingsDto {
  /** Whether tasks finished on an earlier day stay in This week until it ends */
  keepFinishedTasksInWeek: boolean
  /** Whether completing a task also completes those of its subtasks that aren't done */
  completeSubtasksWithTask: boolean
}

/** Settings that are left out keep their current value. */
export type UpdateSettingsRequest = Partial<SettingsDto>
