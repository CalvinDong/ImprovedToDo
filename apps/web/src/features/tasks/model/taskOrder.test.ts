import { describe, expect, it } from "vitest";
import { getTaskMove } from "./taskOrder";
import type { TaskViewModel } from "./taskTypes";

function task(id: string, lexoRank: string): TaskViewModel {
  return {
    id,
    lexoRank,
    title: id,
    completed: false,
    createdAtUtc: "2026-12-01T00:00:00Z",
    updatedAtUtc: "2026-12-01T00:00:00Z",
    subtasks: [],
  };
}

// Hidden's rank is exactly the one a task dropped between A and B would get if
// only the visible tasks were considered.
const a = task("A", "U");
const hidden = task("Hidden", "b");
const b = task("B", "j");
const hidden2 = task("Hidden 2", "r");
const c = task("C", "v");
const all = [a, hidden, b, hidden2, c];
const visible = [a, b, c];

/** The full list in the order its ranks give after a move. */
function orderAfter(sourceIndex: number, targetIndex: number, shown = visible) {
  const move = getTaskMove("all", all, shown, sourceIndex, targetIndex);
  const ranked = all.map((t) =>
    t.id === move.taskId ? { ...t, lexoRank: move.rank } : t
  );
  expect(new Set(ranked.map((t) => t.lexoRank)).size).toBe(all.length);
  return ranked
    .sort((x, y) => (x.lexoRank < y.lexoRank ? -1 : 1))
    .map((t) => t.id);
}

describe("getTaskMove", () => {
  it.each([
    ["up, between tasks with a hidden one between them", 2, 1, ["A", "C", "Hidden", "B", "Hidden 2"]],
    ["down, between tasks with a hidden one between them", 0, 1, ["Hidden", "B", "A", "Hidden 2", "C"]],
    ["to the first place", 2, 0, ["C", "A", "Hidden", "B", "Hidden 2"]],
    ["to the last place", 0, 2, ["Hidden", "B", "Hidden 2", "C", "A"]],
  ])("moves a task %s", (_name, source, target, expected) => {
    expect(orderAfter(source, target)).toEqual(expected);
  });

  it("puts a task dropped first directly before the next visible task", () => {
    expect(orderAfter(1, 0, [b, c])).toEqual(["A", "Hidden", "C", "B", "Hidden 2"]);
  });

  it("works when every task is visible", () => {
    expect(orderAfter(4, 1, all)).toEqual(["A", "C", "Hidden", "B", "Hidden 2"]);
  });

  it("names the neighbours in the full list, for the server to rank between", () => {
    expect(getTaskMove("all", all, visible, 2, 1)).toMatchObject({
      taskId: "C",
      beforeTaskId: "A",
      afterTaskId: "Hidden",
    });
    expect(getTaskMove("all", all, visible, 2, 0)).toMatchObject({
      beforeTaskId: null,
      afterTaskId: "A",
    });
    expect(getTaskMove("all", all, visible, 0, 2)).toMatchObject({
      beforeTaskId: "C",
      afterTaskId: null,
    });
  });

  it("ranks by the week's own order when moving within a week", () => {
    const week = [
      { ...c, weekLexoRank: "U" },
      { ...a, weekLexoRank: "j" },
      { ...b, weekLexoRank: "r" },
    ];
    const move = getTaskMove("week", week, week, 2, 1);

    expect(move).toMatchObject({ order: "week", beforeTaskId: "C", afterTaskId: "A" });
    expect(move.rank > "U" && move.rank < "j").toBe(true);
  });
});
