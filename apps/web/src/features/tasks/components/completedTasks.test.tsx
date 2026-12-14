import { cleanup, screen, waitFor, within } from "@testing-library/react";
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

// On All Tasks, finished tasks fold away into a Completed group below the rest,
// closed unless the user has opened it before. The header counts how many are
// done.

let server: FakeTaskServer;
let user: UserEvent;

const completedGroup = () => screen.queryByRole("region", { name: "Completed" });
const completedToggle = () => screen.getByRole("button", { name: /^Completed \(\d+\)$/ });
const header = () => screen.getByRole("heading", { name: "All Tasks", level: 1 }).parentElement!;
const card = (title: string) =>
  within(screen.getByText(title, { selector: "p.card-title" }).closest(".card") as HTMLElement);

async function open() {
  await openPage("/all-tasks");
  await screen.findByText("One", { selector: "p.card-title" });
}

beforeEach(() => {
  server = new FakeTaskServer();
  user = setUpTaskPages(server, new Date(2026, 11, 16, 10));
});

afterEach(tearDownTaskPages);

describe("the Completed group on All Tasks", () => {
  it("holds finished tasks out of sight, counted, below the rest", async () => {
    server.seed("One");
    server.seed("Done one", { completed: true });
    server.seed("Two");
    server.seed("Done two", { completed: true });
    await open();

    expect(shownTitles()).toEqual(["One", "Two"]);
    expect(completedToggle().textContent).toBe("Completed (2)");
    expect(completedToggle().getAttribute("aria-expanded")).toBe("false");
  });

  it("shows the finished tasks, in their order, once opened, and hides them again", async () => {
    server.seed("One");
    server.seed("Done one", { completed: true });
    server.seed("Done two", { completed: true });
    await open();

    await user.click(completedToggle());

    expect(completedToggle().getAttribute("aria-expanded")).toBe("true");
    expect(shownTitles(completedGroup()!)).toEqual(["Done one", "Done two"]);
    expect(shownTitles()).toEqual(["One", "Done one", "Done two"]);

    await user.click(completedToggle());

    expect(shownTitles()).toEqual(["One"]);
  });

  it("remembers whether it was open", async () => {
    server.seed("One");
    server.seed("Done", { completed: true });
    await open();
    await user.click(completedToggle());

    cleanup();
    await open();
    expect(shownTitles(completedGroup()!)).toEqual(["Done"]);

    await user.click(completedToggle());
    cleanup();
    await open();
    expect(shownTitles()).toEqual(["One"]);
  });

  it("takes a task in when it is ticked, and gives it back when unticked", async () => {
    server.seed("One");
    server.seed("Two");
    await open();
    expect(completedGroup()).toBeNull();

    await user.click(card("Two").getByRole("checkbox"));

    await waitFor(() => expect(shownTitles()).toEqual(["One"]));
    expect(completedToggle().textContent).toBe("Completed (1)");
    await waitFor(() => expect(server.tasks[1].completed).toBe(true));

    await user.click(completedToggle());
    await user.click(card("Two").getByRole("checkbox"));

    await waitFor(() => expect(shownTitles()).toEqual(["One", "Two"]));
    expect(completedGroup()).toBeNull();
    await waitFor(() => expect(server.tasks[1].completed).toBe(false));
  });

  it("is not there when nothing is finished", async () => {
    server.seed("One");
    await open();

    expect(completedGroup()).toBeNull();
  });

  it("counts what is done in the header", async () => {
    server.seed("One");
    server.seed("Done", { completed: true });
    server.seed("Two");
    await open();

    expect(within(header()).getByText("1 of 3 done")).toBeTruthy();

    await user.click(card("One").getByRole("checkbox"));

    expect(await within(header()).findByText("2 of 3 done")).toBeTruthy();
  });
});

describe("moving tasks with the Completed group closed", () => {
  it("saves the order around a finished task that is out of sight", async () => {
    stubDragAndDropLayout();
    server.seed("One");
    server.seed("Done", { completed: true });
    server.seed("Two");
    server.seed("Three");
    await open();
    expect(shownTitles()).toEqual(["One", "Two", "Three"]);

    await dragTask(user, "Three", -1);

    await waitFor(() =>
      expect(server.inOrder().map((task) => task.title)).toEqual(["One", "Three", "Done", "Two"])
    );
    // Every task keeps a place of its own.
    expect(new Set(server.tasks.map((task) => task.lexoRank)).size).toBe(4);
    expect(shownTitles()).toEqual(["One", "Three", "Two"]);
  });
});
