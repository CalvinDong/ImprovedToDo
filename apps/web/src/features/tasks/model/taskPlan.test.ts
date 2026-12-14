import { describe, expect, it } from "vitest";
import { getPlanDueDate, toPlanUpdate } from "./taskPlan";

// Wednesday 16 December 2026. Its week runs from Monday 14 to Sunday 20.
const TODAY = "2026-12-16";

describe("getPlanDueDate", () => {
  it("is today for Today, the week's Sunday for This week, and nothing otherwise", () => {
    expect(getPlanDueDate("today", TODAY)).toBe("2026-12-16");
    expect(getPlanDueDate("week", TODAY)).toBe("2026-12-20");
    expect(getPlanDueDate("none", TODAY)).toBeNull();
  });

  it("is that Sunday even on the Sunday itself, and the next one from Monday", () => {
    expect(getPlanDueDate("week", "2026-12-20")).toBe("2026-12-20");
    expect(getPlanDueDate("week", "2026-12-21")).toBe("2026-12-27");
  });
});

describe("toPlanUpdate", () => {
  it("plans the task and makes it due that day when it has no due date", () => {
    expect(toPlanUpdate({ dueDate: null }, "today", TODAY)).toEqual({
      planSet: true,
      plannedWeekStart: "2026-12-14",
      plannedDate: "2026-12-16",
      dueDateSet: true,
      dueDate: "2026-12-16",
    });
    expect(toPlanUpdate({}, "week", TODAY)).toEqual({
      planSet: true,
      plannedWeekStart: "2026-12-14",
      plannedDate: null,
      dueDateSet: true,
      dueDate: "2026-12-20",
    });
  });

  it("pulls a later due date in to the planned day", () => {
    expect(toPlanUpdate({ dueDate: "2026-12-31" }, "week", TODAY)).toMatchObject({
      dueDateSet: true,
      dueDate: "2026-12-20",
    });
    expect(toPlanUpdate({ dueDate: "2026-12-18" }, "today", TODAY)).toMatchObject({
      dueDateSet: true,
      dueDate: "2026-12-16",
    });
  });

  it.each([
    ["an earlier due date in the week", "week", "2026-12-18"],
    ["a due date on that very day", "week", "2026-12-20"],
    ["an overdue date", "today", "2026-12-15"],
  ] as const)("keeps %s", (_case, plan, dueDate) => {
    const update = toPlanUpdate({ dueDate }, plan, TODAY);

    expect(update).not.toHaveProperty("dueDateSet");
    expect(update).not.toHaveProperty("dueDate");
    expect(update.planSet).toBe(true);
  });

  it("only unplans the task for Not planned, leaving its due date alone", () => {
    expect(toPlanUpdate({ dueDate: "2026-12-16" }, "none", TODAY)).toEqual({
      planSet: true,
      plannedWeekStart: null,
      plannedDate: null,
    });
  });
});
