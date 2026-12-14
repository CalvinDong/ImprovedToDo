import { cleanup, screen, waitFor } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  dragTask,
  FakeTaskServer,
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

const savedOrder = () => server.inOrder().map((task) => task.title);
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
  { name: "The Week: Today", path: "/the-week", plan: TODAY },
  { name: "The Week: This week", path: "/the-week", plan: THIS_WEEK },
  { name: "All Tasks", path: "/all-tasks", plan: {} },
])("$name", ({ path, plan }) => {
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

    await waitFor(() => expect(savedOrder()).toEqual(expected));
    await waitFor(() => expect(shownTitles()).toEqual(expected));

    await reopenPage(path);
    expect(shownTitles()).toEqual(expected);
  });

  it("restores the order and explains when saving fails", async () => {
    server.failUpdates = true;

    await dragTask(user, "One", 2);

    expect((await screen.findByRole("alert")).textContent).toContain(
      "could not be moved"
    );
    await waitFor(() => expect(shownTitles()).toEqual(["One", "Two", "Three"]));
    expect(savedOrder()).toEqual(["One", "Two", "Three"]);
  });
});

describe("The Week and All Tasks share one order", () => {
  it("places a task correctly when hidden tasks sit between the visible ones", async () => {
    // Unplanned has the rank halfway between One and Two.
    server.seed("One", { ...THIS_WEEK, lexoRank: "U" });
    server.seed("Unplanned", { lexoRank: "b" });
    server.seed("Two", { ...THIS_WEEK, lexoRank: "j" });
    server.seed("For today", { ...TODAY, lexoRank: "r" });
    server.seed("Three", { ...THIS_WEEK, lexoRank: "v" });
    await openPage("/the-week");
    await screen.findByText("One");

    await dragTask(user, "Three", -1);

    const expected = ["One", "Three", "Unplanned", "Two", "For today"];
    await waitFor(() => expect(savedOrder()).toEqual(expected));
    expect(new Set(server.tasks.map((task) => task.lexoRank)).size).toBe(5);
    await waitFor(() =>
      expect(shownTitles(section("This week"))).toEqual(["One", "Three", "Two"])
    );
    expect(shownTitles(section("Today"))).toEqual(["For today"]);

    await reopenPage("/all-tasks");
    expect(shownTitles()).toEqual(expected);
  });
});

describe("All Tasks sorted another way", () => {
  it("has no drag handles", async () => {
    server.seed("One");
    await openPage("/all-tasks");
    await screen.findByText("One");
    expect(screen.queryByRole("button", { name: 'Drag "One"' })).not.toBeNull();

    await user.click(screen.getByRole("button", { name: /^Alphabetical/ }));

    expect(screen.queryByRole("button", { name: 'Drag "One"' })).toBeNull();
  });
});
