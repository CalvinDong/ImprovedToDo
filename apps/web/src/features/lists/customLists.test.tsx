import { screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  FakeTaskServer,
  goTo,
  openPage,
  setUpTaskPages,
  shownTitles,
  tearDownTaskPages,
} from "../tasks/components/testUtils";

// The user's own lists sit in the left panel. Each opens a page with only the
// tasks in that list, where new tasks are added to it. Lists can be renamed, and
// deleting one deletes its tasks.

let server: FakeTaskServer;
let user: UserEvent;

const sidebar = () => within(screen.getByRole("navigation", { name: "Lists" }));
const heading = () => screen.getByRole("heading", { level: 1 });
const newListField = () =>
  sidebar().getByRole("textbox", { name: "New list name" }) as HTMLInputElement;

async function openList(path: string, firstTitle?: string) {
  await openPage(path);
  if (firstTitle) await screen.findByText(firstTitle, { selector: "p.card-title" });
  else await screen.findByRole("navigation", { name: "Lists" });
}

async function openTask(title: string) {
  await user.click(await screen.findByText(title, { selector: "p.card-title" }));
  await screen.findByRole("region", { name: "Task details" });
}

async function chooseFromListMenu(item: string) {
  await user.click(screen.getByRole("button", { name: "List options" }));
  await user.click(screen.getByRole("menuitem", { name: item }));
}

beforeEach(() => {
  server = new FakeTaskServer();
  user = setUpTaskPages(server, new Date(2026, 11, 16, 10));
});

afterEach(tearDownTaskPages);

describe("the lists in the left panel", () => {
  it("shows each of the user's lists, which opens a page of only its tasks", async () => {
    const groceries = server.seedList("Groceries");
    const work = server.seedList("Work");
    server.seed("Milk", { todoListId: groceries.id });
    server.seed("Report", { todoListId: work.id });
    server.seed("Loose task");
    server.seed("Eggs", { todoListId: groceries.id });
    await openList("/all-tasks", "Milk");

    const links = await sidebar().findAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(["Groceries", "Work"]);

    await user.click(sidebar().getByRole("link", { name: "Groceries" }));

    await waitFor(() => expect(heading().textContent).toBe("Groceries"));
    expect(shownTitles()).toEqual(["Milk", "Eggs"]);
    expect(sidebar().getByRole("link", { name: "Groceries" }).getAttribute("aria-current")).toBe("page");
  });

  it("makes a new list, which goes last and opens empty", async () => {
    server.seedList("Groceries");
    server.seed("Loose task");
    await openList("/all-tasks", "Loose task");

    // Always there to type into, with nothing to open first.
    expect(newListField().placeholder).toBe("New list");
    await user.type(newListField(), "  Holiday {Enter}");

    await waitFor(() => expect(heading().textContent).toBe("Holiday"));
    expect(server.lists.map((list) => list.name)).toEqual(["Groceries", "Holiday"]);
    expect(sidebar().getAllByRole("link").map((link) => link.textContent)).toEqual(["Groceries", "Holiday"]);
    expect(shownTitles()).toEqual([]);
    // Ready for another.
    expect(newListField().value).toBe("");
  });

  it("doesn't make a list without a name", async () => {
    await openList("/all-tasks");

    await user.type(newListField(), "   {Enter}");

    expect(server.lists).toEqual([]);
    expect(sidebar().queryAllByRole("link")).toEqual([]);
  });

  it("clears the name and leaves the field on Escape, without making a list", async () => {
    await openList("/all-tasks");

    await user.type(newListField(), "Holiday{Escape}");

    expect(newListField().value).toBe("");
    expect(document.activeElement).not.toBe(newListField());
    await user.type(newListField(), "{Enter}");
    expect(server.lists).toEqual([]);
  });

  it("keeps what was typed when the field is left, until Enter makes the list", async () => {
    await openList("/all-tasks");

    await user.type(newListField(), "Holiday");
    await user.click(document.body);

    expect(newListField().value).toBe("Holiday");
    expect(server.lists).toEqual([]);

    await user.type(newListField(), "{Enter}");
    await waitFor(() => expect(server.lists.map((list) => list.name)).toEqual(["Holiday"]));
  });

  it("says so when a list could not be made", async () => {
    server.failLists = true;
    await openList("/all-tasks");

    await user.type(newListField(), "Holiday{Enter}");

    expect((await sidebar().findByRole("alert")).textContent).toMatch(/could not be created/);
    expect(sidebar().queryAllByRole("link")).toEqual([]);
  });
});

describe("a list's page", () => {
  it("adds new tasks to the list, so they show there and in All Tasks", async () => {
    const groceries = server.seedList("Groceries");
    server.seed("Milk", { todoListId: groceries.id });
    server.seed("Loose task");
    await openList(`/lists/${groceries.id}`, "Milk");

    await user.type(screen.getAllByRole("textbox", { name: "Add new task" }).at(-1)!, "Bread{Enter}");

    expect(await screen.findByText("Bread", { selector: "p.card-title" })).toBeTruthy();
    await waitFor(() => expect(server.tasks.find((t) => t.title === "Bread")?.todoListId).toBe(groceries.id));
    expect(shownTitles()).toEqual(["Milk", "Bread"]);

    await goTo("/all-tasks");
    expect(shownTitles()).toEqual(["Milk", "Loose task", "Bread"]);
  });

  it("adds tasks from All Tasks to no list", async () => {
    server.seedList("Groceries");
    server.seed("Loose task");
    await openList("/all-tasks", "Loose task");

    await user.type(screen.getAllByRole("textbox", { name: "Add new task" }).at(-1)!, "Another{Enter}");

    await waitFor(() => expect(server.created).toHaveLength(1));
    expect(server.created[0].todoListId ?? null).toBeNull();
  });

  it("counts and folds away only its own finished tasks", async () => {
    const groceries = server.seedList("Groceries");
    server.seed("Milk", { todoListId: groceries.id });
    server.seed("Bought eggs", { todoListId: groceries.id, completed: true });
    server.seed("Finished elsewhere", { completed: true });
    await openList(`/lists/${groceries.id}`, "Milk");

    expect(screen.getByText("1 of 2 done")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Completed (1)" })).toBeTruthy();
  });

  it("says when the list doesn't exist", async () => {
    server.seed("Loose task");
    await openList("/lists/missing");

    expect(await screen.findByRole("heading", { name: "List not found" })).toBeTruthy();
    expect(shownTitles()).toEqual([]);
  });

  it("renames the list, in its heading and the left panel", async () => {
    const groceries = server.seedList("Groceries");
    await openList(`/lists/${groceries.id}`);
    await waitFor(() => expect(heading().textContent).toBe("Groceries"));

    await chooseFromListMenu("Rename list");
    const input = screen.getByRole("textbox", { name: "List name" });
    await user.clear(input);
    await user.type(input, "Shopping{Enter}");

    await waitFor(() => expect(heading().textContent).toBe("Shopping"));
    expect(sidebar().getByRole("link", { name: "Shopping" })).toBeTruthy();
    expect(server.lists[0].name).toBe("Shopping");
  });

  it("renames the list by clicking its title, with the old name selected to type over", async () => {
    const groceries = server.seedList("Groceries");
    await openList(`/lists/${groceries.id}`);
    await waitFor(() => expect(heading().textContent).toBe("Groceries"));

    await user.click(within(heading()).getByRole("button", { name: "Groceries" }));
    const input = screen.getByRole("textbox", { name: "List name" }) as HTMLInputElement;
    expect(document.activeElement).toBe(input);
    expect(input.value.slice(input.selectionStart!, input.selectionEnd!)).toBe("Groceries");

    await user.keyboard("Shopping{Enter}");

    await waitFor(() => expect(heading().textContent).toBe("Shopping"));
    expect(sidebar().getByRole("link", { name: "Shopping" })).toBeTruthy();
    expect(server.lists[0].name).toBe("Shopping");
  });

  it("saves a long name on Enter as one line, even when pasted from several", async () => {
    const groceries = server.seedList("Groceries");
    const longName = "Everything to pick up from the shops before the family arrives";
    await openList(`/lists/${groceries.id}`);
    await waitFor(() => expect(heading().textContent).toBe("Groceries"));

    await user.click(within(heading()).getByRole("button", { name: "Groceries" }));
    await user.paste("Everything to pick up\nfrom the shops\r\n before the family arrives");
    await user.keyboard("{Enter}");

    await waitFor(() => expect(server.lists[0].name).toBe(longName));
    expect(heading().textContent).toBe(longName);
    expect(sidebar().getByRole("link", { name: longName })).toBeTruthy();
  });

  it("saves the new name when the title field is left", async () => {
    const groceries = server.seedList("Groceries");
    await openList(`/lists/${groceries.id}`);
    await waitFor(() => expect(heading().textContent).toBe("Groceries"));

    await user.click(within(heading()).getByRole("button", { name: "Groceries" }));
    await user.keyboard("Shopping");
    await user.click(document.body);

    await waitFor(() => expect(heading().textContent).toBe("Shopping"));
    await waitFor(() => expect(server.lists[0].name).toBe("Shopping"));
  });

  it("keeps the old name when renaming from the title is cancelled or left blank", async () => {
    const groceries = server.seedList("Groceries");
    await openList(`/lists/${groceries.id}`);
    await waitFor(() => expect(heading().textContent).toBe("Groceries"));
    const title = () => within(heading()).getByRole("button", { name: "Groceries" });

    await user.click(title());
    await user.keyboard("Junk{Escape}");
    expect(screen.queryByRole("textbox", { name: "List name" })).toBeNull();
    expect(heading().textContent).toBe("Groceries");

    await user.click(title());
    await user.keyboard("{Backspace}{Enter}");
    expect(heading().textContent).toBe("Groceries");

    await user.click(title());
    await user.keyboard("   ");
    await user.click(document.body);

    expect(heading().textContent).toBe("Groceries");
    expect(server.lists[0].name).toBe("Groceries");
  });

  it("keeps the old name when the rename is abandoned or blank", async () => {
    const groceries = server.seedList("Groceries");
    await openList(`/lists/${groceries.id}`);
    await waitFor(() => expect(heading().textContent).toBe("Groceries"));

    await chooseFromListMenu("Rename list");
    await user.type(screen.getByRole("textbox", { name: "List name" }), "Junk{Escape}");
    expect(heading().textContent).toBe("Groceries");

    await chooseFromListMenu("Rename list");
    await user.clear(screen.getByRole("textbox", { name: "List name" }));
    await user.keyboard("{Enter}");

    expect(heading().textContent).toBe("Groceries");
    expect(server.lists[0].name).toBe("Groceries");
  });

  it("restores the old name when the rename fails", async () => {
    const groceries = server.seedList("Groceries");
    await openList(`/lists/${groceries.id}`);
    await waitFor(() => expect(heading().textContent).toBe("Groceries"));
    server.failLists = true;

    await chooseFromListMenu("Rename list");
    const input = screen.getByRole("textbox", { name: "List name" });
    await user.clear(input);
    await user.type(input, "Shopping{Enter}");

    expect((await screen.findByRole("alert")).textContent).toMatch(/could not be renamed/);
    expect(heading().textContent).toBe("Groceries");
    expect(sidebar().getByRole("link", { name: "Groceries" })).toBeTruthy();
  });

  it("deletes the list and its tasks once confirmed, then shows All Tasks", async () => {
    const groceries = server.seedList("Groceries");
    const work = server.seedList("Work");
    server.seed("Milk", { todoListId: groceries.id });
    server.seed("Eggs", { todoListId: groceries.id });
    server.seed("Report", { todoListId: work.id });
    server.seed("Loose task");
    await openList(`/lists/${groceries.id}`, "Milk");

    await chooseFromListMenu("Delete list");
    const confirm = screen.getByRole("alertdialog", { name: "Delete Groceries?" });
    expect(confirm.textContent).toMatch(/and its 2 tasks/);

    await user.click(within(confirm).getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(heading().textContent).toBe("All Tasks"));
    expect(shownTitles()).toEqual(["Report", "Loose task"]);
    expect(sidebar().getAllByRole("link").map((link) => link.textContent)).toEqual(["Work"]);
    expect(server.lists.map((list) => list.name)).toEqual(["Work"]);
    expect(server.tasks.map((task) => task.title)).toEqual(["Report", "Loose task"]);
  });

  it("keeps the list when deleting it is cancelled", async () => {
    const groceries = server.seedList("Groceries");
    server.seed("Milk", { todoListId: groceries.id });
    await openList(`/lists/${groceries.id}`, "Milk");

    await chooseFromListMenu("Delete list");
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(heading().textContent).toBe("Groceries");
    expect(server.lists).toHaveLength(1);
    expect(server.tasks).toHaveLength(1);
  });

  it("stays on the list, with its tasks, when deleting it fails", async () => {
    const groceries = server.seedList("Groceries");
    server.seed("Milk", { todoListId: groceries.id });
    await openList(`/lists/${groceries.id}`, "Milk");
    server.failLists = true;

    await chooseFromListMenu("Delete list");
    await user.click(screen.getByRole("button", { name: "Delete" }));

    expect((await screen.findByRole("alert")).textContent).toMatch(/could not be deleted/);
    expect(heading().textContent).toBe("Groceries");
    expect(shownTitles()).toEqual(["Milk"]);
  });
});

describe("moving a task between lists from the task panel", () => {
  it("moves it into another list, and out of every list", async () => {
    const groceries = server.seedList("Groceries");
    const work = server.seedList("Work");
    server.seed("Milk", { todoListId: groceries.id });
    server.seed("Eggs", { todoListId: groceries.id });
    await openList(`/lists/${groceries.id}`, "Milk");
    await openTask("Milk");

    const picker = screen.getByRole("combobox", { name: "List" }) as HTMLSelectElement;
    expect(picker.value).toBe(groceries.id);

    await user.selectOptions(picker, "Work");

    await waitFor(() => expect(shownTitles()).toEqual(["Eggs"]));
    await waitFor(() => expect(server.tasks[0].todoListId).toBe(work.id));

    await goTo(`/lists/${work.id}`);
    expect(shownTitles()).toEqual(["Milk"]);

    await user.selectOptions(screen.getByRole("combobox", { name: "List" }), "No list");

    await waitFor(() => expect(server.tasks[0].todoListId).toBeNull());
    expect(shownTitles()).toEqual([]);
  });
});
