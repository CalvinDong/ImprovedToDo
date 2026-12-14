import { arrayMove } from "@dnd-kit/helpers";
import { LexoRank } from "./lexoRank";
import type { TaskViewModel } from "./taskTypes";

export type TaskMove = {
  taskId: string;
  /** Positions in the full list */
  sourceIndex: number;
  targetIndex: number;
  lexoRank: string;
  beforeTaskId: string | null;
  afterTaskId: string | null;
};

/**
 * Works out where a task lands in the full list when it is dragged within the
 * visible part of it.
 *
 * The rank has to come from its neighbours in the full list. A rank between two
 * visible tasks could be the same as that of a hidden task between them.
 */
export function getTaskMove(
  allTasks: TaskViewModel[],
  visibleTasks: TaskViewModel[],
  visibleSourceIndex: number,
  visibleTargetIndex: number
): TaskMove {
  const task = visibleTasks[visibleSourceIndex];
  const reordered = arrayMove(visibleTasks, visibleSourceIndex, visibleTargetIndex);
  const visibleBefore = reordered[visibleTargetIndex - 1];
  const visibleAfter = reordered[visibleTargetIndex + 1];

  const otherTasks = allTasks.filter(({ id }) => id !== task.id);
  const indexOf = (neighbour: TaskViewModel) =>
    otherTasks.findIndex(({ id }) => id === neighbour.id);

  // Directly after the visible task above it, or when dropped first, directly
  // before the visible task below it.
  const targetIndex = visibleBefore
    ? indexOf(visibleBefore) + 1
    : indexOf(visibleAfter);
  const before = otherTasks[targetIndex - 1];
  const after = otherTasks[targetIndex];

  return {
    taskId: task.id,
    sourceIndex: allTasks.findIndex(({ id }) => id === task.id),
    targetIndex,
    lexoRank: LexoRank.between(before?.lexoRank, after?.lexoRank),
    beforeTaskId: before?.id ?? null,
    afterTaskId: after?.id ?? null,
  };
}
