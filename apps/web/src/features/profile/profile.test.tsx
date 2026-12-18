import { screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FakeTaskServer, openPage, setUpTaskPages, tearDownTaskPages } from "../tasks/components/testUtils";

// The profile page shows the user's own account: their name, which they can
// change, their email and when they joined. Changing the password is a page of
// the API, which is where passwords are typed, and the profile leads to it.

let server: FakeTaskServer;
let user: UserEvent;

/** The account details as shown, term by term. */
async function accountDetails() {
  const account = await screen.findByRole("region", { name: "Account" });
  const terms = within(account).getAllByRole("term").map((t) => t.textContent);
  // The value only, leaving out any button beside it.
  const values = within(account).getAllByRole("definition").map((d) => d.querySelector("span")?.textContent);
  return Object.fromEntries(terms.map((term, i) => [term, values[i]]));
}

beforeEach(() => {
  server = new FakeTaskServer();
  user = setUpTaskPages(server, new Date(2026, 11, 16, 10));
});

afterEach(tearDownTaskPages);

describe("the profile page", () => {
  it("shows the user's name, email and when they joined", async () => {
    await openPage("/profile");

    expect(await accountDetails()).toEqual({
      Name: "Ann Example",
      Email: "ann@example.com",
      "Member since": "1 December 2026",
    });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Profile");
  });

  it("says when the account's start wasn't recorded", async () => {
    server.profile = { ...server.profile, createdAtUtc: null };
    await openPage("/profile");

    expect((await accountDetails())["Member since"]).toBe("Not recorded");
  });

  it("says when the account has no name", async () => {
    server.profile = { ...server.profile, displayName: "" };
    await openPage("/profile");

    expect((await accountDetails()).Name).toBe("Not set");
  });

  it("leads to the API's page for changing the password, and says what will happen", async () => {
    await openPage("/profile");

    const password = await screen.findByRole("region", { name: "Password" });
    const link = within(password).getByRole("link", { name: "Change password" });
    // The test environment's API is https://api.test. Not a page of this app, where it would
    // be a route; passwords are only ever typed on the API's own pages.
    expect(link.getAttribute("href")).toBe("https://api.test/change-password");
    expect(link.getAttribute("target")).toBeNull();
    expect(within(password).getByText(/signed out of every\s+device/)).toBeTruthy();
    expect(within(password).queryByText("Coming soon")).toBeNull();
    // The link describes itself by that note.
    expect(document.getElementById(link.getAttribute("aria-describedby")!)?.textContent).toContain(
      "current password"
    );
  });

  it("never has a password field of its own", async () => {
    await openPage("/profile");
    const password = await screen.findByRole("region", { name: "Password" });

    await user.click(within(password).getByRole("link", { name: "Change password" }));

    expect(document.querySelector('input[type="password"]')).toBeNull();
  });

  it("says so when the profile could not be loaded", async () => {
    server.failProfile = true;
    await openPage("/profile");

    // Only once the request has been retried a few times.
    await waitFor(
      () => expect(screen.getByRole("alert").textContent).toMatch(/could not be loaded/),
      { timeout: 12_000 }
    );
    expect(screen.queryByRole("region", { name: "Account" })).toBeNull();
  }, 15_000);

  it("is where the Profile link leads, marked as the current page", async () => {
    await openPage("/all-tasks");

    await user.click(within(screen.getByRole("navigation", { name: "Pages" })).getByRole("link", { name: "Profile" }));

    expect((await accountDetails()).Email).toBe("ann@example.com");
    const link = within(screen.getByRole("navigation", { name: "Pages" })).getByRole("link", { name: "Profile" });
    expect(link.getAttribute("aria-current")).toBe("page");
  });
});

describe("changing the name", () => {
  const nameField = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Display name" });

  async function startEditing() {
    await accountDetails();
    await user.click(screen.getByRole("button", { name: "Edit name" }));
  }

  it("saves a new name with Enter, trimmed, starting from the current one selected", async () => {
    await openPage("/profile");
    await startEditing();

    const field = nameField();
    expect(field.value).toBe("Ann Example");
    expect(field.value.slice(field.selectionStart!, field.selectionEnd!)).toBe("Ann Example");
    await user.keyboard("  Annie  {Enter}");

    expect((await accountDetails()).Name).toBe("Annie");
    await waitFor(() => expect(server.profile.displayName).toBe("Annie"));
    expect(screen.queryByRole("textbox", { name: "Display name" })).toBeNull();
  });

  it("saves with the Save button, and gives a name to an account without one", async () => {
    server.profile = { ...server.profile, displayName: "" };
    await openPage("/profile");
    await startEditing();

    await user.type(nameField(), "Ann");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect((await accountDetails()).Name).toBe("Ann");
    await waitFor(() => expect(server.profile.displayName).toBe("Ann"));
  });

  it("keeps the old name when Escape or Cancel is used", async () => {
    await openPage("/profile");

    await startEditing();
    await user.keyboard("Changed{Escape}");
    expect((await accountDetails()).Name).toBe("Ann Example");

    await startEditing();
    await user.keyboard("Changed");
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect((await accountDetails()).Name).toBe("Ann Example");
    expect(server.profile.displayName).toBe("Ann Example");
  });

  it("can't save a blank name", async () => {
    await openPage("/profile");
    await startEditing();

    await user.clear(nameField());
    await user.type(nameField(), "   {Enter}");

    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Save" }).disabled).toBe(true);
    expect(nameField()).toBeTruthy();
    expect(server.profile.displayName).toBe("Ann Example");
  });

  it("restores the old name and says so when saving fails", async () => {
    await openPage("/profile");
    await startEditing();
    server.failProfile = true;

    await user.keyboard("Annie{Enter}");

    expect((await screen.findByRole("alert")).textContent).toMatch(/could not be saved/);
    expect((await accountDetails()).Name).toBe("Ann Example");
  });
});
