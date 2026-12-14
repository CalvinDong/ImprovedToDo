import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeTaskServer, openPage, setUpTaskPages, tearDownTaskPages } from "./testUtils";

// While the tasks load, each page shows its title and placeholder cards, then
// the tasks in their place. A failed load says so instead.

let server: FakeTaskServer;
let releaseTasks: () => void;

const PAGES = [
  { path: "/all-tasks", title: "All Tasks" },
  { path: "/the-week", title: "The Week" },
];

beforeEach(() => {
  server = new FakeTaskServer();
  setUpTaskPages(server, new Date(2026, 11, 16, 10));
  // Holds back the list of tasks until the test lets it through.
  const tasksLoaded = new Promise<void>((resolve) => (releaseTasks = resolve));
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).endsWith("/tasks") && (init?.method ?? "GET") === "GET") await tasksLoaded;
    return server.handle(input, init);
  });
});

afterEach(tearDownTaskPages);

describe.each(PAGES)("loading $title", ({ path, title }) => {
  it("shows the title and placeholders until the tasks arrive", async () => {
    server.seed("Pay rent", { plannedWeekStart: "2026-12-14", plannedDate: "2026-12-16" });
    await openPage(path);

    expect(await screen.findByRole("status", { name: "Loading tasks" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: title, level: 1 })).toBeTruthy();
    expect(screen.queryByText("Pay rent")).toBeNull();

    releaseTasks();

    expect(await screen.findByText("Pay rent")).toBeTruthy();
    expect(screen.queryByRole("status", { name: "Loading tasks" })).toBeNull();
    expect(screen.getAllByRole("heading", { name: title, level: 1 })).toHaveLength(1);
  });

  // The app retries a failed load three times, a few seconds apart, first.
  it("replaces the placeholders with an error when the tasks can't be loaded", { timeout: 15_000 }, async () => {
    server.seed("Pay rent");
    server.failLoads = true;
    releaseTasks();
    await openPage(path);
    expect(await screen.findByRole("status", { name: "Loading tasks" })).toBeTruthy();

    await waitFor(
      () => expect(screen.queryByRole("status", { name: "Loading tasks" })).toBeNull(),
      { timeout: 12_000 }
    );
    expect(screen.queryByText("Pay rent")).toBeNull();
    expect(screen.getByText("Request failed: 500")).toBeTruthy();
  });
});
