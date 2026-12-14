import { screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  FakeTaskServer,
  openPage,
  setUpTaskPages,
  tearDownTaskPages,
} from "./testUtils";

// These tests render the real pages, layout and side panel. Only the server is
// fake, so they cover every place a task can be added from.

const SHIFT_ENTER = "{Shift>}{Enter}{/Shift}";

type Field = {
  name: string;
  path: string;
  find: (user: UserEvent) => Promise<HTMLElement>;
  plan: { plannedWeekStart?: string; plannedDate?: string };
  selectedPlan: string;
  closesAfterAdding: boolean;
};

async function openQuickAdd(user: UserEvent) {
  await user.click(
    await screen.findByRole("button", { name: /^Add a new task/ })
  );
  // It comes before the field at the bottom of the list.
  return screen.getAllByPlaceholderText("Add new task")[0];
}

// The clock is fixed to Wednesday 16 December 2026.
const fields: Field[] = [
  {
    name: "The Week: Today",
    path: "/the-week",
    find: () => screen.findByPlaceholderText("Add a task for today"),
    plan: { plannedWeekStart: "2026-12-14", plannedDate: "2026-12-16" },
    selectedPlan: "Today",
    closesAfterAdding: false,
  },
  {
    name: "The Week: This week",
    path: "/the-week",
    find: () => screen.findByPlaceholderText("Add a task for this week"),
    plan: { plannedWeekStart: "2026-12-14" },
    selectedPlan: "This week",
    closesAfterAdding: false,
  },
  {
    name: "All Tasks: bottom of the list",
    path: "/all-tasks",
    find: () => screen.findByPlaceholderText("Add new task"),
    plan: {},
    selectedPlan: "Not planned",
    closesAfterAdding: false,
  },
  {
    name: "All Tasks: quick add bar",
    path: "/all-tasks",
    find: openQuickAdd,
    plan: {},
    selectedPlan: "Not planned",
    closesAfterAdding: true,
  },
];

let server: FakeTaskServer;
let user: UserEvent;

const queryPanel = () => screen.queryByRole("group", { name: "Plan task for" });

/** Whether the layout gives the side panel any width, even if it's empty. */
function isPanelColumnOpen() {
  const sidePanel = screen.getAllByRole("complementary").at(-1)!;
  const columns = sidePanel.parentElement!.style.gridTemplateColumns;
  expect(columns).not.toBe("");
  return !/\s0(rem)?\s*$/.test(columns);
}

/** The side panel shows this saved task, with its plan options usable. */
async function expectPanelShows(title: string, selectedPlan: string) {
  expect(await screen.findByDisplayValue(title)).toBeTruthy();
  await waitFor(() => {
    const option = within(queryPanel()!).getByRole<HTMLButtonElement>("button", {
      name: selectedPlan,
    });
    expect(option.getAttribute("aria-pressed")).toBe("true");
    expect(option.disabled).toBe(false);
  });
}

beforeEach(() => {
  server = new FakeTaskServer();
  user = setUpTaskPages(server, new Date(2026, 11, 16, 10));
});

afterEach(tearDownTaskPages);

describe.each(fields)("$name", (field) => {
  it("adds the task on Enter without opening the side panel", async () => {
    await openPage(field.path);
    await user.type(await field.find(user), "Buy milk{Enter}");

    await waitFor(() => expect(server.tasks).toHaveLength(1));
    expect(await screen.findByText("Buy milk")).toBeTruthy();
    expect(server.tasks[0].title).toBe("Buy milk");
    expect(server.tasks[0].plannedWeekStart ?? undefined).toBe(field.plan.plannedWeekStart);
    expect(server.tasks[0].plannedDate ?? undefined).toBe(field.plan.plannedDate);
    expect(queryPanel()).toBeNull();
  });

  it("adds the task and opens it in the side panel on Shift + Enter", async () => {
    await openPage(field.path);
    await user.type(await field.find(user), `Buy milk${SHIFT_ENTER}`);

    await expectPanelShows("Buy milk", field.selectedPlan);
    expect(server.tasks.map((task) => task.title)).toEqual(["Buy milk"]);
  });

  it.each([
    ["Enter", "{Enter}"],
    ["Shift + Enter", SHIFT_ENTER],
  ])("is ready for the next task after %s", async (_name, keys) => {
    await openPage(field.path);
    const input = await field.find(user);
    await user.type(input, `Buy milk${keys}`);

    if (field.closesAfterAdding) {
      expect(input.isConnected).toBe(false);
    } else {
      expect((input as HTMLInputElement).value).toBe("");
      expect(document.activeElement).toBe(input);
    }
  });

  it("ignores blank text and trims spaces around a title", async () => {
    await openPage(field.path);
    const input = await field.find(user);

    await user.type(input, `   {Enter}${SHIFT_ENTER}`);
    expect(input.isConnected).toBe(true);
    expect(queryPanel()).toBeNull();

    await user.type(input, "Buy milk  {Enter}");
    await waitFor(() => expect(server.tasks).toHaveLength(1));
    expect(server.created.map((task) => task.title)).toEqual(["Buy milk"]);
  });

  it("keeps the opened task in the side panel when another is added before it saves", async () => {
    const releaseCreates = server.holdCreates();
    await openPage(field.path);

    await user.type(await field.find(user), `First${SHIFT_ENTER}`);
    await user.type(await field.find(user), "Second{Enter}");
    await waitFor(() => expect(server.created).toHaveLength(2));
    releaseCreates();

    await waitFor(() => expect(server.tasks).toHaveLength(2));
    await expectPanelShows("First", field.selectedPlan);
  });

  it("closes the side panel and removes the task when saving fails", async () => {
    server.failCreates = true;
    const releaseCreates = server.holdCreates();
    await openPage(field.path);

    await user.type(await field.find(user), `Buy milk${SHIFT_ENTER}`);
    expect(await screen.findByDisplayValue("Buy milk")).toBeTruthy();
    expect(isPanelColumnOpen()).toBe(true);
    releaseCreates();

    await waitFor(() => expect(queryPanel()).toBeNull());
    await waitFor(() => expect(isPanelColumnOpen()).toBe(false));
    expect(screen.queryByText("Buy milk")).toBeNull();
    expect(server.tasks).toEqual([]);
  });
});

describe("All Tasks: quick add bar", () => {
  it("is focused when opened, and Escape closes it without adding a task", async () => {
    await openPage("/all-tasks");
    const input = await openQuickAdd(user);
    expect(document.activeElement).toBe(input);

    await user.keyboard("Buy milk{Escape}");

    expect(input.isConnected).toBe(false);
    expect(screen.getByRole("button", { name: /^Add a new task/ })).toBeTruthy();
    expect(server.created).toEqual([]);
  });
});
