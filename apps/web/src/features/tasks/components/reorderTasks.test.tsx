import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  dragTask,
  FakeTaskServer,
  goTo,
  openPage,
  setUpTaskPages,
  shownTitles,
  stubDragAndDropLayout,
  tearDownTaskPages,
} from "./testUtils";

const THIS_WEEK = { plannedWeekStart: "2026-12-14" };
const TODAY = { ...THIS_WEEK, plannedDate: "2026-12-16" };

let server: FakeTaskServer;
let user: UserEvent;

/** The order the server has for a page. */
const savedOrder = (path: string) =>
  server
    .inOrder(path === "/the-week" ? "weekLexoRank" : "lexoRank")
    .map((task) => task.title);
const section = (name: string) => screen.getByRole("region", { name });

async function reopenPage(path: string) {
  cleanup();
  await openPage(path);
  await screen.findByText("One");
}

beforeEach(() => {
  server = new FakeTaskServer();
  user = setUpTaskPages(server, new Date(2026, 11, 16, 10));
  stubDragAndDropLayout();
});

afterEach(tearDownTaskPages);

describe.each([
  { name: "The Week: Today", path: "/the-week", plan: TODAY, addLabel: "Add a task for today" },
  { name: "The Week: This week", path: "/the-week", plan: THIS_WEEK, addLabel: "Add a task for this week" },
  { name: "All Tasks", path: "/all-tasks", plan: {}, addLabel: "Add new task" },
])("$name", ({ path, plan, addLabel }) => {
  beforeEach(async () => {
    for (const title of ["One", "Two", "Three"]) server.seed(title, plan);
    await openPage(path);
    await screen.findByText("One");
  });

  it.each([
    ["down to the end", "One", 2, ["Two", "Three", "One"]],
    ["up to the start", "Three", -2, ["Three", "One", "Two"]],
    ["into the middle", "Three", -1, ["One", "Three", "Two"]],
  ])("saves the order when a task is dragged %s", async (_name, title, steps, expected) => {
    await dragTask(user, title, steps);

    await waitFor(() => expect(savedOrder(path)).toEqual(expected));
    await waitFor(() => expect(shownTitles()).toEqual(expected));

    await reopenPage(path);
    expect(shownTitles()).toEqual(expected);
  });

  it.each([
    {
      first: "the new task",
      drags: [
        { title: "New", steps: -3, expected: ["New", "One", "Two", "Three"] },
        { title: "New", steps: 1, expected: ["One", "New", "Two", "Three"] },
        { title: "Three", steps: -1, expected: ["One", "New", "Three", "Two"] },
      ],
    },
    {
      first: "another task",
      drags: [
        { title: "Three", steps: -2, expected: ["Three", "One", "Two", "New"] },
        { title: "One", steps: 1, expected: ["Three", "Two", "One", "New"] },
        { title: "New", steps: -1, expected: ["Three", "Two", "New", "One"] },
      ],
    },
  ])("keeps working after adding a task and dragging $first", async ({ drags }) => {
    // The new task has to be on screen with its temporary id before it is saved.
    const releaseCreates = server.holdCreates();
    await user.type(screen.getByPlaceholderText(addLabel), "New{Enter}");
    await screen.findByText("New");
    releaseCreates();
    await waitFor(() => expect(server.tasks).toHaveLength(4));

    for (const { title, steps, expected } of drags) {
      // Lets the list load again and dnd-kit settle, as it would between real drags.
      await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
      await dragTask(user, title, steps);
      await waitFor(() => expect(savedOrder(path)).toEqual(expected));
      await waitFor(() => expect(shownTitles()).toEqual(expected));
    }
  });

  it("restores the order and explains when saving fails", async () => {
    server.failUpdates = true;

    await dragTask(user, "One", 2);

    expect((await screen.findByRole("alert")).textContent).toContain(
      "could not be moved"
    );
    await waitFor(() => expect(shownTitles()).toEqual(["One", "Two", "Three"]));
    expect(savedOrder(path)).toEqual(["One", "Two", "Three"]);
  });
});

describe("The Week and All Tasks have separate orders", () => {
  async function open(path: string) {
    await openPage(path);
    await screen.findByText("One");
  }

  it.each([
    { moved: "/the-week", other: "/all-tasks" },
    { moved: "/all-tasks", other: "/the-week" },
  ])("dragging on $moved leaves $other as it was", async ({ moved, other }) => {
    for (const title of ["One", "Two", "Three"]) server.seed(title, THIS_WEEK);
    await open(moved);

    await dragTask(user, "Three", -2);
    await waitFor(() => expect(shownTitles()).toEqual(["Three", "One", "Two"]));
    await waitFor(() =>
      expect(savedOrder(moved)).toEqual(["Three", "One", "Two"])
    );

    // Both straight away, and after loading everything from the server again.
    await goTo(other);
    await waitFor(() => expect(shownTitles()).toEqual(["One", "Two", "Three"]));
    await reopenPage(other);
    expect(shownTitles()).toEqual(["One", "Two", "Three"]);
    await reopenPage(moved);
    expect(shownTitles()).toEqual(["Three", "One", "Two"]);
  });

  it("places a task correctly when the other section's tasks sit between", async () => {
    // For today has the rank halfway between One and Two.
    server.seed("One", { ...THIS_WEEK, weekLexoRank: "U" });
    server.seed("For today", { ...TODAY, weekLexoRank: "b" });
    server.seed("Two", { ...THIS_WEEK, weekLexoRank: "j" });
    server.seed("Three", { ...THIS_WEEK, weekLexoRank: "r" });
    server.seed("Last week", { plannedWeekStart: "2026-12-07", weekLexoRank: "c" });
    await open("/the-week");

    await dragTask(user, "Three", -1);

    await waitFor(() =>
      expect(
        savedOrder("/the-week").filter((title) => title !== "Last week")
      ).toEqual(["One", "Three", "For today", "Two"])
    );
    expect(new Set(server.tasks.map((task) => task.weekLexoRank)).size).toBe(5);
    expect(shownTitles(section("This week"))).toEqual(["One", "Three", "Two"]);
    expect(shownTitles(section("Today"))).toEqual(["For today"]);
  });

  it("adds new tasks last on both pages", async () => {
    // A rank at the end of All Tasks would come before One on The Week.
    server.seed("One", { ...THIS_WEEK, lexoRank: "A", weekLexoRank: "r" });
    server.seed("Two", { ...THIS_WEEK, lexoRank: "B", weekLexoRank: "U" });
    await open("/the-week");

    const input = screen.getByPlaceholderText("Add a task for this week");
    await user.type(input, "Three{Enter}Four{Enter}");
    await waitFor(() => expect(server.tasks).toHaveLength(4));

    await reopenPage("/the-week");
    expect(shownTitles()).toEqual(["Two", "One", "Three", "Four"]);
    await reopenPage("/all-tasks");
    expect(shownTitles()).toEqual(["One", "Two", "Three", "Four"]);
  });
});

describe("Changing a task's plan", () => {
  beforeEach(async () => {
    server.seed("One", { ...THIS_WEEK, dueDate: "2026-12-16" });
    server.seed("Two", TODAY);
    server.seed("Three", TODAY);
    server.seed("Four", THIS_WEEK);
    await openPage("/the-week");
    await screen.findByText("One");
  });

  it("puts a task added to Today last there, and leaves All Tasks alone", async () => {
    await user.click(screen.getByRole("button", { name: 'Add "One" to Today' }));

    const expected = ["Two", "Three", "One"];
    await waitFor(() => expect(shownTitles(section("Today"))).toEqual(expected));
    await waitFor(() => expect(server.tasks[0].plannedDate).toBe("2026-12-16"));

    await reopenPage("/the-week");
    expect(shownTitles(section("Today"))).toEqual(expected);
    await reopenPage("/all-tasks");
    expect(shownTitles()).toEqual(["One", "Two", "Three", "Four"]);
  });

  it("keeps a task's place when its due date changes but its section doesn't", async () => {
    await user.click(screen.getByText("One"));
    fireEvent.change(await screen.findByLabelText("Due date"), {
      target: { value: "2026-12-18" },
    });

    await waitFor(() => expect(server.tasks[0].plannedDate).toBe("2026-12-18"));
    await reopenPage("/the-week");
    expect(shownTitles(section("This week"))).toEqual(["One", "Four"]);
  });
});

describe("All Tasks sorted another way", () => {
  it("has no drag handles", async () => {
    server.seed("One");
    await openPage("/all-tasks");
    await screen.findByText("One");
    expect(screen.queryByRole("button", { name: 'Drag "One"' })).not.toBeNull();

    await user.click(screen.getByRole("button", { name: "Sort" }));
    await user.click(screen.getByRole("button", { name: "Alphabetical" }));

    expect(screen.queryByRole("button", { name: 'Drag "One"' })).toBeNull();
  });
});

describe("The drag handle", () => {
  it.each(["/all-tasks", "/the-week"])("is the first thing on a card, before the checkbox, on %s", async (path) => {
    server.seed("One", TODAY);
    await openPage(path);
    await screen.findByText("One");

    const handle = screen.getByRole("button", { name: 'Drag "One"' });
    const row = handle.parentElement!;
    const checkbox = row.querySelector('input[type="checkbox"]')!;

    expect(row.firstElementChild).toBe(handle);
    expect(handle.compareDocumentPosition(checkbox) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
