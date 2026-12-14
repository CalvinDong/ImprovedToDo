import { describe, expect, it } from "vitest";
import { getRankAtEndOfSubtasks, getSubtaskMove } from "./subtasks";
import type { SubtaskViewModel } from "./taskTypes";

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
