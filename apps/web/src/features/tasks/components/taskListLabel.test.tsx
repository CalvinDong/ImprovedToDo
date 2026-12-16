import { screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FakeTaskServer, goTo, openPage, setUpTaskPages, tearDownTaskPages } from "./testUtils";

// On pages showing tasks from more than one list, each task in a list shows
// where it lives, last on the line under its title: "Folder / List", or just
// the list. A list's own page doesn't, as all its tasks are in it.

const THIS_WEEK = { plannedWeekStart: "2026-12-14" };

let server: FakeTaskServer;
let user: UserEvent;

/** The list shown on a task's card, as a screen reader hears it; null when none. */
function listOf(title: string) {
  const card = screen.getByText(title, { selector: "p.card-title" }).closest(".card")!;
  const label = [...card.querySelectorAll("span")].find((span) => span.textContent?.startsWith("List: "));
  return label?.textContent?.slice("List: ".length) ?? null;
}

async function waitForTask(title: string) {
  await screen.findByText(title, { selector: "p.card-title" });
}

beforeEach(() => {
  server = new FakeTaskServer();
  user = setUpTaskPages(server, new Date(2026, 11, 16, 10));
});

afterEach(tearDownTaskPages);

describe("the list on a task's card", () => {
  it("shows on All Tasks with its folder, and not for a task in no list", async () => {
    const groceries = server.seedList("Groceries");
    const work = server.seedList("Work");
    server.seedFolder("Errands", [groceries.id]);
    server.seed("Buy milk", { todoListId: groceries.id });
    server.seed("Write report", { todoListId: work.id });
    server.seed("Loose task");
    await openPage("/all-tasks");
    await waitForTask("Buy milk");

    await waitFor(() => expect(listOf("Buy milk")).toBe("Errands / Groceries"));
    expect(listOf("Write report")).toBe("Work");
    expect(listOf("Loose task")).toBeNull();
  });

  it("shows on The Week", async () => {
    const groceries = server.seedList("Groceries");
    server.seedFolder("Errands", [groceries.id]);
    server.seed("Buy milk", { todoListId: groceries.id, ...THIS_WEEK });
    server.seed("Loose task", THIS_WEEK);
    await openPage("/the-week");
    await waitForTask("Buy milk");

    await waitFor(() => expect(listOf("Buy milk")).toBe("Errands / Groceries"));
    expect(listOf("Loose task")).toBeNull();
  });

  it("doesn't show on a list's own page", async () => {
    const groceries = server.seedList("Groceries");
    server.seedFolder("Errands", [groceries.id]);
    server.seed("Buy milk", { todoListId: groceries.id });
    await openPage(`/lists/${groceries.id}`);
    await waitForTask("Buy milk");
    await screen.findByRole("link", { name: "Groceries" });

    expect(listOf("Buy milk")).toBeNull();
  });

  it("follows the list being renamed and moved into a folder", async () => {
    const groceries = server.seedList("Groceries");
    server.seedFolder("Errands", [server.seedList("Pharmacy").id]);
    server.seed("Buy milk", { todoListId: groceries.id });
    await openPage(`/lists/${groceries.id}`);
    await waitForTask("Buy milk");

    await user.click(screen.getByRole("button", { name: "List options" }));
    await user.click(screen.getByRole("menuitem", { name: "Rename list" }));
    const name = screen.getByRole("textbox", { name: "List name" });
    await user.clear(name);
    await user.type(name, "Shopping{Enter}");
    await user.click(screen.getByRole("button", { name: "List options" }));
    await user.click(screen.getByRole("menuitem", { name: "Move to folder…" }));
    await user.click(
      within(screen.getByRole("group", { name: /^Move .* to$/ })).getByRole("button", { name: "Errands" })
    );
    await waitFor(() => expect(server.describeLists()).toBe("Errands[Pharmacy, Shopping]"));

    await goTo("/all-tasks");
    await waitForTask("Buy milk");
    expect(listOf("Buy milk")).toBe("Errands / Shopping");
  });
});
