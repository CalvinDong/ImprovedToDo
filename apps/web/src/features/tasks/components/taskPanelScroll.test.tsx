import { act, screen } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FakeTaskServer,
  openPage,
  setUpTaskPages,
  tearDownTaskPages,
} from "./testUtils";

// The task panel keeps its footer in reach. While there is more to scroll to,
// a hint offers to scroll to the end; at the end, or when it all fits, it goes.
//
// jsdom has no layout, so each test says how big the panel and its content are,
// as a browser would, and resizing or scrolling is announced as a browser would.

let server: FakeTaskServer;
let user: UserEvent;
let resizeCallbacks: (() => void)[];

/** The panel's size, its content's height, and how far down it is scrolled. */
type Layout = { clientHeight: number; scrollHeight: number; scrollTop: number };

const panel = () => screen.getByRole("region", { name: "Task details" });
const queryHint = () => screen.queryByRole("button", { name: "Scroll to the end of the task" });

/** Gives the panel this layout, as if it had just been resized. */
function layOut(layout: Layout) {
  const element = panel();
  for (const [name, value] of Object.entries(layout)) {
    Object.defineProperty(element, name, { configurable: true, writable: true, value });
  }
  // Like a browser, scrolling moves the panel and tells it so.
  element.scrollTo = vi.fn((options?: ScrollToOptions | number) => {
    const top = typeof options === "number" ? options : options?.top ?? 0;
    element.scrollTop = Math.min(top, element.scrollHeight - element.clientHeight);
    element.dispatchEvent(new Event("scroll"));
  }) as typeof element.scrollTo;
  act(() => resizeCallbacks.forEach((callback) => callback()));
}

function scrollTo(scrollTop: number) {
  const element = panel();
  element.scrollTop = scrollTop;
  act(() => {
    element.dispatchEvent(new Event("scroll"));
  });
}

async function openTask() {
  server.seed("Write report", { description: "Long notes" });
  await openPage("/all-tasks");
  await user.click(await screen.findByText("Write report", { selector: "p.card-title" }));
  await screen.findByRole("region", { name: "Task details" });
}

beforeEach(() => {
  server = new FakeTaskServer();
  user = setUpTaskPages(server, new Date(2026, 11, 16, 10));
  resizeCallbacks = [];
  vi.stubGlobal(
    "ResizeObserver",
    class {
      private callback: () => void;
      constructor(callback: () => void) {
        this.callback = callback;
      }
      observe() {
        resizeCallbacks.push(this.callback);
      }
      unobserve() {}
      disconnect() {
        resizeCallbacks = resizeCallbacks.filter((callback) => callback !== this.callback);
      }
    }
  );
});

afterEach(tearDownTaskPages);

describe("scrolling the task panel", () => {
  it("offers to scroll to the end while the task carries on below, with the footer in reach", async () => {
    await openTask();

    layOut({ clientHeight: 900, scrollHeight: 2000, scrollTop: 0 });

    expect(queryHint()).not.toBeNull();
    expect(screen.getByText(/^Created:/)).toBeTruthy();
  });

  it("offers nothing once scrolled to the end", async () => {
    await openTask();
    layOut({ clientHeight: 900, scrollHeight: 2000, scrollTop: 0 });

    scrollTo(1100);
    expect(queryHint()).toBeNull();

    scrollTo(500);
    expect(queryHint()).not.toBeNull();
  });

  it("counts a fraction of a pixel short of the end as the end", async () => {
    await openTask();

    layOut({ clientHeight: 900, scrollHeight: 2000, scrollTop: 1099.5 });

    expect(queryHint()).toBeNull();
  });

  it("offers nothing when the whole task fits", async () => {
    await openTask();

    layOut({ clientHeight: 900, scrollHeight: 900, scrollTop: 0 });

    expect(queryHint()).toBeNull();
  });

  it("offers to scroll once the notes grow past the bottom", async () => {
    await openTask();
    layOut({ clientHeight: 900, scrollHeight: 900, scrollTop: 0 });
    expect(queryHint()).toBeNull();

    layOut({ clientHeight: 900, scrollHeight: 1400, scrollTop: 0 });

    expect(queryHint()).not.toBeNull();
  });

  it("scrolls smoothly to the end when the hint is clicked", async () => {
    await openTask();
    layOut({ clientHeight: 900, scrollHeight: 2000, scrollTop: 0 });

    await user.click(queryHint()!);

    expect(panel().scrollTo).toHaveBeenCalledWith({ top: 2000, behavior: "smooth" });
    expect(panel().scrollTop).toBe(1100);
    expect(queryHint()).toBeNull();
  });

  it("keeps the delete button working while it floats over the notes", async () => {
    await openTask();
    layOut({ clientHeight: 900, scrollHeight: 2000, scrollTop: 0 });
    const deleteButton = screen.getByText(/^Created:/).closest("div.flex")!.querySelector("button")!;

    await user.click(deleteButton);

    await vi.waitFor(() => expect(server.tasks).toHaveLength(0));
  });
});
