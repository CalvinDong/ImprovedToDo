import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  FakeTaskServer,
  openPage,
  setUpTaskPages,
  tearDownTaskPages,
} from "./testUtils";

// Plan and due dates are calendar dates in the user's own time zone. Moving to
// another zone changes what today and this week are, but never a saved date.
//
// These instants fall on different days in Sydney (UTC+11 in December) and Los
// Angeles (UTC-8).
// 13:30 UTC on Wed 16 Dec: 00:30 Thu 17 in Sydney, 05:30 Wed 16 in LA.
const MIDWEEK = new Date("2026-12-16T13:30:00Z");
// 13:30 UTC on Sun 20 Dec: 00:30 Mon 21 in Sydney, a new week; 05:30 Sun 20 in LA.
const WEEKEND = new Date("2026-12-20T13:30:00Z");
const SYDNEY = "Australia/Sydney";
const LOS_ANGELES = "America/Los_Angeles";

let server: FakeTaskServer;
let user: UserEvent;

/** Sets the time zone for everything after it, until the test ends. */
const setTimeZone = (timeZone: string) => vi.stubEnv("TZ", timeZone);

function start(timeZone: string, now: Date) {
  setTimeZone(timeZone);
  server = new FakeTaskServer();
  user = setUpTaskPages(server, now);
}

/** Like a device whose time zone changes while the app stays open. */
function moveTo(timeZone: string) {
  setTimeZone(timeZone);
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

const section = (name: string) => within(screen.getByRole("region", { name }));
const card = (title: string) =>
  within(screen.getByText(title, { selector: "p.card-title" }).closest<HTMLElement>(".card")!);
const isRed = (element: HTMLElement) => element.classList.contains("text-error");

/** Waits for the page to show the task. */
const findTask = (title: string) => screen.findByText(title, { selector: "p.card-title" });

async function planInPanel(title: string, plan: "Today" | "This week") {
  await user.click(await screen.findByText(title, { selector: "p.card-title" }));
  const group = await screen.findByRole("group", { name: "Plan task for" });
  await user.click(within(group).getByRole("button", { name: plan }));
}

afterEach(() => {
  tearDownTaskPages();
  vi.unstubAllEnvs();
});

it("can switch time zones within a test", () => {
  setTimeZone(SYDNEY);
  expect(MIDWEEK.getDate()).toBe(17);
  setTimeZone(LOS_ANGELES);
  expect(MIDWEEK.getDate()).toBe(16);
});

describe("planning uses the local date", () => {
  it.each([
    [SYDNEY, "2026-12-17"],
    [LOS_ANGELES, "2026-12-16"],
  ])("Today in %s plans the task for, and makes it due, %s", async (timeZone, day) => {
    start(timeZone, MIDWEEK);
    const task = server.seed("Pay rent");
    await openPage("/all-tasks");

    await planInPanel("Pay rent", "Today");

    await waitFor(() => expect(task.plannedDate).toBe(day));
    expect(task.dueDate).toBe(day);
    expect(task.plannedWeekStart).toBe("2026-12-14");
  });

  it.each([
    [LOS_ANGELES, "2026-12-14", "2026-12-20"],
    [SYDNEY, "2026-12-21", "2026-12-27"],
  ])(
    "This week on the weekend in %s is the week of %s, due %s",
    async (timeZone, weekStart, dueDate) => {
      start(timeZone, WEEKEND);
      const task = server.seed("Pay rent");
      await openPage("/all-tasks");

      await planInPanel("Pay rent", "This week");

      await waitFor(() => expect(task.plannedWeekStart).toBe(weekStart));
      expect(task.dueDate).toBe(dueDate);
    }
  );
});

describe("moving to another time zone with the app open", () => {
  it("going west, a task planned for today in Sydney is tomorrow's in LA", async () => {
    start(SYDNEY, MIDWEEK);
    server.seed("Pay rent", {
      plannedWeekStart: "2026-12-14",
      plannedDate: "2026-12-17",
      dueDate: "2026-12-17",
    });
    await openPage("/the-week");
    await findTask("Pay rent");
    expect(section("Today").getByText("Pay rent")).toBeTruthy();
    expect(section("Today").getByText("Due today")).toBeTruthy();

    moveTo(LOS_ANGELES);

    expect(await section("This week").findByText("Pay rent")).toBeTruthy();
    expect(section("Today").queryByText("Pay rent")).toBeNull();
    // It is still Wednesday in LA, so Thursday is tomorrow.
    const due = section("This week").getByText("Due tomorrow");
    expect(due.title).toBe("Thu 17 Dec");
    expect(isRed(due)).toBe(false);
    expect(screen.queryByRole("button", { name: 'Add "Pay rent" to Today' })).toBeNull();
  });

  it("going east, a task planned for today in LA is overdue in Sydney", async () => {
    start(LOS_ANGELES, MIDWEEK);
    server.seed("Pay rent", {
      plannedWeekStart: "2026-12-14",
      plannedDate: "2026-12-16",
      dueDate: "2026-12-16",
    });
    await openPage("/the-week");
    await findTask("Pay rent");
    expect(section("Today").getByText("Pay rent")).toBeTruthy();

    moveTo(SYDNEY);

    expect(await section("This week").findByText("Pay rent")).toBeTruthy();
    expect(section("Today").queryByText("Pay rent")).toBeNull();
    // It is already Thursday in Sydney.
    const overdue = section("This week").getByText("Overdue · yesterday");
    expect(overdue.title).toBe("Wed 16 Dec");
    expect(isRed(overdue)).toBe(true);
    expect(screen.getByRole("button", { name: 'Add "Pay rent" to Today' })).toBeTruthy();
  });

  it("a week planned in LA has already ended in Sydney", async () => {
    start(LOS_ANGELES, WEEKEND);
    server.seed("Pay rent", { plannedWeekStart: "2026-12-14", dueDate: "2026-12-20" });
    await openPage("/all-tasks");
    await findTask("Pay rent");
    expect(isRed(card("Pay rent").getByText("Due today"))).toBe(false);

    moveTo(SYDNEY);

    const overdue = await card("Pay rent").findByText("Overdue · yesterday");
    expect(overdue.title).toBe("Sun 20 Dec");
    expect(isRed(overdue)).toBe(true);
  });
});

describe("saved dates never shift", () => {
  it("a due date picked in Sydney is the same day in LA", async () => {
    start(SYDNEY, MIDWEEK);
    const task = server.seed("Pay rent");
    await openPage("/all-tasks");
    await user.click(await screen.findByText("Pay rent", { selector: "p.card-title" }));

    fireEvent.change(screen.getByLabelText("Due date"), { target: { value: "2026-12-24" } });

    await waitFor(() => expect(task.dueDate).toBe("2026-12-24"));
    expect(card("Pay rent").getByText("Due Thu 24 Dec")).toBeTruthy();

    moveTo(LOS_ANGELES);

    expect(card("Pay rent").getByText("Due Thu 24 Dec")).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>("Due date").value).toBe("2026-12-24");
    expect(task.dueDate).toBe("2026-12-24");
  });

  it("a subtask's due date picked in Sydney is the same day in LA", async () => {
    start(SYDNEY, MIDWEEK);
    const task = server.seed("Plan trip", { dueDate: "2026-12-31" });
    task.subtasks = [server.subtask("Pack")];
    await openPage("/all-tasks");
    await user.click(await screen.findByText("Plan trip", { selector: "p.card-title" }));
    const subtasks = within(await screen.findByRole("region", { name: "Subtasks" }));

    await user.click(subtasks.getByRole("button", { name: 'Set due date of subtask "Pack"' }));
    await user.paste("2026-12-22");

    await waitFor(() => expect(task.subtasks[0].dueDate).toBe("2026-12-22"));
    // Thursday in Sydney.
    expect(subtasks.getByText("Due in 5 days").title).toBe("Tue 22 Dec");

    moveTo(LOS_ANGELES);

    // Still Wednesday in LA: a day further off, but the same date.
    expect(subtasks.getByText("Due in 6 days").title).toBe("Tue 22 Dec");
    expect(subtasks.getByLabelText<HTMLInputElement>('Due date of subtask "Pack"').value).toBe(
      "2026-12-22"
    );
  });
});

describe("late subtasks are flagged the same in every time zone", () => {
  it.each([
    ["the task's own due date", { dueDate: "2026-12-17" }, "2026-12-18", "Thu 17 Dec"],
    ["the end of the task's planned week", { plannedWeekStart: "2026-12-14" }, "2026-12-21", "Sun 20 Dec"],
  ])("going by %s", async (_case, taskDates, subtaskDueDate, taskDay) => {
    start(LOS_ANGELES, WEEKEND);
    const task = server.seed("Plan trip", taskDates);
    task.subtasks = [server.subtask("Pack", { dueDate: subtaskDueDate })];
    await openPage("/all-tasks");
    await user.click(await screen.findByText("Plan trip", { selector: "p.card-title" }));
    const warning = () =>
      within(screen.getByRole("region", { name: "Subtasks" })).queryByRole("img", {
        name: `Due after the task (${taskDay})`,
      });
    const cardWarning = () =>
      card("Plan trip").queryByRole("img", { name: "1 subtask is due after this task" });
    expect(warning()).not.toBeNull();
    expect(cardWarning()).not.toBeNull();

    moveTo(SYDNEY);

    await waitFor(() => expect(warning()).not.toBeNull());
    expect(cardWarning()).not.toBeNull();
  });
});
