import type { TaskDto, TaskPlanDates, UpdateTaskRequest } from "@todo/contracts";
import type { TaskPlan } from "./taskTypes";

// Uses local date parts: toISOString() would give the UTC day, which is
// yesterday for part of the day in time zones ahead of UTC.
export function toDateKey(date: Date): string {
  const year = String(date.getFullYear()).padStart(4, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function fromDateKey(key: string): Date {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function addDays(key: string, days: number): string {
  const date = fromDateKey(key);
  date.setDate(date.getDate() + days);
  return toDateKey(date);
}

/** Monday of the week containing the given day. */
export function getWeekStart(key: string): string {
  const daysSinceMonday = (fromDateKey(key).getDay() + 6) % 7;
  return addDays(key, -daysSinceMonday);
}

/**
 * A task planned for an earlier day this week falls back to "week", and one
 * planned for an earlier week falls back to "none".
 */
export function getTaskPlan(task: TaskPlanDates, today: string): TaskPlan {
  if (task.plannedDate === today) return "today";
  if (task.plannedWeekStart === getWeekStart(today)) return "week";
  return "none";
}

/**
 * Whether a task was planned for a day that is over, and finished before today.
 * One that is only finished now, after its day, doesn't count until tomorrow.
 */
export function isFinishedFromEarlierDay(
  task: Pick<TaskDto, "completed" | "completedAtUtc" | "plannedDate">,
  today: string
): boolean {
  if (!task.completed || !task.plannedDate || task.plannedDate >= today) return false;
  return !task.completedAtUtc || toDateKey(new Date(task.completedAtUtc)) < today;
}

export function toPlanDates(plan: TaskPlan, today: string): Required<TaskPlanDates> {
  return {
    plannedWeekStart: plan === "none" ? null : getWeekStart(today),
    plannedDate: plan === "today" ? today : null,
  };
}

type TaskDates = Pick<TaskDto, "dueDate" | "plannedWeekStart" | "plannedDate">;

/**
 * The user's own due date if there is one, otherwise the planned day, or the
 * Sunday of the planned week once that day has passed.
 */
export function getDueDate(task: TaskDates, today: string): string | null {
  if (task.dueDate) return task.dueDate;
  if (!task.plannedWeekStart) return null;
  if (task.plannedDate && task.plannedDate >= today) return task.plannedDate;
  return addDays(task.plannedWeekStart, 6);
}

/** Choosing a due date also schedules the task for that day. */
export function toDueDateUpdate(dueDate: string): UpdateTaskRequest {
  return {
    dueDateSet: true,
    dueDate,
    planSet: true,
    plannedWeekStart: getWeekStart(dueDate),
    plannedDate: dueDate,
  };
}

/**
 * Clearing a due date keeps a current plan the user made separately, but not
 * one that came from the due date or has already lapsed.
 */
export function toClearedDueDateUpdate(
  task: TaskDates,
  today: string
): UpdateTaskRequest {
  const unschedule =
    task.plannedDate === task.dueDate || getTaskPlan(task, today) === "none";

  return {
    dueDateSet: true,
    dueDate: null,
    ...(unschedule && { planSet: true, ...toPlanDates("none", today) }),
  };
}
