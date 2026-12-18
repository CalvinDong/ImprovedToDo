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

/** A due date as it is shown, e.g. "Sun 20 Dec", with the year if it isn't this one. */
export function formatDueDate(dueDate: string, today: string) {
  const isThisYear = dueDate.slice(0, 4) === today.slice(0, 4);

  return fromDateKey(dueDate)
    .toLocaleDateString("en-AU", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: isThisYear ? undefined : "numeric",
    })
    .replace(",", "");
}

/** Whole calendar days from one day to another, negative when it is earlier. */
export function daysBetween(from: string, to: string): number {
  // Rounded, as a day across a daylight saving change is an hour short or long.
  return Math.round((fromDateKey(to).getTime() - fromDateKey(from).getTime()) / 86_400_000);
}

/**
 * A due date in words when it is within a week either side of today: "today",
 * "tomorrow", "yesterday" and "3 days ago", and for the rest of the coming week
 * the name of the day, e.g. "Thursday". The week is planned by its days, so the
 * name needs no counting, and within six days it can't mean any other day. From a
 * week away either way it is the date itself, as formatDueDate gives it.
 */
export function describeDueDate(dueDate: string, today: string): string {
  const days = daysBetween(today, dueDate);
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days === -1) return "yesterday";
  if (days > 1 && days < 7) return fromDateKey(dueDate).toLocaleDateString("en-AU", { weekday: "long" });
  if (days < -1 && days > -7) return `${-days} days ago`;
  return formatDueDate(dueDate, today);
}

type TaskDates = Pick<TaskDto, "dueDate" | "plannedWeekStart" | "plannedDate">;

/** The day a plan makes a task due by: today, or the Sunday of this week. */
export function getPlanDueDate(plan: TaskPlan, today: string): string | null {
  if (plan === "today") return today;
  if (plan === "week") return addDays(getWeekStart(today), 6);
  return null;
}

/**
 * Planning a task also makes it due by the planned day. A later due date is
 * pulled in to that day, but an earlier one is kept, so a deadline is never
 * pushed back. Taking a task out of the plan leaves its due date alone.
 */
export function toPlanUpdate(
  task: Pick<TaskDto, "dueDate">,
  plan: TaskPlan,
  today: string
): UpdateTaskRequest {
  const planDueDate = getPlanDueDate(plan, today);
  const pullsIn = planDueDate !== null && (!task.dueDate || task.dueDate > planDueDate);

  return {
    planSet: true,
    ...toPlanDates(plan, today),
    ...(pullsIn && { dueDateSet: true, dueDate: planDueDate }),
  };
}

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
