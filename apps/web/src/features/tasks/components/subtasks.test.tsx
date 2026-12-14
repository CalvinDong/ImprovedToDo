import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { TaskDto } from "@todo/contracts";
import {
  FakeTaskServer,
  openPage,
  setUpTaskPages,
  stubDragAndDropLayout,
  tearDownTaskPages,
} from "./testUtils";

// These tests render the real pages, layout and side panel. Only the server is fake.

let server: FakeTaskServer;
let user: UserEvent;

/** The card a task is shown on in the list. */
const card = (title: string) =>
  within(
    screen.getByText(title, { selector: "p.card-title" }).closest<HTMLElement>(".card")!
  );
const cardProgress = (title: string) => card(title).queryByRole("progressbar");
const subtaskSection = () => within(screen.getByRole("region", { name: "Subtasks" }));
/** The row of the subtask with this title, in the side panel. */
const subtaskRow = (title: string) =>
  within(
    subtaskSection()
      .getByRole("textbox", { name: `Title of subtask "${title}"` })
      .closest<HTMLElement>("li")!
  );
const isRed = (element: HTMLElement) => element.classList.contains("text-error");
const subtaskCheckbox = (title: string) =>
  subtaskSection().getByRole<HTMLInputElement>("checkbox", {
    name: `Complete subtask "${title}"`,
  });
// Read from the page rather than by role: while a subtask is dragged, it is
// hidden from assistive technology.
const shownSubtasks = () =>
  [
    ...screen
      .getByRole("region", { name: "Subtasks" })
      .querySelectorAll<HTMLTextAreaElement>('textarea[aria-label^="Title of subtask"]'),
  ].map((input) => input.value);

/** Adds a task with these subtasks, the ones given as true already done. */
function seedTask(title: string, subtasks: Record<string, boolean> = {}, fields: Partial<TaskDto> = {}) {
  return server.seed(title, {
    ...fields,
    subtasks: Object.entries(subtasks).map(([name, completed]) =>
      server.subtask(name, { completed })
    ),
  });
}

async function openTask(title: string) {
  await user.click(await screen.findByText(title, { selector: "p.card-title" }));
  await screen.findByRole("region", { name: "Subtasks" });
}

beforeEach(() => {
  server = new FakeTaskServer();
  user = setUpTaskPages(server, new Date(2026, 11, 16, 10));
});

afterEach(tearDownTaskPages);

describe("progress on task cards", () => {
  it("shows how many subtasks are done", async () => {
    seedTask("Plan trip", { "Book flights": true, "Book hotel": false, Pack: false });
    await openPage("/all-tasks");
    await screen.findByText("Plan trip");

    const progress = cardProgress("Plan trip")!;
    expect(progress.getAttribute("aria-label")).toBe("1 of 3 subtasks done");
    expect(progress.getAttribute("value")).toBe("1");
    expect(progress.getAttribute("max")).toBe("3");
    expect(card("Plan trip").getByText("1/3")).toBeTruthy();
  });

  it("shows nothing for a task without subtasks", async () => {
    seedTask("Water plants");
    await openPage("/all-tasks");
    await screen.findByText("Water plants");

    expect(cardProgress("Water plants")).toBeNull();
  });

  it("is shown on The Week too", async () => {
    seedTask("Plan trip", { "Book flights": true, Pack: true }, { plannedWeekStart: "2026-12-14" });
    await openPage("/the-week");
    await screen.findByText("Plan trip");

    expect(cardProgress("Plan trip")!.getAttribute("aria-label")).toBe("2 of 2 subtasks done");
  });
});

describe("finishing every subtask", () => {
  /** Whether this progress bar shows everything as done: green, with a tick. */
  function looksAllDone(progress: HTMLElement) {
    const isGreen = progress.classList.contains("progress-success");
    const hasTick = progress.parentElement!.querySelector("[data-all-done-tick]") !== null;
    expect(isGreen).toBe(hasTick);
    return isGreen && hasTick;
  }
  const panelProgress = () => subtaskSection().getByRole("progressbar");

  it("turns the card's bar green with a tick", async () => {
    seedTask("Plan trip", { "Book flights": true, Pack: true });
    await openPage("/all-tasks");
    await screen.findByText("Plan trip");

    expect(looksAllDone(cardProgress("Plan trip")!)).toBe(true);
    expect(cardProgress("Plan trip")!.classList.contains("progress-primary")).toBe(false);
  });

  it("keeps the usual bar, without a tick, while any subtask is open", async () => {
    seedTask("Plan trip", { "Book flights": true, Pack: false });
    seedTask("Water plants", { Fetch: false });
    await openPage("/all-tasks");
    await screen.findByText("Plan trip");

    for (const title of ["Plan trip", "Water plants"]) {
      expect(looksAllDone(cardProgress(title)!)).toBe(false);
      expect(cardProgress(title)!.classList.contains("progress-primary")).toBe(true);
    }
  });

  it("switches on the card and in the panel as the last subtask is ticked and unticked", async () => {
    seedTask("Plan trip", { "Book flights": true, Pack: false });
    await openPage("/all-tasks");
    await openTask("Plan trip");
    expect(looksAllDone(panelProgress())).toBe(false);

    await user.click(subtaskCheckbox("Pack"));
    await waitFor(() => expect(looksAllDone(cardProgress("Plan trip")!)).toBe(true));
    expect(looksAllDone(panelProgress())).toBe(true);

    await user.click(subtaskCheckbox("Book flights"));
    await waitFor(() => expect(looksAllDone(cardProgress("Plan trip")!)).toBe(false));
    expect(looksAllDone(panelProgress())).toBe(false);
  });
});

describe("subtasks in the side panel", () => {
  it("lists a task's subtasks in order", async () => {
    const task = seedTask("Plan trip");
    task.subtasks = [
      server.subtask("Third", { lexoRank: "x" }),
      server.subtask("First", { lexoRank: "B" }),
      server.subtask("Second", { lexoRank: "a" }),
    ];
    await openPage("/all-tasks");
    await openTask("Plan trip");

    expect(shownSubtasks()).toEqual(["First", "Second", "Third"]);
  });

  it("adds a subtask at the end and counts it on the card", async () => {
    const task = seedTask("Plan trip", { "Book flights": true });
    await openPage("/all-tasks");
    await openTask("Plan trip");

    const input = subtaskSection().getByRole("textbox", { name: "Add a subtask" });
    await user.type(input, "  Pack  {Enter}");

    expect(shownSubtasks()).toEqual(["Book flights", "Pack"]);
    expect((input as HTMLInputElement).value).toBe("");
    await waitFor(() => expect(server.subtaskTitles(task)).toEqual(["Book flights", "Pack"]));
    await waitFor(() =>
      expect(cardProgress("Plan trip")!.getAttribute("aria-label")).toBe("1 of 2 subtasks done")
    );
    expect(subtaskCheckbox("Pack").disabled).toBe(false);
  });

  it("does not add a blank subtask", async () => {
    const task = seedTask("Plan trip");
    await openPage("/all-tasks");
    await openTask("Plan trip");

    await user.type(subtaskSection().getByRole("textbox", { name: "Add a subtask" }), "   {Enter}");

    expect(shownSubtasks()).toEqual([]);
    expect(task.subtasks).toEqual([]);
  });

  it("ticks off a subtask and updates the card, without completing the task", async () => {
    const task = seedTask("Plan trip", { "Book flights": true, Pack: false });
    await openPage("/all-tasks");
    await openTask("Plan trip");

    await user.click(subtaskCheckbox("Pack"));

    expect(cardProgress("Plan trip")!.getAttribute("aria-label")).toBe("2 of 2 subtasks done");
    await waitFor(() => expect(task.subtasks.every((s) => s.completed)).toBe(true));
    expect(task.completed).toBe(false);
    expect(card("Plan trip").getAllByRole<HTMLInputElement>("checkbox")[0].checked).toBe(false);
  });

  it("can untick a subtask", async () => {
    const task = seedTask("Plan trip", { "Book flights": true });
    await openPage("/all-tasks");
    await openTask("Plan trip");

    await user.click(subtaskCheckbox("Book flights"));

    await waitFor(() => expect(task.subtasks[0].completed).toBe(false));
    expect(cardProgress("Plan trip")!.getAttribute("aria-label")).toBe("0 of 1 subtasks done");
  });

  it("puts the subtask back and explains when saving fails", async () => {
    const task = seedTask("Plan trip", { Pack: false });
    await openPage("/all-tasks");
    await openTask("Plan trip");
    // Reloading fails too, so only undoing the change can put it right.
    server.failSubtasks = true;
    server.failLoads = true;

    await user.click(subtaskCheckbox("Pack"));

    expect((await screen.findByRole("alert")).textContent).toContain("could not be saved");
    expect(subtaskCheckbox("Pack").checked).toBe(false);
    expect(cardProgress("Plan trip")!.getAttribute("aria-label")).toBe("0 of 1 subtasks done");
    expect(task.subtasks[0].completed).toBe(false);
  });

  it("removes a subtask that could not be added", async () => {
    seedTask("Plan trip", { "Book flights": false });
    server.failSubtasks = true;
    await openPage("/all-tasks");
    await openTask("Plan trip");

    await user.type(subtaskSection().getByRole("textbox", { name: "Add a subtask" }), "Pack{Enter}");

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(shownSubtasks()).toEqual(["Book flights"]);
  });

  it("renames a subtask", async () => {
    const task = seedTask("Plan trip", { Pack: false });
    await openPage("/all-tasks");
    await openTask("Plan trip");

    const title = subtaskSection().getByRole("textbox", { name: 'Title of subtask "Pack"' });
    await user.clear(title);
    await user.type(title, "Pack bags{Enter}");

    await waitFor(() => expect(server.subtaskTitles(task)).toEqual(["Pack bags"]));
    expect(shownSubtasks()).toEqual(["Pack bags"]);
  });

  it("saves on Enter without adding a line break", async () => {
    const task = seedTask("Plan trip", { Pack: false });
    await openPage("/all-tasks");
    await openTask("Plan trip");

    const title = subtaskSection().getByRole<HTMLTextAreaElement>("textbox", {
      name: 'Title of subtask "Pack"',
    });
    await user.click(title);
    await user.type(title, " bags{Enter}");

    await waitFor(() => expect(server.subtaskTitles(task)).toEqual(["Pack bags"]));
    expect(document.activeElement).not.toBe(title);
    expect(shownSubtasks()).toEqual(["Pack bags"]);
  });

  it("saves pasted line breaks as spaces", async () => {
    const task = seedTask("Plan trip", { Pack: false });
    await openPage("/all-tasks");
    await openTask("Plan trip");

    const title = subtaskSection().getByRole("textbox", { name: 'Title of subtask "Pack"' });
    await user.clear(title);
    await user.paste("Pack bags\nand\r\nshoes");
    await user.tab();

    await waitFor(() => expect(server.subtaskTitles(task)).toEqual(["Pack bags and shoes"]));
  });

  it("keeps the old title when the new one is blank, or the edit is cancelled", async () => {
    const task = seedTask("Plan trip", { Pack: false });
    await openPage("/all-tasks");
    await openTask("Plan trip");

    const title = () =>
      subtaskSection().getByRole("textbox", { name: 'Title of subtask "Pack"' });
    await user.clear(title());
    await user.type(title(), "   {Enter}");
    expect(shownSubtasks()).toEqual(["Pack"]);

    await user.clear(title());
    await user.type(title(), "Something else{Escape}");
    expect(shownSubtasks()).toEqual(["Pack"]);

    expect(server.subtaskTitles(task)).toEqual(["Pack"]);
  });

  it("sets a due date from the calendar icon, shows it in the row, and clears it", async () => {
    const task = seedTask("Plan trip", { Pack: false });
    await openPage("/all-tasks");
    await openTask("Plan trip");
    expect(subtaskRow("Pack").queryByText(/^Due/)).toBeNull();

    // jsdom can't open a date picker, so this falls back to focusing the field.
    await user.click(subtaskRow("Pack").getByRole("button", { name: 'Set due date of subtask "Pack"' }));
    expect(document.activeElement).toBe(subtaskRow("Pack").getByLabelText('Due date of subtask "Pack"'));
    await user.paste("2026-12-20");

    await waitFor(() => expect(task.subtasks[0].dueDate).toBe("2026-12-20"));
    expect(subtaskRow("Pack").getByText("Due in 4 days").title).toBe("Sun 20 Dec");
    expect(subtaskRow("Pack").queryByRole("button", { name: /^Set due date/ })).toBeNull();

    await user.click(
      subtaskRow("Pack").getByRole("button", { name: 'Clear due date of subtask "Pack"' })
    );
    await waitFor(() => expect(task.subtasks[0].dueDate).toBeNull());
    expect(subtaskRow("Pack").queryByText(/^Due/)).toBeNull();
    // The task's own due date is untouched.
    expect(task.dueDate).toBeUndefined();
  });

  it("changes a due date that is already set", async () => {
    const task = seedTask("Plan trip");
    task.subtasks = [server.subtask("Pack", { dueDate: "2026-12-20" })];
    await openPage("/all-tasks");
    await openTask("Plan trip");

    await user.click(
      subtaskRow("Pack").getByRole("button", { name: /^Change due date of subtask "Pack"/ })
    );
    // A pick from the calendar changes the whole date at once.
    fireEvent.change(subtaskRow("Pack").getByLabelText('Due date of subtask "Pack"'), {
      target: { value: "2026-12-22" },
    });

    await waitFor(() => expect(task.subtasks[0].dueDate).toBe("2026-12-22"));
    expect(subtaskRow("Pack").getByText("Due in 6 days").title).toBe("Tue 22 Dec");
  });

  it("words and colours a due date the way a task's is", async () => {
    const task = seedTask("Plan trip");
    task.subtasks = [
      server.subtask("Later", { dueDate: "2027-01-04" }),
      server.subtask("Today", { dueDate: "2026-12-16" }),
      server.subtask("Late", { dueDate: "2026-12-15" }),
      server.subtask("Late but done", { dueDate: "2026-12-15", completed: true }),
    ];
    await openPage("/all-tasks");
    await openTask("Plan trip");

    const label = (title: string, text: string | RegExp) => subtaskRow(title).getByText(text);
    expect(isRed(label("Later", "Due Mon 4 Jan 2027"))).toBe(false);
    expect(isRed(label("Today", "Due today"))).toBe(true);
    expect(isRed(label("Late", "Overdue · yesterday"))).toBe(true);
    expect(label("Late", "Overdue · yesterday").title).toBe("Tue 15 Dec");
    expect(isRed(label("Late but done", "Due yesterday"))).toBe(false);
  });

  it("deletes only the chosen subtask", async () => {
    const task = seedTask("Plan trip", { "Book flights": true, Pack: false });
    await openPage("/all-tasks");
    await openTask("Plan trip");

    await user.click(
      subtaskSection().getByRole("button", { name: 'Delete subtask "Book flights"' })
    );

    expect(shownSubtasks()).toEqual(["Pack"]);
    await waitFor(() => expect(server.subtaskTitles(task)).toEqual(["Pack"]));
    expect(cardProgress("Plan trip")!.getAttribute("aria-label")).toBe("0 of 1 subtasks done");
  });

  it("removes the progress from the card once the last subtask is deleted", async () => {
    seedTask("Plan trip", { Pack: false });
    await openPage("/all-tasks");
    await openTask("Plan trip");

    await user.click(subtaskSection().getByRole("button", { name: 'Delete subtask "Pack"' }));

    await waitFor(() => expect(cardProgress("Plan trip")).toBeNull());
  });
});

describe("reordering subtasks", () => {
  /** Drags a subtask with the keyboard. Negative steps move it up. */
  async function dragSubtask(title: string, steps: number) {
    const isDragging = () => document.querySelector("[data-dnd-dragging]") !== null;
    const handle = subtaskSection().getByRole("button", { name: `Drag subtask "${title}"` });
    act(() => handle.focus());

    await user.keyboard(" ");
    await waitFor(() => expect(isDragging()).toBe(true));
    for (let i = 0; i < Math.abs(steps); i++) {
      const before = shownSubtasks().join();
      await user.keyboard(steps > 0 ? "{ArrowDown}" : "{ArrowUp}");
      await waitFor(() => expect(shownSubtasks().join()).not.toBe(before));
    }
    await user.keyboard(" ");
    await waitFor(() => expect(isDragging()).toBe(false));
  }

  beforeEach(stubDragAndDropLayout);

  it("saves the new order", async () => {
    const task = seedTask("Plan trip", { First: false, Second: false, Third: false });
    await openPage("/all-tasks");
    await openTask("Plan trip");

    await dragSubtask("Third", -2);

    await waitFor(() => expect(server.subtaskTitles(task)).toEqual(["Third", "First", "Second"]));
    expect(shownSubtasks()).toEqual(["Third", "First", "Second"]);
  });

  it("puts the subtask back when the move fails", async () => {
    const task = seedTask("Plan trip", { First: false, Second: false });
    await openPage("/all-tasks");
    await openTask("Plan trip");
    server.failSubtasks = true;

    await dragSubtask("First", 1);

    expect(await screen.findByRole("alert")).toBeTruthy();
    await waitFor(() => expect(shownSubtasks()).toEqual(["First", "Second"]));
    expect(server.subtaskTitles(task)).toEqual(["First", "Second"]);
  });
});

describe("subtasks due after their task", () => {
  /** A task due on the given day, with subtasks due on these days. */
  function seedWithDates(
    taskFields: Partial<TaskDto>,
    subtasks: Record<string, { dueDate: string | null; completed?: boolean }>
  ) {
    const task = seedTask("Plan trip", {}, taskFields);
    task.subtasks = Object.entries(subtasks).map(([title, fields]) =>
      server.subtask(title, fields)
    );
    return task;
  }
  const rowWarning = (title: string) =>
    subtaskRow(title).queryByRole("img", { name: /^Due after the task/ });
  const cardWarning = () => card("Plan trip").queryByRole("img", { name: /due after this task$/ });

  it("flags a late subtask in red in the panel and on the card", async () => {
    seedWithDates({ dueDate: "2026-12-18" }, {
      "On time": { dueDate: "2026-12-17" },
      "Same day": { dueDate: "2026-12-18" },
      Late: { dueDate: "2026-12-19" },
    });
    await openPage("/all-tasks");
    await openTask("Plan trip");

    expect(rowWarning("Late")!.getAttribute("aria-label")).toBe("Due after the task (Fri 18 Dec)");
    expect(isRed(subtaskRow("Late").getByText("Due in 3 days"))).toBe(true);
    expect(rowWarning("On time")).toBeNull();
    expect(rowWarning("Same day")).toBeNull();
    expect(isRed(subtaskRow("On time").getByText("Due tomorrow"))).toBe(false);
    expect(cardWarning()!.getAttribute("aria-label")).toBe("1 subtask is due after this task");
  });

  it("counts every late subtask on the card", async () => {
    seedWithDates({ dueDate: "2026-12-18" }, {
      Late: { dueDate: "2026-12-19" },
      Later: { dueDate: "2027-01-02" },
    });
    await openPage("/all-tasks");
    await screen.findByText("Plan trip");

    expect(cardWarning()!.getAttribute("aria-label")).toBe("2 subtasks are due after this task");
  });

  it("goes by the date a plan gives a task without its own due date", async () => {
    seedWithDates({ plannedWeekStart: "2026-12-14" }, {
      Sunday: { dueDate: "2026-12-20" },
      Monday: { dueDate: "2026-12-21" },
    });
    await openPage("/all-tasks");
    await openTask("Plan trip");

    expect(rowWarning("Monday")!.getAttribute("aria-label")).toBe("Due after the task (Sun 20 Dec)");
    expect(rowWarning("Sunday")).toBeNull();
  });

  it("does not flag a finished subtask, or any on a finished task", async () => {
    seedWithDates({ dueDate: "2026-12-18" }, { Done: { dueDate: "2026-12-19", completed: true } });
    seedTask("Finished", {}, { dueDate: "2026-12-18", completed: true }).subtasks = [
      server.subtask("Late", { dueDate: "2026-12-19" }),
    ];
    // Finished tasks are shown with the Completed group open.
    localStorage.setItem("all_tasks_completed_collapsed", "false");
    await openPage("/all-tasks");
    await openTask("Plan trip");

    expect(rowWarning("Done")).toBeNull();
    expect(cardWarning()).toBeNull();
    expect(card("Finished").queryByRole("img", { name: /due after this task$/ })).toBeNull();
  });

  it("flags a subtask once the task's due date moves before it, and clears once it moves back", async () => {
    seedWithDates({ dueDate: "2026-12-20" }, { Pack: { dueDate: "2026-12-19" } });
    await openPage("/all-tasks");
    await openTask("Plan trip");
    expect(rowWarning("Pack")).toBeNull();

    fireEvent.change(screen.getByLabelText("Due date"), { target: { value: "2026-12-18" } });

    await waitFor(() => expect(rowWarning("Pack")).not.toBeNull());
    expect(cardWarning()).not.toBeNull();

    fireEvent.change(screen.getByLabelText("Due date"), { target: { value: "2026-12-22" } });

    await waitFor(() => expect(rowWarning("Pack")).toBeNull());
    expect(cardWarning()).toBeNull();
  });

  it("flags a subtask given a date after its task's", async () => {
    const task = seedWithDates({ dueDate: "2026-12-18" }, { Pack: { dueDate: null } });
    await openPage("/all-tasks");
    await openTask("Plan trip");

    await user.click(subtaskRow("Pack").getByRole("button", { name: 'Set due date of subtask "Pack"' }));
    await user.paste("2026-12-24");

    await waitFor(() => expect(task.subtasks[0].dueDate).toBe("2026-12-24"));
    expect(rowWarning("Pack")).not.toBeNull();
    expect(cardWarning()).not.toBeNull();
  });
});

describe("completing a task with subtasks", () => {
  it("leaves its subtasks alone by default", async () => {
    const task = seedTask("Plan trip", { Pack: false });
    // Finished tasks are shown with the Completed group open.
    localStorage.setItem("all_tasks_completed_collapsed", "false");
    await openPage("/all-tasks");
    await screen.findByText("Plan trip");

    await user.click(card("Plan trip").getAllByRole("checkbox")[0]);

    await waitFor(() => expect(task.completed).toBe(true));
    expect(task.subtasks[0].completed).toBe(false);
    expect(cardProgress("Plan trip")!.getAttribute("aria-label")).toBe("0 of 1 subtasks done");
  });

  it("ticks off its unfinished subtasks when the setting is on", async () => {
    server.settings.completeSubtasksWithTask = true;
    const task = seedTask("Plan trip", { "Book flights": true, Pack: false });
    // Finished tasks are shown with the Completed group open.
    localStorage.setItem("all_tasks_completed_collapsed", "false");
    await openPage("/all-tasks");
    await screen.findByText("Plan trip");

    await user.click(card("Plan trip").getAllByRole("checkbox")[0]);

    await waitFor(() =>
      expect(cardProgress("Plan trip")!.getAttribute("aria-label")).toBe("2 of 2 subtasks done")
    );
    expect(task.subtasks.every((s) => s.completed)).toBe(true);
  });
});

describe("the subtasks setting", () => {
  const findToggle = () =>
    screen.findByRole<HTMLInputElement>("switch", {
      name: "Complete subtasks with their task",
    });

  it("is off by default and saves the choice, leaving the other setting alone", async () => {
    await openPage("/settings");
    expect((await findToggle()).checked).toBe(false);

    await user.click(await findToggle());

    await waitFor(() => expect(server.settings.completeSubtasksWithTask).toBe(true));
    expect(server.settings.keepFinishedTasksInWeek).toBe(true);
    expect((await findToggle()).checked).toBe(true);
  });
});
