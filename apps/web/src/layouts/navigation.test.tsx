import { screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  FakeTaskServer,
  goTo,
  openPage,
  setUpTaskPages,
  tearDownTaskPages,
} from "../features/tasks/components/testUtils";

// The navigation panel: the profile then the main pages at the top, the user's
// own lists in the middle, and settings and logging out at the bottom. The page
// that is open is marked as the current one, and only that one.

let server: FakeTaskServer;
let user: UserEvent;

const nav = (name: string) => within(screen.getByRole("navigation", { name }));
const currentLinks = () =>
  [...document.querySelectorAll('aside a[aria-current="page"]')].map((link) => link.textContent);

async function open(path: string) {
  await openPage(path);
  await screen.findByRole("navigation", { name: "Pages" });
}

beforeEach(() => {
  server = new FakeTaskServer();
  user = setUpTaskPages(server, new Date(2026, 11, 16, 10));
});

afterEach(tearDownTaskPages);

describe("the navigation panel", () => {
  it("has the main pages, the user's lists and their account, each leading to its page", async () => {
    const groceries = server.seedList("Groceries");
    await open("/the-week");

    expect(nav("Pages").getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "/profile",
      "/the-week",
      "/all-tasks",
    ]);
    expect(nav("Pages").getAllByRole("link").map((link) => link.textContent)).toEqual([
      "Profile",
      "The Week",
      "All Tasks",
    ]);
    expect((await nav("Lists").findByRole("link", { name: "Groceries" })).getAttribute("href")).toBe(
      `/lists/${groceries.id}`
    );
    expect(nav("Account").getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "/settings",
    ]);
    expect(nav("Account").getByRole("button", { name: "Log out" })).toBeTruthy();
  });

  it("marks only the open page as the current one, as the user moves between pages", async () => {
    const groceries = server.seedList("Groceries");
    server.seedList("Work");
    await open("/the-week");
    await nav("Lists").findByRole("link", { name: "Groceries" });

    expect(currentLinks()).toEqual(["The Week"]);

    await user.click(nav("Pages").getByRole("link", { name: "All Tasks" }));
    await waitFor(() => expect(currentLinks()).toEqual(["All Tasks"]));

    await goTo(`/lists/${groceries.id}`);
    expect(currentLinks()).toEqual(["Groceries"]);

    await user.click(nav("Account").getByRole("link", { name: "Settings" }));
    await waitFor(() => expect(currentLinks()).toEqual(["Settings"]));
  });

  it("signs the user out from Log out", async () => {
    await open("/the-week");
    expect(localStorage.getItem("access_token")).toBe("test-token");

    await user.click(nav("Account").getByRole("button", { name: "Log out" }));

    expect(localStorage.getItem("access_token")).toBeNull();
  });
});
