import { act, cleanup, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FakeTaskServer,
  openPage,
  setUpTaskPages,
  tearDownTaskPages,
} from "../features/tasks/components/testUtils";

// Today's weekday and date, at the top of the navigation panel on every
// signed-in page.

const WEDNESDAY = new Date(2026, 11, 16, 10);
// 13:30 UTC on Wed 16 Dec: 00:30 Thu 17 in Sydney (UTC+11), 05:30 Wed 16 in Los Angeles (UTC-8).
const MIDWEEK_UTC = new Date("2026-12-16T13:30:00Z");

let server: FakeTaskServer;

/** The date block, found by where it is: in the navigation panel. */
const dateBlock = () => document.querySelector<HTMLElement>("aside time")!;
const shown = () => [...dateBlock().querySelectorAll("span")].map((span) => span.textContent);

/** Like a device whose time zone changes while the app stays open. */
function moveTo(timeZone: string) {
  vi.stubEnv("TZ", timeZone);
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

beforeEach(() => {
  server = new FakeTaskServer();
});

afterEach(() => {
  tearDownTaskPages();
  vi.unstubAllEnvs();
});

describe("today's date in the navigation panel", () => {
  it.each([
    ["The Week", () => "/the-week"],
    ["All Tasks", () => "/all-tasks"],
    ["Profile", () => "/profile"],
    ["Settings", () => "/settings"],
    ["a list", () => `/lists/${server.seedList("Groceries").id}`],
  ])("shows the weekday and the date on %s", async (_name, path) => {
    setUpTaskPages(server, WEDNESDAY);

    await openPage(path());
    await screen.findByRole("navigation", { name: "Pages" });

    expect(shown()).toEqual(["Wednesday", "16 December 2026"]);
    expect(dateBlock().getAttribute("datetime")).toBe("2026-12-16");
  });

  it("is at the top of the panel, above the navigation", async () => {
    setUpTaskPages(server, WEDNESDAY);
    await openPage("/the-week");
    const pages = await screen.findByRole("navigation", { name: "Pages" });

    const panel = dateBlock().closest("aside")!;
    expect(panel.contains(pages)).toBe(true);
    // Before the navigation in the document, and not inside it.
    expect(dateBlock().compareDocumentPosition(pages) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(pages.contains(dateBlock())).toBe(false);
    expect(within(pages).queryByText("Wednesday")).toBeNull();
  });

  it("is the user's own date, whatever it is in another part of the world", async () => {
    vi.stubEnv("TZ", "Australia/Sydney");
    setUpTaskPages(server, MIDWEEK_UTC);
    await openPage("/the-week");
    await screen.findByRole("navigation", { name: "Pages" });

    // Already Thursday in Sydney, though it is still Wednesday in UTC.
    expect(shown()).toEqual(["Thursday", "17 December 2026"]);
    expect(dateBlock().getAttribute("datetime")).toBe("2026-12-17");

    moveTo("America/Los_Angeles");

    expect(shown()).toEqual(["Wednesday", "16 December 2026"]);
    expect(dateBlock().getAttribute("datetime")).toBe("2026-12-16");
  });

  it("changes at midnight when the app is left open", async () => {
    setUpTaskPages(server, new Date(2026, 11, 16, 23, 50));
    await openPage("/the-week");
    await screen.findByRole("navigation", { name: "Pages" });
    expect(shown()).toEqual(["Wednesday", "16 December 2026"]);

    act(() => {
      vi.setSystemTime(new Date(2026, 11, 17, 0, 10));
      document.dispatchEvent(new Event("visibilitychange"));
    });

    expect(shown()).toEqual(["Thursday", "17 December 2026"]);
  });

  it("shows the year, and the new one from the first midnight of it", async () => {
    setUpTaskPages(server, new Date(2026, 11, 31, 23, 50));
    await openPage("/the-week");
    await screen.findByRole("navigation", { name: "Pages" });
    expect(shown()).toEqual(["Thursday", "31 December 2026"]);

    act(() => {
      vi.setSystemTime(new Date(2027, 0, 1, 0, 10));
      document.dispatchEvent(new Event("visibilitychange"));
    });

    expect(shown()).toEqual(["Friday", "1 January 2027"]);
    expect(dateBlock().getAttribute("datetime")).toBe("2027-01-01");
  });

  it("agrees with the due dates on the page", async () => {
    server.seed("Pay rent", { plannedWeekStart: "2026-12-14", dueDate: "2026-12-16" });
    setUpTaskPages(server, WEDNESDAY);
    await openPage("/the-week");

    // The task due on the date shown is the one the page calls due today.
    expect(await screen.findByText("Due today")).toBeTruthy();
    expect(dateBlock().getAttribute("datetime")).toBe("2026-12-16");
  });

  it("is not shown on the front page, where no one is signed in", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new Error("The front page shouldn't call the API.")));
    await openPage("/");

    expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
    expect(document.querySelector("time")).toBeNull();
    cleanup();
  });
});
