import { arrayMove } from "@dnd-kit/helpers";
import type { TaskOrder, UpdateTaskPositionRequest } from "@todo/contracts";
import { LexoRank } from "./lexoRank";
import type { TaskViewModel } from "./taskTypes";

/** The field holding a task's place in each order. */
export const RANK_FIELDS = {
  all: "lexoRank",
  week: "weekLexoRank",
} as const satisfies Record<TaskOrder, keyof TaskViewModel>;

export type TaskMove = UpdateTaskPositionRequest & {
  taskId: string;
  rank: string;
};

export function sortByOrder(tasks: TaskViewModel[], order: TaskOrder) {
  const rankOf = (task: TaskViewModel) => task[RANK_FIELDS[order]] ?? "";
  return [...tasks].sort((a, b) =>
    rankOf(a) < rankOf(b) ? -1 : rankOf(a) > rankOf(b) ? 1 : 0
  );
}

/** The tasks planned for a week, including any of its days, in that week's order. */
export function getWeekTasks(tasks: TaskViewModel[], weekStart: string) {
  return sortByOrder(
    tasks.filter((task) => task.plannedWeekStart === weekStart),
    "week"
  );
}

export function getRankAtEndOfWeek(tasks: TaskViewModel[], weekStart: string) {
  return LexoRank.between(getWeekTasks(tasks, weekStart).at(-1)?.weekLexoRank);
}

/**
 * Works out where a task lands in the full list when it is dragged within the
 * visible part of it.
 *
 * The rank has to come from its neighbours in the full list. A rank between two
 * visible tasks could be the same as that of a hidden task between them.
 *
 * @param allTasks Every task that has a place in the order, sorted by it
 */
export function getTaskMove(
  order: TaskOrder,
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
  const rankField = RANK_FIELDS[order];

  return {
    taskId: task.id,
    order,
    rank: LexoRank.between(before?.[rankField], after?.[rankField]),
    beforeTaskId: before?.id ?? null,
    afterTaskId: after?.id ?? null,
  };
}
