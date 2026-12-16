import { cleanup, screen, waitFor, within } from "@testing-library/react";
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

// Folders group lists in the navigation panel. They open and close, can be
// renamed, and ungrouped or deleted from their menu. A list moves between them
// from its page's menu as well as by dragging; dragging itself needs a browser.

let server: FakeTaskServer;
let user: UserEvent;

const sidebar = () => within(screen.getByRole("navigation", { name: "Lists" }));
// A closed folder holding the open list says so after its name.
const folderToggle = (name: string) =>
  sidebar().getByRole("button", { name: new RegExp(`^${name}(, contains the open list)?$`) });
const folderLists = (name: string) =>
  [...(document.querySelector(`ul[aria-label="${name}"]`)?.querySelectorAll("a") ?? [])].map(
    (link) => link.textContent
  );
/** The panel as shown: "A, Folder[B, C], D", leaving out the lists of closed folders. */
const shownPanel = () =>
  [...sidebar().getByRole("list", { name: "" }).children]
    .map((item) => {
      const toggle = item.querySelector("button[aria-expanded]");
      if (!toggle) return item.textContent;
      const name = toggle.textContent;
      return `${name}[${folderLists(name!).join(", ")}]`;
    })
    .join(", ");

async function open(path: string) {
  await openPage(path);
  await waitFor(() => expect(sidebar().queryAllByRole("link").length).toBeGreaterThan(0));
}

async function chooseFromFolderMenu(folder: string, item: string) {
  await user.click(sidebar().getByRole("button", { name: `Folder options for ${folder}` }));
  await user.click(sidebar().getByRole("menuitem", { name: item }));
}

const moveChoices = () => within(screen.getByRole("group", { name: /^Move .* to$/ }));

async function moveOpenListTo(destination: string) {
  await user.click(screen.getByRole("button", { name: "List options" }));
  await user.click(screen.getByRole("menuitem", { name: "Move to folder…" }));
  await user.click(moveChoices().getByRole("button", { name: destination }));
}

beforeEach(() => {
  server = new FakeTaskServer();
  user = setUpTaskPages(server, new Date(2026, 11, 16, 10));
});

afterEach(tearDownTaskPages);

describe("folders in the navigation panel", () => {
  it("show their lists under them, in order, among the lists outside folders", async () => {
    const a = server.seedList("Groceries");
    const b = server.seedList("Work");
    server.seedList("Home");
    server.seedFolder("Errands", [b.id, a.id]);
    await open("/all-tasks");

    expect(shownPanel()).toBe("Home, Errands[Work, Groceries]");
    expect(folderToggle("Errands").getAttribute("aria-expanded")).toBe("true");
  });

  it("close and open, and stay as they were left", async () => {
    const a = server.seedList("Groceries");
    server.seedFolder("Errands", [a.id]);
    await open("/all-tasks");

    await user.click(folderToggle("Errands"));

    expect(folderToggle("Errands").getAttribute("aria-expanded")).toBe("false");
    expect(sidebar().queryByRole("link", { name: "Groceries" })).toBeNull();

    cleanup();
    await openPage("/all-tasks");
    expect((await sidebar().findByRole("button", { name: "Errands" })).getAttribute("aria-expanded")).toBe("false");

    await user.click(folderToggle("Errands"));
    expect(sidebar().getByRole("link", { name: "Groceries" })).toBeTruthy();
  });

  it("are renamed from their menu, and keep their name when that is cancelled", async () => {
    const a = server.seedList("Groceries");
    server.seedFolder("Errands", [a.id]);
    await open("/all-tasks");

    await chooseFromFolderMenu("Errands", "Rename folder");
    await user.keyboard("Weekend{Escape}");
    expect(folderToggle("Errands")).toBeTruthy();

    await chooseFromFolderMenu("Errands", "Rename folder");
    const field = sidebar().getByRole("textbox", { name: "Folder name" });
    await user.clear(field);
    await user.type(field, " Weekend {Enter}");

    expect(await sidebar().findByRole("button", { name: "Weekend" })).toBeTruthy();
    await waitFor(() => expect(server.folders[0].name).toBe("Weekend"));
  });

  it("ungroup from their menu, their lists taking the folder's place and keeping their tasks", async () => {
    const a = server.seedList("Groceries");
    const b = server.seedList("Work");
    server.seedFolder("Errands", [a.id, b.id]);
    server.seedList("Home");
    server.seed("Milk", { todoListId: a.id });
    await open("/all-tasks");

    await chooseFromFolderMenu("Errands", "Ungroup");

    await waitFor(() => expect(shownPanel()).toBe("Groceries, Work, Home"));
    expect(server.describeLists()).toBe("Groceries, Work, Home");
    expect(shownTitles()).toEqual(["Milk"]);
  });

  it("are deleted with their lists and tasks, once confirmed, when the user has chosen that", async () => {
    server.settings.deleteListsWithFolder = true;
    const a = server.seedList("Groceries");
    const b = server.seedList("Work");
    server.seedFolder("Errands", [a.id, b.id]);
    server.seedList("Home");
    server.seed("Milk", { todoListId: a.id });
    server.seed("Loose task");
    await open(`/lists/${a.id}`);
    await screen.findByText("Milk", { selector: "p.card-title" });

    await chooseFromFolderMenu("Errands", "Delete folder");
    const confirm = sidebar().getByRole("alertdialog", { name: "Delete Errands?" });
    expect(confirm.textContent).toMatch(/and its 2 lists, with their tasks/);
    await user.click(within(confirm).getByRole("button", { name: "Delete" }));

    // The list on show went with it, so All Tasks shows instead.
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("All Tasks"));
    expect(shownPanel()).toBe("Home");
    expect(shownTitles()).toEqual(["Loose task"]);
    expect(server.describeLists()).toBe("Home");
  });

  it("are kept when deleting one is cancelled", async () => {
    server.settings.deleteListsWithFolder = true;
    const a = server.seedList("Groceries");
    server.seedFolder("Errands", [a.id]);
    await open("/all-tasks");

    await chooseFromFolderMenu("Errands", "Delete folder");
    await user.click(sidebar().getByRole("button", { name: "Cancel" }));

    expect(sidebar().queryByRole("alertdialog")).toBeNull();
    expect(server.describeLists()).toBe("Errands[Groceries]");
  });
});

describe("a closed folder holding the open list", () => {
  /** What a folder tells screen readers after its name, which goes with its highlight. */
  const folderNote = (name: string) =>
    folderToggle(name).textContent?.slice(name.length).replace(/^,\s*/, "") || null;

  it("is marked as holding it, until opened to show the list itself", async () => {
    const a = server.seedList("Groceries");
    server.seedFolder("Errands", [a.id]);
    await open(`/lists/${a.id}`);
    expect(folderNote("Errands")).toBeNull();

    await user.click(folderToggle("Errands"));

    expect(folderNote("Errands")).toBe("contains the open list");

    await user.click(folderToggle("Errands"));

    expect(folderNote("Errands")).toBeNull();
    expect(sidebar().getByRole("link", { name: "Groceries" }).getAttribute("aria-current")).toBe("page");
  });

  it("isn't marked when the open page is elsewhere, and follows the user between pages", async () => {
    const a = server.seedList("Groceries");
    const b = server.seedList("Work");
    const c = server.seedList("Home");
    server.seedFolder("Errands", [a.id]);
    server.seedFolder("Office", [b.id]);
    localStorage.setItem("closed_list_folders", JSON.stringify(["folder-1", "folder-2"]));
    await open(`/lists/${c.id}`);

    expect(folderNote("Errands")).toBeNull();
    expect(folderNote("Office")).toBeNull();

    await goTo(`/lists/${b.id}`);
    expect(folderNote("Errands")).toBeNull();
    expect(folderNote("Office")).toBe("contains the open list");

    await goTo(`/lists/${a.id}`);
    expect(folderNote("Errands")).toBe("contains the open list");
    expect(folderNote("Office")).toBeNull();

    await goTo("/all-tasks");
    expect(folderNote("Errands")).toBeNull();
  });
});

describe("making a list in a folder", () => {
  const field = (folder: string) =>
    sidebar().getByRole<HTMLInputElement>("textbox", { name: `New list in ${folder}` });

  it("puts it last in that folder and opens it, ready for another", async () => {
    const a = server.seedList("Groceries");
    server.seedFolder("Errands", [a.id]);
    server.seedList("Home");
    await open("/all-tasks");

    expect(field("Errands").placeholder).toBe("New list");
    await user.type(field("Errands"), "  Pharmacy {Enter}");

    await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Pharmacy"));
    expect(shownPanel()).toBe("Errands[Groceries, Pharmacy], Home");
    expect(server.describeLists()).toBe("Errands[Groceries, Pharmacy], Home");
    expect(field("Errands").value).toBe("");
  });

  it("makes nothing from a blank name, and Escape clears what was typed", async () => {
    const a = server.seedList("Groceries");
    server.seedFolder("Errands", [a.id]);
    await open("/all-tasks");

    await user.type(field("Errands"), "   {Enter}");
    await user.type(field("Errands"), "Pharmacy{Escape}");

    expect(field("Errands").value).toBe("");
    expect(server.describeLists()).toBe("Errands[Groceries]");
  });

  it("says so, and adds nothing, when the list could not be made", async () => {
    const a = server.seedList("Groceries");
    server.seedFolder("Errands", [a.id]);
    await open("/all-tasks");
    server.failLists = true;

    await user.type(field("Errands"), "Pharmacy{Enter}");

    expect((await sidebar().findByRole("alert")).textContent).toMatch(/could not be created/);
    expect(shownPanel()).toBe("Errands[Groceries]");
  });

  it("is offered in each open folder only, apart from the one at the top level", async () => {
    const a = server.seedList("Groceries");
    const b = server.seedList("Work");
    server.seedFolder("Errands", [a.id]);
    server.seedFolder("Office", [b.id]);
    await open("/all-tasks");

    await user.click(folderToggle("Office"));

    expect(field("Errands")).toBeTruthy();
    expect(sidebar().queryByRole("textbox", { name: "New list in Office" })).toBeNull();
    // The top-level field still makes lists outside folders.
    await user.type(sidebar().getByRole("textbox", { name: "New list name" }), "Home{Enter}");
    await waitFor(() => expect(server.describeLists()).toBe("Errands[Groceries], Office[Work], Home"));
  });
});

describe("moving a list from its page", () => {
  it("puts it last in the chosen folder, then out of folders, removing the folder left empty", async () => {
    const a = server.seedList("Groceries");
    const b = server.seedList("Work");
    server.seedFolder("Errands", [b.id]);
    server.seedList("Home");
    await open(`/lists/${a.id}`);

    await moveOpenListTo("Errands");

    await waitFor(() => expect(server.describeLists()).toBe("Errands[Work, Groceries], Home"));
    expect(shownPanel()).toBe("Errands[Work, Groceries], Home");

    await goTo(`/lists/${b.id}`);
    await moveOpenListTo("No folder");

    await waitFor(() => expect(server.describeLists()).toBe("Errands[Groceries], Home, Work"));
    expect(shownPanel()).toBe("Errands[Groceries], Home, Work");

    await goTo(`/lists/${a.id}`);
    await moveOpenListTo("No folder");

    await waitFor(() => expect(shownPanel()).toBe("Home, Work, Groceries"));
    expect(server.folders).toEqual([]);
  });

  it("keeps a folder left empty when the user keeps empty folders", async () => {
    server.settings.removeEmptyFolders = false;
    const a = server.seedList("Groceries");
    server.seedFolder("Errands", [a.id]);
    await open(`/lists/${a.id}`);

    await moveOpenListTo("No folder");

    await waitFor(() => expect(server.describeLists()).toBe("Errands[], Groceries"));
    expect(shownPanel()).toBe("Errands[], Groceries");
  });

  it("marks where it is now, and isn't offered when there are no folders", async () => {
    const a = server.seedList("Groceries");
    server.seedFolder("Errands", [a.id]);
    server.seedList("Home");
    await open(`/lists/${a.id}`);

    await user.click(screen.getByRole("button", { name: "List options" }));
    await user.click(screen.getByRole("menuitem", { name: "Move to folder…" }));
    expect(moveChoices().getByRole("button", { name: "Errands" }).getAttribute("aria-pressed")).toBe("true");
    expect(moveChoices().getByRole("button", { name: "No folder" }).getAttribute("aria-pressed")).toBe("false");

    const home = server.lists.find((list) => list.name === "Home")!;
    await goTo(`/lists/${home.id}`);
    server.folders = [];
    cleanup();
    await openPage(`/lists/${home.id}`);
    await screen.findByRole("button", { name: "List options" });
    await user.click(screen.getByRole("button", { name: "List options" }));
    expect(screen.queryByRole("menuitem", { name: "Move to folder…" })).toBeNull();
  });

  it("restores its place when the move fails", async () => {
    const a = server.seedList("Groceries");
    server.seedFolder("Errands", [server.seedList("Work").id]);
    await open(`/lists/${a.id}`);
    server.failLists = true;

    await moveOpenListTo("Errands");

    expect((await screen.findByRole("alert")).textContent).toMatch(/could not be moved/);
    expect(shownPanel()).toBe("Groceries, Errands[Work]");
  });
});

describe("the task panel's list picker", () => {
  it("groups lists by folder, in the panel's order", async () => {
    const a = server.seedList("Groceries");
    const b = server.seedList("Work");
    server.seedList("Home");
    server.seedFolder("Errands", [b.id, a.id]);
    server.seed("Milk");
    await open("/all-tasks");

    await user.click(await screen.findByText("Milk", { selector: "p.card-title" }));
    const picker = await screen.findByRole("combobox", { name: "List" });

    const groups = [...picker.children].map((child) =>
      child.tagName === "OPTGROUP"
        ? `${child.getAttribute("label")}[${[...child.children].map((o) => o.textContent).join(", ")}]`
        : child.textContent
    );
    expect(groups).toEqual(["No list", "Home", "Errands[Work, Groceries]"]);
  });
});

describe("the folder settings", () => {
  it("save, starting with empty folders removed and lists kept when a folder is deleted", async () => {
    await openPage("/settings");
    const removeEmpty = await screen.findByRole<HTMLInputElement>("switch", { name: "Remove empty folders" });
    const deleteLists = screen.getByRole<HTMLInputElement>("switch", { name: "Delete lists with their folder" });

    expect(removeEmpty.checked).toBe(true);
    expect(deleteLists.checked).toBe(false);

    await user.click(removeEmpty);
    await user.click(deleteLists);

    await waitFor(() => expect(server.settings.removeEmptyFolders).toBe(false));
    await waitFor(() => expect(server.settings.deleteListsWithFolder).toBe(true));
    expect(server.settings.keepFinishedTasksInWeek).toBe(true);
  });
});
