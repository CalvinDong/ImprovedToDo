import { screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { TaskDto } from "@todo/contracts";
import {
  FakeTaskServer,
  openPage,
  setUpTaskPages,
  tearDownTaskPages,
} from "./testUtils";

// Planning a task for Today or This week makes it due by then. A later due date
// is pulled in, an earlier one is kept, and Not planned leaves it alone.

// Wednesday 16 December 2026. Its week runs from Monday 14 to Sunday 20.
const WEDNESDAY = new Date(2026, 11, 16, 10);
const SUNDAY = new Date(2026, 11, 20, 10);
const THIS_WEEK = { plannedWeekStart: "2026-12-14" };

let server: FakeTaskServer;
let user: UserEvent;

const dueDateField = () => screen.getByLabelText<HTMLInputElement>("Due date");

async function planInPanel(title: string, plan: "Today" | "This week" | "Not planned") {
  await user.click(await screen.findByText(title, { selector: "p.card-title" }));
  const group = await screen.findByRole("group", { name: "Plan task for" });
  await user.click(within(group).getByRole("button", { name: plan }));
}

describe("planning from the task panel", () => {
  beforeEach(() => {
    server = new FakeTaskServer();
    user = setUpTaskPages(server, WEDNESDAY);
  });
  afterEach(tearDownTaskPages);

  it.each([
    ["Today", "2026-12-16"],
    ["This week", "2026-12-20"],
  ] as const)("%s makes a task without a due date due %s", async (plan, dueDate) => {
    const task = server.seed("Pay rent");
    await openPage("/all-tasks");

    await planInPanel("Pay rent", plan);

    await waitFor(() => expect(task.dueDate).toBe(dueDate));
    expect(task.plannedWeekStart).toBe("2026-12-14");
    await waitFor(() => expect(dueDateField().value).toBe(dueDate));
  });

  it.each([
    ["This week", "2026-12-31", "2026-12-20"],
    ["Today", "2026-12-18", "2026-12-16"],
  ] as const)("%s pulls a later due date (%s) in to %s", async (plan, before, after) => {
    const task = server.seed("Pay rent", { dueDate: before });
    await openPage("/all-tasks");

    await planInPanel("Pay rent", plan);

    await waitFor(() => expect(task.dueDate).toBe(after));
  });

  it.each([
    ["This week", "2026-12-18"],
    ["Today", "2026-12-15"],
  ] as const)("%s keeps an earlier due date (%s)", async (plan, dueDate) => {
    const task = server.seed("Pay rent", { dueDate });
    await openPage("/all-tasks");

    await planInPanel("Pay rent", plan);

    await waitFor(() => expect(task.plannedWeekStart).toBe("2026-12-14"));
    expect(task.dueDate).toBe(dueDate);
    expect(dueDateField().value).toBe(dueDate);
  });

  it("Not planned keeps the due date that Today gave the task", async () => {
    const task = server.seed("Pay rent");
    await openPage("/all-tasks");
    await planInPanel("Pay rent", "Today");
    await waitFor(() => expect(task.dueDate).toBe("2026-12-16"));

    const group = screen.getByRole("group", { name: "Plan task for" });
    await user.click(within(group).getByRole("button", { name: "Not planned" }));

    await waitFor(() => expect(task.plannedWeekStart).toBeNull());
    expect(task.dueDate).toBe("2026-12-16");
  });

  it("moving a task from Today to This week keeps it due today", async () => {
    const task = server.seed("Pay rent");
    await openPage("/all-tasks");
    await planInPanel("Pay rent", "Today");
    await waitFor(() => expect(task.dueDate).toBe("2026-12-16"));

    const group = screen.getByRole("group", { name: "Plan task for" });
    await user.click(within(group).getByRole("button", { name: "This week" }));

    await waitFor(() => expect(task.plannedDate).toBeNull());
    expect(task.dueDate).toBe("2026-12-16");
  });

  it("puts the due date back when planning fails", async () => {
    const task = server.seed("Pay rent");
    await openPage("/all-tasks");
    server.failUpdates = true;

    await planInPanel("Pay rent", "Today");

    expect((await screen.findByRole("alert")).textContent).toContain("could not be saved");
    await waitFor(() => expect(dueDateField().value).toBe(""));
    expect(task.dueDate).toBeUndefined();
  });
});

describe("Add to Today", () => {
  afterEach(tearDownTaskPages);

  it("makes a task due today once its week's implied due date arrives", async () => {
    server = new FakeTaskServer();
    user = setUpTaskPages(server, SUNDAY);
    const task: TaskDto = server.seed("Tidy desk", THIS_WEEK);
    await openPage("/the-week");

    await user.click(await screen.findByRole("button", { name: 'Add "Tidy desk" to Today' }));

    await waitFor(() => expect(task.plannedDate).toBe("2026-12-20"));
    expect(task.dueDate).toBe("2026-12-20");
  });

  it("keeps an overdue task's due date", async () => {
    server = new FakeTaskServer();
    user = setUpTaskPages(server, WEDNESDAY);
    const task = server.seed("Pay rent", { ...THIS_WEEK, dueDate: "2026-12-15" });
    await openPage("/the-week");

    await user.click(await screen.findByRole("button", { name: 'Add "Pay rent" to Today' }));

    await waitFor(() => expect(task.plannedDate).toBe("2026-12-16"));
    expect(task.dueDate).toBe("2026-12-15");
  });
});

describe("adding a task to a part of The Week", () => {
  beforeEach(() => {
    server = new FakeTaskServer();
    user = setUpTaskPages(server, WEDNESDAY);
  });
  afterEach(tearDownTaskPages);

  it.each([
    ["Add a task for today", "2026-12-16"],
    ["Add a task for this week", "2026-12-20"],
  ])("'%s' makes it due %s", async (placeholder, dueDate) => {
    await openPage("/the-week");

    await user.type(await screen.findByPlaceholderText(placeholder), "Pay rent{Enter}");

    await waitFor(() => expect(server.created).toHaveLength(1));
    expect(server.created[0].dueDate).toBe(dueDate);
    await waitFor(() => expect(server.tasks[0]?.dueDate).toBe(dueDate));
  });

  it("gives a task added to All Tasks no due date", async () => {
    await openPage("/all-tasks");

    await user.type(await screen.findByPlaceholderText("Add new task"), "Someday{Enter}");

    await waitFor(() => expect(server.created).toHaveLength(1));
    expect(server.created[0].dueDate ?? null).toBeNull();
  });
});
