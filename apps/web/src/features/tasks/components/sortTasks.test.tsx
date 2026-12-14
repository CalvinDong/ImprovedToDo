import { screen, waitFor, within } from "@testing-library/react";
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

const section = (name: string) => screen.getByRole("region", { name });
const sortControl = (list: string) =>
  within(screen.getByRole("group", { name: `Sort ${list}` }));
const queryHandle = (title: string) =>
  screen.queryByRole("button", { name: `Drag "${title}"` });

async function chooseSort(list: string, option: string) {
  await user.click(sortControl(list).getByRole("button", { name: /^Sort/ }));
  await user.click(sortControl(list).getByRole("button", { name: option }));
}

beforeEach(() => {
  server = new FakeTaskServer();
  user = setUpTaskPages(server, new Date(2026, 11, 16, 10));
  stubDragAndDropLayout();
});

afterEach(tearDownTaskPages);

describe.each([
  { list: "Today", path: "/the-week", plan: TODAY, addLabel: "Add a task for today" },
  { list: "This week", path: "/the-week", plan: THIS_WEEK, addLabel: "Add a task for this week" },
  { list: "All Tasks", path: "/all-tasks", plan: {}, addLabel: "Add new task" },
])("sorting $list", ({ list, path, plan, addLabel }) => {
  beforeEach(async () => {
    for (const title of ["Banana", "Cherry", "Apple"]) server.seed(title, plan);
    await openPage(path);
    await screen.findByText("Banana");
  });

  it("sorts, changes direction and goes back to the user's order", async () => {
    await chooseSort(list, "Alphabetical");
    expect(shownTitles()).toEqual(["Apple", "Banana", "Cherry"]);
    expect(sortControl(list).getByRole("button", { name: "Sort: Alphabetical" })).toBeTruthy();
    expect(queryHandle("Banana")).toBeNull();

    await user.click(
      sortControl(list).getByRole("button", { name: "A to Z. Switch to Z to A" })
    );
    expect(shownTitles()).toEqual(["Cherry", "Banana", "Apple"]);

    await chooseSort(list, "A to Z");
    expect(shownTitles()).toEqual(["Apple", "Banana", "Cherry"]);

    await chooseSort(list, "My order");
    expect(shownTitles()).toEqual(["Banana", "Cherry", "Apple"]);

    // Sorting saved nothing, and dragging works again.
    expect(server.inOrder().map((task) => task.title)).toEqual(["Banana", "Cherry", "Apple"]);
    await dragTask(user, "Apple", -2);
    await waitFor(() => expect(shownTitles()).toEqual(["Apple", "Banana", "Cherry"]));
  });

  it("puts a new task in its sorted place, and last in the user's order", async () => {
    await chooseSort(list, "Alphabetical");

    await user.type(screen.getByPlaceholderText(addLabel), "Blueberry{Enter}");

    await waitFor(() =>
      expect(shownTitles()).toEqual(["Apple", "Banana", "Blueberry", "Cherry"])
    );
    await waitFor(() => expect(server.tasks).toHaveLength(4));
    await chooseSort(list, "My order");
    expect(shownTitles()).toEqual(["Banana", "Cherry", "Apple", "Blueberry"]);
  });

  it("closes the menu on Escape, on a press elsewhere and on tabbing away", async () => {
    const trigger = sortControl(list).getByRole("button", { name: "Sort" });
    const queryOption = () => sortControl(list).queryByRole("button", { name: "Due date" });
    expect(queryOption()).toBeNull();

    await user.click(trigger);
    expect(queryOption()).not.toBeNull();
    await user.keyboard("{Escape}");
    expect(queryOption()).toBeNull();
    expect(document.activeElement).toBe(trigger);

    await user.click(trigger);
    await user.click(screen.getAllByRole("heading")[0]);
    expect(queryOption()).toBeNull();

    await user.click(trigger);
    sortControl(list).getByRole("button", { name: "Alphabetical" }).focus();
    await user.tab();
    expect(queryOption()).toBeNull();
  });
});

describe("sorting on The Week", () => {
  beforeEach(async () => {
    server.seed("B today", TODAY);
    server.seed("A today", TODAY);
    server.seed("B week", THIS_WEEK);
    server.seed("A week", THIS_WEEK);
    await openPage("/the-week");
    await screen.findByText("B today");
  });

  it("sorts each section on its own", async () => {
    await chooseSort("This week", "Alphabetical");

    expect(shownTitles(section("This week"))).toEqual(["A week", "B week"]);
    expect(shownTitles(section("Today"))).toEqual(["B today", "A today"]);
    expect(queryHandle("B week")).toBeNull();
    expect(queryHandle("B today")).not.toBeNull();
  });

  it("hides the sort of a collapsed section, but keeps it for when it opens", async () => {
    await chooseSort("This week", "Alphabetical");

    await user.click(screen.getByRole("button", { name: "This week" }));
    expect(screen.queryByRole("group", { name: "Sort This week" })).toBeNull();
    expect(screen.queryByRole("group", { name: "Sort Today" })).not.toBeNull();

    await user.click(screen.getByRole("button", { name: "This week" }));
    expect(shownTitles(section("This week"))).toEqual(["A week", "B week"]);
  });
});
