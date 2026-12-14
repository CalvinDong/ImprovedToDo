import { arrayMove } from "@dnd-kit/helpers";
import type { UpdateSubtaskPositionRequest } from "@todo/contracts";
import { LexoRank } from "./lexoRank";
import type { SubtaskViewModel, TaskViewModel } from "./taskTypes";

export type SubtaskMove = UpdateSubtaskPositionRequest & {
  subtaskId: string;
  rank: string;
};

export function sortSubtasks(subtasks: SubtaskViewModel[]) {
  return [...subtasks].sort((a, b) =>
    a.lexoRank < b.lexoRank ? -1 : a.lexoRank > b.lexoRank ? 1 : 0
  );
}

/** How many of a task's subtasks are done, out of how many it has. */
export function getSubtaskProgress(task: Pick<TaskViewModel, "subtasks">) {
  return {
    done: task.subtasks.filter((subtask) => subtask.completed).length,
    total: task.subtasks.length,
  };
}

/** The rank that puts a new subtask after all the others. */
export function getRankAtEndOfSubtasks(subtasks: SubtaskViewModel[]) {
  return LexoRank.between(sortSubtasks(subtasks).at(-1)?.lexoRank);
}

/**
 * Works out where a subtask lands when it is dragged from one place in the list
 * to another.
 *
 * @param subtasks All of the task's subtasks, in order
 */
export function getSubtaskMove(
  subtasks: SubtaskViewModel[],
  sourceIndex: number,
  targetIndex: number
): SubtaskMove {
  const reordered = arrayMove(subtasks, sourceIndex, targetIndex);
  const before = reordered[targetIndex - 1];
  const after = reordered[targetIndex + 1];

  return {
    subtaskId: subtasks[sourceIndex].id,
    rank: LexoRank.between(before?.lexoRank, after?.lexoRank),
    beforeSubtaskId: before?.id ?? null,
    afterSubtaskId: after?.id ?? null,
  };
}
