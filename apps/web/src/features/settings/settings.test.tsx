import { cleanup, screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FakeTaskServer,
  goTo,
  openPage,
  setUpTaskPages,
  shownTitles,
  tearDownTaskPages,
} from "../tasks/components/testUtils";

// Wednesday 16 December 2026, in the user's own time zone.
const WEDNESDAY = new Date(2026, 11, 16, 10);
const THIS_WEEK = { plannedWeekStart: "2026-12-14" };
const TUESDAY = { ...THIS_WEEK, plannedDate: "2026-12-15" };
const TODAY = { ...THIS_WEEK, plannedDate: "2026-12-16" };
const finished = (...at: [number, number, number, number, number]) => ({
  completed: true,
  completedAtUtc: new Date(...at).toISOString(),
});

let server: FakeTaskServer;
let user: UserEvent;

const section = (name: string) => screen.getByRole("region", { name });
const findToggle = () =>
  screen.findByRole<HTMLInputElement>("switch", {
    name: "Keep finished tasks in This week",
  });

function passTimeTo(date: Date) {
  vi.setSystemTime(date);
  document.dispatchEvent(new Event("visibilitychange"));
}

beforeEach(() => {
  server = new FakeTaskServer();
  user = setUpTaskPages(server, WEDNESDAY);
});

afterEach(tearDownTaskPages);

describe("the settings page", () => {
  it("is reached from the sidebar and saves the choice", async () => {
    await openPage("/the-week");
    await user.click(await screen.findByRole("link", { name: "Settings" }));
    expect((await findToggle()).checked).toBe(true);

    await user.click(await findToggle());

    await waitFor(() => expect(server.settings.keepFinishedTasksInWeek).toBe(false));
    cleanup();
    await openPage("/settings");
    expect((await findToggle()).checked).toBe(false);

    await user.click(await findToggle());
    await waitFor(() => expect(server.settings.keepFinishedTasksInWeek).toBe(true));
  });

  it("keeps the last choice when toggled quickly", async () => {
    await openPage("/settings");
    const toggle = await findToggle();

    await user.tripleClick(toggle);

    await waitFor(() => expect(server.settings.keepFinishedTasksInWeek).toBe(false));
    expect((await findToggle()).checked).toBe(false);
  });

  it("switches back and explains when saving fails", async () => {
    await openPage("/settings");
    const toggle = await findToggle();
    server.failSettings = true;

    await user.click(toggle);

    expect((await screen.findByRole("alert")).textContent).toContain("could not be saved");
    expect((await findToggle()).checked).toBe(true);
    expect(server.settings.keepFinishedTasksInWeek).toBe(true);
  });
});

describe("finished tasks on The Week", () => {
  it.each([
    { keep: true, expected: ["Done", "Not done"] },
    { keep: false, expected: ["Not done"] },
  ])("after midnight with the setting $keep, This week has $expected", async ({ keep, expected }) => {
    server.settings.keepFinishedTasksInWeek = keep;
    server.seed("Done", { ...TODAY, ...finished(2026, 11, 16, 9, 0) });
    server.seed("Not done", TODAY);
    await openPage("/the-week");
    await waitFor(() => expect(shownTitles(section("Today"))).toEqual(["Done", "Not done"]));

    passTimeTo(new Date(2026, 11, 17, 0, 1));

    await waitFor(() => expect(shownTitles(section("This week"))).toEqual(expected));
    expect(shownTitles(section("Today"))).toEqual([]);
    const doneCount = `${expected.length - 1} of ${expected.length} done`;
    expect(within(section("This week")).getByText(doneCount)).toBeTruthy();

    // All Tasks still has it, in the Completed group below the rest.
    await goTo("/all-tasks");
    await waitFor(() => expect(shownTitles()).toEqual(["Not done"]));
    await user.click(screen.getByRole("button", { name: "Completed (1)" }));
    expect(shownTitles(screen.getByRole("region", { name: "Completed" }))).toEqual(["Done"]);
  });

  it("only hides those planned for an earlier day and finished before today", async () => {
    server.settings.keepFinishedTasksInWeek = false;
    server.seed("Finished Tuesday", { ...TUESDAY, ...finished(2026, 11, 15, 23, 59) });
    server.seed("Finished before times were recorded", { ...TUESDAY, completed: true });
    server.seed("Finished late, today", { ...TUESDAY, ...finished(2026, 11, 16, 0, 0) });
    server.seed("No particular day", { ...THIS_WEEK, ...finished(2026, 11, 14, 9, 0) });
    server.seed("Planned for Friday", {
      ...THIS_WEEK,
      plannedDate: "2026-12-18",
      ...finished(2026, 11, 14, 9, 0),
    });
    server.seed("Not finished", TUESDAY);
    await openPage("/the-week");
    await screen.findByText("Not finished");

    expect(shownTitles(section("This week"))).toEqual([
      "Finished late, today",
      "No particular day",
      "Planned for Friday",
      "Not finished",
    ]);
  });

  it("keeps a leftover task in view when it is ticked, until the day ends", async () => {
    server.settings.keepFinishedTasksInWeek = false;
    const leftover = server.seed("Leftover", TUESDAY);
    await openPage("/the-week");
    await screen.findByText("Leftover");

    await user.click(within(section("This week")).getByRole("checkbox"));

    await waitFor(() => expect(leftover.completed).toBe(true));
    expect(await within(section("This week")).findByText("All done")).toBeTruthy();
    expect(shownTitles(section("This week"))).toEqual(["Leftover"]);

    passTimeTo(new Date(2026, 11, 17, 0, 1));
    await waitFor(() => expect(shownTitles(section("This week"))).toEqual([]));
  });

  it("brings hidden tasks back when the setting is turned on again", async () => {
    server.settings.keepFinishedTasksInWeek = false;
    server.seed("Done", { ...TUESDAY, ...finished(2026, 11, 15, 9, 0) });
    await openPage("/the-week");
    await screen.findByText("Nothing else planned for this week.");

    await goTo("/settings");
    await user.click(await findToggle());
    await goTo("/the-week");

    expect(await screen.findByText("Done")).toBeTruthy();
  });

  it("still shows the tasks when the settings can't be loaded", async () => {
    server.failSettings = true;
    server.seed("Done", { ...TUESDAY, ...finished(2026, 11, 15, 9, 0) });

    await openPage("/the-week");

    expect(await screen.findByText("Done")).toBeTruthy();
  });
});
