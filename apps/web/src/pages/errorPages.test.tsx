import { render, screen, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FakeTaskServer,
  goTo,
  openPage,
  setUpTaskPages,
  tearDownTaskPages,
} from "../features/tasks/components/testUtils";
import RouteErrorPage from "./routeErrorPage";

// An address that matches no page shows "Page not found" beside the navigation
// panel. A page that fails while showing gives "Something went wrong" on its
// own, with technical details only in development. A list that doesn't exist
// gets the same look.

let server: FakeTaskServer;
let user: UserEvent;

const heading = () => screen.getByRole("heading", { level: 1 });

beforeEach(() => {
  server = new FakeTaskServer();
  user = setUpTaskPages(server, new Date(2026, 11, 16, 10));
});

afterEach(() => {
  vi.unstubAllEnvs();
  tearDownTaskPages();
});

describe("an address that matches no page", () => {
  it("says the page wasn't found, beside the navigation panel", async () => {
    await openPage("/no-such-page");

    expect((await screen.findByRole("heading", { level: 1 })).textContent).toBe("Page not found");
    expect(screen.getByText("404")).toBeTruthy();
    expect(screen.getByRole("navigation", { name: "Pages" })).toBeTruthy();
  });

  it("leads to The Week", async () => {
    server.seed("Plan the party", { plannedWeekStart: "2026-12-14" });
    await openPage("/no-such-page");

    await user.click(await screen.findByRole("link", { name: "Go to The Week" }));

    expect(await screen.findByText("Plan the party", { selector: "p.card-title" })).toBeTruthy();
  });

  it("goes back to the page before", async () => {
    server.seed("Pay rent");
    await openPage("/all-tasks");
    await screen.findByText("Pay rent", { selector: "p.card-title" });
    await goTo("/all-taks");
    expect(heading().textContent).toBe("Page not found");

    await user.click(screen.getByRole("button", { name: "Go back" }));

    expect(await screen.findByText("Pay rent", { selector: "p.card-title" })).toBeTruthy();
    expect(heading().textContent).toBe("All Tasks");
  });
});

describe("a list that doesn't exist", () => {
  it("says so, and leads to The Week, like the other error pages", async () => {
    server.seed("Plan the party", { plannedWeekStart: "2026-12-14" });
    await openPage("/lists/missing");

    expect(await screen.findByRole("heading", { level: 1, name: "List not found" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Go to All Tasks" })).toBeNull();
    await user.click(screen.getByRole("link", { name: "Go to The Week" }));

    expect(await screen.findByText("Plan the party", { selector: "p.card-title" })).toBeTruthy();
  });

  it("goes back to the page before, like Page not found", async () => {
    server.seed("Pay rent");
    await openPage("/all-tasks");
    await screen.findByText("Pay rent", { selector: "p.card-title" });
    await goTo("/lists/missing");
    expect(await screen.findByRole("heading", { level: 1, name: "List not found" })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Go back" }));

    expect(await screen.findByRole("heading", { level: 1, name: "All Tasks" })).toBeTruthy();
  });
});

describe("a page that fails while showing", () => {
  function Broken(): never {
    throw new Error("The page broke");
  }

  /** A page that fails, under the error page the app uses. */
  function openBrokenPage() {
    // React reports the error it caught; that is expected here.
    vi.spyOn(console, "error").mockImplementation(() => {});
    const router = createMemoryRouter([
      { path: "/", element: <Broken />, errorElement: <RouteErrorPage /> },
    ]);
    render(<RouterProvider router={router} />);
  }

  it("says something went wrong, and offers to try again or go to The Week", () => {
    openBrokenPage();

    expect(heading().textContent).toBe("Something went wrong");
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Go to The Week" }).getAttribute("href")).toBe("/the-week");
    // On its own, as the panel may be what failed.
    expect(screen.queryByRole("navigation", { name: "Pages" })).toBeNull();
  });

  it("shows what went wrong in development, folded away", () => {
    openBrokenPage();

    const details = screen.getByText("Details").closest("details")!;
    expect(details.open).toBe(false);
    expect(within(details).getByText(/The page broke/)).toBeTruthy();
  });

  it("keeps what went wrong to itself in a production build", () => {
    vi.stubEnv("DEV", false);
    openBrokenPage();

    expect(heading().textContent).toBe("Something went wrong");
    expect(screen.queryByText("Details")).toBeNull();
    expect(screen.queryByText(/The page broke/)).toBeNull();
  });
});
