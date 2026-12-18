import { screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FakeTaskServer,
  openPage,
  setUpTaskPages,
  tearDownTaskPages,
} from "./testUtils";

const WEDNESDAY = new Date(2026, 11, 16, 10);
const SUNDAY = new Date(2026, 11, 20, 10);
const THIS_WEEK = { plannedWeekStart: "2026-12-14" };

let server: FakeTaskServer;
let user: UserEvent;

const section = (name: string) => within(screen.getByRole("region", { name }));
const addButton = (title: string) =>
  screen.queryByRole("button", { name: `Add "${title}" to Today` });
const isRed = (label: HTMLElement) => label.classList.contains("text-error");

beforeEach(() => {
  server = new FakeTaskServer();
  user = setUpTaskPages(server, WEDNESDAY);
});

afterEach(tearDownTaskPages);

describe("tasks that are due in This week", () => {
  it("flags a task due today and offers to add it to Today", async () => {
    server.seed("Pay rent", { ...THIS_WEEK, dueDate: "2026-12-16" });
    await openPage("/the-week");
    await screen.findByText("Pay rent");

    expect(isRed(section("This week").getByText("Due today"))).toBe(true);
    expect(addButton("Pay rent")).not.toBeNull();
  });

  it("offers to add an overdue task to Today", async () => {
    server.seed("Pay rent", { ...THIS_WEEK, dueDate: "2026-12-15" });
    await openPage("/the-week");
    await screen.findByText("Pay rent");

    expect(isRed(section("This week").getByText(/^Overdue/))).toBe(true);
    expect(addButton("Pay rent")).not.toBeNull();
  });

  it("does not flag a task due tomorrow", async () => {
    server.seed("Pay rent", { ...THIS_WEEK, dueDate: "2026-12-17" });
    await openPage("/the-week");
    await screen.findByText("Pay rent");

    const due = section("This week").getByText("Due tomorrow");
    expect(due.title).toBe("Thu 17 Dec");
    expect(isRed(due)).toBe(false);
    expect(addButton("Pay rent")).toBeNull();
  });

  it("names the day a task is due later in the week, under its title, instead of counting the days", async () => {
    server.seed("Pay rent", { ...THIS_WEEK, dueDate: "2026-12-20" });
    server.seed("Book flights", { ...THIS_WEEK, dueDate: "2026-12-18" });
    await openPage("/the-week");
    await screen.findByText("Pay rent");

    const sunday = section("This week").getByText("Due Sunday");
    expect(sunday.title).toBe("Sun 20 Dec");
    expect(sunday.closest(".card")!.textContent).toContain("Pay rent");
    expect(isRed(sunday)).toBe(false);
    expect(section("This week").getByText("Due Friday").closest(".card")!.textContent).toContain("Book flights");
    expect(section("This week").queryByText(/in \d+ days/)).toBeNull();
    expect(addButton("Pay rent")).toBeNull();
  });

  it("does not flag a completed task", async () => {
    server.seed("Pay rent", { ...THIS_WEEK, dueDate: "2026-12-16", completed: true });
    await openPage("/the-week");
    await screen.findByText("Pay rent");

    expect(isRed(section("This week").getByText("Due today"))).toBe(false);
    expect(addButton("Pay rent")).toBeNull();
  });

  it("flags tasks without their own due date only on Sunday", async () => {
    server.seed("Tidy desk", THIS_WEEK);
    await openPage("/the-week");
    await screen.findByText("Tidy desk");
    expect(addButton("Tidy desk")).toBeNull();

    vi.setSystemTime(SUNDAY);
    document.dispatchEvent(new Event("visibilitychange"));

    await waitFor(() => expect(addButton("Tidy desk")).not.toBeNull());
    expect(isRed(section("This week").getByText("Due today"))).toBe(true);
  });

  it("does not flag tasks that are already in Today", async () => {
    server.seed("Pay rent", {
      ...THIS_WEEK,
      plannedDate: "2026-12-16",
      dueDate: "2026-12-16",
    });
    await openPage("/the-week");
    await screen.findByText("Pay rent");

    expect(isRed(section("Today").getByText("Due today"))).toBe(false);
    expect(addButton("Pay rent")).toBeNull();
  });
});

describe("Add to Today", () => {
  it("moves only that task, keeping its due date and the side panel closed", async () => {
    const rent = server.seed("Pay rent", { ...THIS_WEEK, dueDate: "2026-12-15" });
    const bins = server.seed("Put bins out", { ...THIS_WEEK, dueDate: "2026-12-16" });
    await openPage("/the-week");
    await screen.findByText("Pay rent");

    await user.click(addButton("Pay rent")!);

    expect(await section("Today").findByText("Pay rent")).toBeTruthy();
    expect(section("This week").queryByText("Pay rent")).toBeNull();
    expect(section("This week").getByText("Put bins out")).toBeTruthy();
    expect(addButton("Pay rent")).toBeNull();
    expect(screen.queryByRole("group", { name: "Plan task for" })).toBeNull();
    await waitFor(() => expect(rent.plannedDate).toBe("2026-12-16"));
    expect(rent.plannedWeekStart).toBe("2026-12-14");
    expect(rent.dueDate).toBe("2026-12-15");
    expect(bins.plannedDate).toBeUndefined();
  });

  it("puts the task back and explains when the move fails", async () => {
    server.seed("Pay rent", { ...THIS_WEEK, dueDate: "2026-12-16" });
    server.failUpdates = true;
    await openPage("/the-week");
    await screen.findByText("Pay rent");

    await user.click(addButton("Pay rent")!);

    expect((await screen.findByRole("alert")).textContent).toContain(
      "could not be moved"
    );
    expect(section("This week").getByText("Pay rent")).toBeTruthy();
    expect(section("Today").queryByText("Pay rent")).toBeNull();
    expect(addButton("Pay rent")).not.toBeNull();
  });
});
