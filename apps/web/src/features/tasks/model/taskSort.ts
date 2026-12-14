import { getDueDate } from "./taskPlan";
import type { TaskViewModel } from "./taskTypes";

export type SortDirection = "asc" | "desc";

/** "default" is the order the user has dragged the tasks into. */
export type TaskSortField = "default" | "due" | "created" | "edited" | "alphabetical";

export type TaskSort = {
  field: TaskSortField;
  direction: SortDirection;
};

export const DEFAULT_SORT: TaskSort = { field: "default", direction: "asc" };

type TaskSortOption = {
  field: TaskSortField;
  label: string;
  /** What each direction means; left out when there is only one */
  directions?: Record<SortDirection, string>;
};

const oldestOrNewest = { asc: "Oldest first", desc: "Newest first" };

export const TASK_SORT_OPTIONS: TaskSortOption[] = [
  { field: "default", label: "My order" },
  {
    field: "due",
    label: "Due date",
    directions: { asc: "Soonest first", desc: "Latest first" },
  },
  { field: "created", label: "Created date", directions: oldestOrNewest },
  { field: "edited", label: "Edited date", directions: oldestOrNewest },
  {
    field: "alphabetical",
    label: "Alphabetical",
    directions: { asc: "A to Z", desc: "Z to A" },
  },
];

const toTime = (date: string) => new Date(date).getTime();

// A task that has never been edited counts as edited when it was created.
const getEditedTime = (task: TaskViewModel) =>
  Math.max(toTime(task.createdAtUtc), toTime(task.updatedAtUtc));

/** Returns the tasks sorted for display. Their own order is not changed. */
export function sortTasks(
  tasks: TaskViewModel[],
  { field, direction }: TaskSort,
  today: string
): TaskViewModel[] {
  const sign = direction === "asc" ? 1 : -1;

  switch (field) {
    case "default":
      return tasks;

    case "due":
      return [...tasks].sort((a, b) => {
        const aDue = getDueDate(a, today);
        const bDue = getDueDate(b, today);
        if (aDue === bDue) return 0;
        // Undated tasks go last in both directions.
        if (!aDue) return 1;
        if (!bDue) return -1;
        return aDue < bDue ? -sign : sign;
      });

    case "created":
      return [...tasks].sort(
        (a, b) => sign * (toTime(a.createdAtUtc) - toTime(b.createdAtUtc))
      );

    case "edited":
      return [...tasks].sort((a, b) => sign * (getEditedTime(a) - getEditedTime(b)));

    case "alphabetical":
      return [...tasks].sort((a, b) => sign * a.title.localeCompare(b.title));
  }
}
