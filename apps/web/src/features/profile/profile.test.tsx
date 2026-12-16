import { screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FakeTaskServer, openPage, setUpTaskPages, tearDownTaskPages } from "../tasks/components/testUtils";

// The profile page shows the user's own account: their name, email and when
// they joined. Changing the password is shown, but isn't available yet.

let server: FakeTaskServer;
let user: UserEvent;

/** The account details as shown, term by term. */
async function accountDetails() {
  const account = await screen.findByRole("region", { name: "Account" });
  const terms = within(account).getAllByRole("term").map((t) => t.textContent);
  const values = within(account).getAllByRole("definition").map((d) => d.textContent);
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

  it("offers changing the password, but not yet", async () => {
    await openPage("/profile");

    const password = await screen.findByRole("region", { name: "Password" });
    const button = within(password).getByRole<HTMLButtonElement>("button", { name: "Change password" });
    expect(button.disabled).toBe(true);
    expect(within(password).getByText("Coming soon")).toBeTruthy();
    await user.click(button);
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
