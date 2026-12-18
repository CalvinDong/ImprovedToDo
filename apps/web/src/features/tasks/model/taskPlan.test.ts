import { afterEach, describe, expect, it, vi } from "vitest";
import { daysBetween, describeDueDate, getPlanDueDate, toPlanUpdate } from "./taskPlan";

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

describe("describeDueDate", () => {
  it("puts the coming week in words, and gives the date from a week away", () => {
    expect(describeDueDate("2026-12-16", TODAY)).toBe("today");
    expect(describeDueDate("2026-12-17", TODAY)).toBe("tomorrow");
    expect(describeDueDate("2026-12-18", TODAY)).toBe("Friday");
    expect(describeDueDate("2026-12-22", TODAY)).toBe("Tuesday");
    expect(describeDueDate("2026-12-23", TODAY)).toBe("Wed 23 Dec");
  });

  it("names each day from two to six days ahead, and never counts them", () => {
    // TODAY is a Wednesday, so these run Friday to Tuesday.
    expect(
      ["2026-12-18", "2026-12-19", "2026-12-20", "2026-12-21", "2026-12-22"].map((day) =>
        describeDueDate(day, TODAY)
      )
    ).toEqual(["Friday", "Saturday", "Sunday", "Monday", "Tuesday"]);
  });

  it("names the day whichever day today is, so each name is the next one coming", () => {
    // From a Sunday, the whole of the next week is named.
    expect(describeDueDate("2026-12-21", "2026-12-20")).toBe("tomorrow");
    expect(describeDueDate("2026-12-22", "2026-12-20")).toBe("Tuesday");
    expect(describeDueDate("2026-12-26", "2026-12-20")).toBe("Saturday");
    expect(describeDueDate("2026-12-27", "2026-12-20")).toBe("Sun 27 Dec");
  });

  it("puts the past week in words, and gives the date from a week ago", () => {
    expect(describeDueDate("2026-12-15", TODAY)).toBe("yesterday");
    expect(describeDueDate("2026-12-14", TODAY)).toBe("2 days ago");
    expect(describeDueDate("2026-12-10", TODAY)).toBe("6 days ago");
    expect(describeDueDate("2026-12-09", TODAY)).toBe("Wed 9 Dec");
  });

  it("counts across the end of a month and a year", () => {
    expect(describeDueDate("2027-01-01", "2026-12-31")).toBe("tomorrow");
    expect(describeDueDate("2027-01-02", "2026-12-31")).toBe("Saturday");
    expect(describeDueDate("2026-12-31", "2027-01-02")).toBe("2 days ago");
    expect(describeDueDate("2027-01-08", "2026-12-31")).toBe("Fri 8 Jan 2027");
  });
});

describe("daysBetween", () => {
  // A day across a daylight saving change is 23 or 25 hours long.
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("counts calendar days across daylight saving changes", () => {
    vi.stubEnv("TZ", "Australia/Sydney");
    // Clocks go forward on 4 October 2026 and back on 5 April 2026.
    expect(daysBetween("2026-10-03", "2026-10-05")).toBe(2);
    expect(daysBetween("2026-04-04", "2026-04-06")).toBe(2);
    vi.stubEnv("TZ", "America/Los_Angeles");
    // Clocks go forward on 8 March 2026 and back on 1 November 2026.
    expect(daysBetween("2026-03-07", "2026-03-09")).toBe(2);
    expect(daysBetween("2026-11-02", "2026-10-31")).toBe(-2);
  });
});
