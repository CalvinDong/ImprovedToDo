import { describe, expect, it } from "vitest";
import {
  getLateSubtasks,
  getRankAtEndOfSubtasks,
  getSubtaskMove,
  lateSubtasksLabel,
} from "./subtasks";
import type { SubtaskViewModel, TaskViewModel } from "./taskTypes";

function subtask(id: string, lexoRank: string): SubtaskViewModel {
  return { id, title: id, completed: false, lexoRank };
}

const a = subtask("A", "U");
const b = subtask("B", "j");
const c = subtask("C", "r");
const subtasks = [a, b, c];

const isBetween = (rank: string, before?: string, after?: string) =>
  (before === undefined || before < rank) && (after === undefined || rank < after);

describe("getSubtaskMove", () => {
  it("moving down puts it between its new neighbours", () => {
    const move = getSubtaskMove(subtasks, 0, 1);

    expect(move).toMatchObject({ subtaskId: "A", beforeSubtaskId: "B", afterSubtaskId: "C" });
    expect(isBetween(move.rank, b.lexoRank, c.lexoRank)).toBe(true);
  });

  it("moving up puts it between its new neighbours", () => {
    const move = getSubtaskMove(subtasks, 2, 1);

    expect(move).toMatchObject({ subtaskId: "C", beforeSubtaskId: "A", afterSubtaskId: "B" });
    expect(isBetween(move.rank, a.lexoRank, b.lexoRank)).toBe(true);
  });

  it("moving to the start has nothing before it", () => {
    const move = getSubtaskMove(subtasks, 2, 0);

    expect(move).toMatchObject({ beforeSubtaskId: null, afterSubtaskId: "A" });
    expect(isBetween(move.rank, undefined, a.lexoRank)).toBe(true);
  });

  it("moving to the end has nothing after it", () => {
    const move = getSubtaskMove(subtasks, 0, 2);

    expect(move).toMatchObject({ beforeSubtaskId: "C", afterSubtaskId: null });
    expect(isBetween(move.rank, c.lexoRank)).toBe(true);
  });
});

describe("getRankAtEndOfSubtasks", () => {
  it("comes after every subtask, whatever order they are given in", () => {
    const rank = getRankAtEndOfSubtasks([c, a, b]);

    expect(isBetween(rank, c.lexoRank)).toBe(true);
  });
});

describe("getLateSubtasks", () => {
  const TODAY = "2026-12-16";
  const due = (id: string, dueDate: string | null, completed = false): SubtaskViewModel => ({
    id, title: id, completed, lexoRank: id, dueDate,
  });
  const taskWith = (fields: Partial<TaskViewModel>, subtasks: SubtaskViewModel[]): TaskViewModel => ({
    id: "task", title: "Task", completed: false, lexoRank: "U",
    createdAtUtc: "2026-12-01T00:00:00Z", updatedAtUtc: "2026-12-01T00:00:00Z",
    subtasks, ...fields,
  });
  const lateIds = (task: TaskViewModel) => getLateSubtasks(task, TODAY).late.map(({ id }) => id);

  it("finds open subtasks due after the task's own due date, and only those", () => {
    const task = taskWith({ dueDate: "2026-12-18" }, [
      due("before", "2026-12-17"),
      due("same day", "2026-12-18"),
      due("after", "2026-12-19"),
      due("no date", null),
      due("after but done", "2026-12-25", true),
    ]);

    expect(lateIds(task)).toEqual(["after"]);
    expect(getLateSubtasks(task, TODAY).taskDueDate).toBe("2026-12-18");
  });

  it("goes by the date a plan gives a task without its own due date", () => {
    const task = taskWith({ plannedWeekStart: "2026-12-14" }, [
      due("Sunday", "2026-12-20"),
      due("Monday", "2026-12-21"),
    ]);

    expect(lateIds(task)).toEqual(["Monday"]);
  });

  it("finds nothing late for a task without a due date, or a completed one", () => {
    expect(lateIds(taskWith({}, [due("any", "2027-01-01")]))).toEqual([]);
    expect(
      lateIds(taskWith({ dueDate: "2026-12-18", completed: true }, [due("after", "2026-12-19")]))
    ).toEqual([]);
  });

  it("describes one or more late subtasks", () => {
    expect(lateSubtasksLabel(1)).toBe("1 subtask is due after this task");
    expect(lateSubtasksLabel(3)).toBe("3 subtasks are due after this task");
  });
});
