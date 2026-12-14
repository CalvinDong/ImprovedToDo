import { act, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FakeTaskServer,
  openPage,
  setUpTaskPages,
  tearDownTaskPages,
} from "./testUtils";

// The All Tasks header stays at the top as the list scrolls. Once tasks pass
// under it they blur and fade into it; at the top of the list nothing is under
// it, so nothing fades and the first tasks are left clear.
//
// The Week's title stays at the top too, and each section's heading pins just
// below it while that section is in view, with its tasks fading under it.
//
// jsdom has no layout or app stylesheet, so each test says which area scrolls,
// how big it and the page are, and announces resizing and scrolling as a browser
// would.

let server: FakeTaskServer;
let resizeCallbacks: (() => void)[];
let styles: HTMLStyleElement;

type Layout = { clientHeight: number; scrollHeight: number; scrollTop: number };

const scrollArea = () => document.querySelector("main")!;
const fade = () => document.querySelector('[data-scroll-fade="top"]')!;

function layOut(layout: Layout) {
  const element = scrollArea();
  for (const [name, value] of Object.entries(layout)) {
    Object.defineProperty(element, name, { configurable: true, writable: true, value });
  }
  act(() => resizeCallbacks.forEach((callback) => callback()));
}

function scrollTo(scrollTop: number) {
  const element = scrollArea();
  element.scrollTop = scrollTop;
  act(() => {
    element.dispatchEvent(new Event("scroll"));
  });
}

async function openAllTasks() {
  for (let i = 1; i <= 30; i++) server.seed(`Task ${i}`);
  await openPage("/all-tasks");
  await screen.findByText("Task 1");
}

beforeEach(() => {
  server = new FakeTaskServer();
  setUpTaskPages(server, new Date(2026, 11, 16, 10));
  // The one rule of the app's stylesheet that matters here: the layout's main
  // area is the one that scrolls. Written as the longhands a browser computes,
  // as jsdom does not expand the overflow shorthand.
  styles = document.createElement("style");
  styles.textContent = ".overflow-auto { overflow-x: auto; overflow-y: auto; }";
  document.head.append(styles);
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

afterEach(() => {
  styles.remove();
  tearDownTaskPages();
});

describe("the All Tasks header", () => {
  it("fades nothing at the top of the list", async () => {
    await openAllTasks();

    layOut({ clientHeight: 800, scrollHeight: 3000, scrollTop: 0 });

    expect(fade().getAttribute("data-state")).toBe("hidden");
  });

  it("fades tasks once they scroll up under it", async () => {
    await openAllTasks();
    layOut({ clientHeight: 800, scrollHeight: 3000, scrollTop: 0 });

    scrollTo(200);

    expect(fade().getAttribute("data-state")).toBe("shown");
  });

  it("stops fading after scrolling back to the top", async () => {
    await openAllTasks();
    layOut({ clientHeight: 800, scrollHeight: 3000, scrollTop: 0 });
    scrollTo(200);

    scrollTo(0);

    expect(fade().getAttribute("data-state")).toBe("hidden");
  });

  it("counts a pixel or less from the top as the top", async () => {
    await openAllTasks();
    layOut({ clientHeight: 800, scrollHeight: 3000, scrollTop: 0 });

    scrollTo(1);
    expect(fade().getAttribute("data-state")).toBe("hidden");

    scrollTo(2);
    expect(fade().getAttribute("data-state")).toBe("shown");
  });

  it("stops fading when the list shrinks back to the top", async () => {
    await openAllTasks();
    layOut({ clientHeight: 800, scrollHeight: 3000, scrollTop: 500 });
    expect(fade().getAttribute("data-state")).toBe("shown");

    // Tasks were removed, so the whole list now fits and the browser scrolled up.
    layOut({ clientHeight: 800, scrollHeight: 800, scrollTop: 0 });

    expect(fade().getAttribute("data-state")).toBe("hidden");
  });
});

describe("The Week's headings", () => {
  const TITLE_HEIGHT = 64;
  const HEADING_HEIGHT = 60;

  const heading = (name: string) =>
    screen.getByRole("region", { name }).querySelector<HTMLElement>("[data-section-heading]")!;
  const sectionFade = (name: string) =>
    heading(name).querySelector('[data-scroll-fade="top"]')!.getAttribute("data-state");
  const titleBar = () => screen.getByRole("heading", { name: "The Week", level: 1 }).parentElement!;

  function box(element: Element, top: number, height: number) {
    element.getBoundingClientRect = () =>
      ({ top, bottom: top + height, height, left: 0, right: 0, width: 0, x: 0, y: top }) as DOMRect;
  }

  /**
   * Where each section and its heading are on screen, as a browser would place
   * them, then a scroll to announce it. A heading sits at the top of its section
   * until it pins below the title, and is pushed up by the section's end.
   */
  function place(sections: Record<string, { top: number; bottom: number }>) {
    for (const [name, { top, bottom }] of Object.entries(sections)) {
      box(screen.getByRole("region", { name }), top, bottom - top);
      const headingTop = Math.min(Math.max(top, TITLE_HEIGHT), bottom - HEADING_HEIGHT);
      box(heading(name), headingTop, HEADING_HEIGHT);
    }
    act(() => {
      scrollArea().dispatchEvent(new Event("scroll"));
    });
  }

  async function openTheWeek() {
    server.seed("For today", { plannedWeekStart: "2026-12-14", plannedDate: "2026-12-16" });
    for (let i = 1; i <= 20; i++) server.seed(`Week task ${i}`, { plannedWeekStart: "2026-12-14" });
    await openPage("/the-week");
    await screen.findByText("Week task 1");
    box(titleBar(), 0, TITLE_HEIGHT);
    act(() => resizeCallbacks.forEach((callback) => callback()));
  }

  it("pins each heading just below the title", async () => {
    await openTheWeek();

    expect(heading("Today").style.top).toBe(`${TITLE_HEIGHT}px`);
    expect(heading("This week").style.top).toBe(`${TITLE_HEIGHT}px`);
  });

  it("follows the title's height when it changes", async () => {
    await openTheWeek();

    box(titleBar(), 0, 90);
    act(() => resizeCallbacks.forEach((callback) => callback()));

    expect(heading("Today").style.top).toBe("90px");
  });

  it("fades nothing at the top of the page", async () => {
    await openTheWeek();

    place({ Today: { top: 64, bottom: 400 }, "This week": { top: 400, bottom: 1600 } });

    expect(sectionFade("Today")).toBe("hidden");
    expect(sectionFade("This week")).toBe("hidden");
  });

  it("fades Today's tasks under its heading while it is pinned", async () => {
    await openTheWeek();

    place({ Today: { top: -100, bottom: 236 }, "This week": { top: 236, bottom: 1436 } });

    expect(sectionFade("Today")).toBe("shown");
    expect(sectionFade("This week")).toBe("hidden");
  });

  it("hands the fade to This week once it takes over from Today", async () => {
    await openTheWeek();
    place({ Today: { top: -100, bottom: 236 }, "This week": { top: 236, bottom: 1436 } });

    // Today's end has pushed its heading up under the title.
    place({ Today: { top: -300, bottom: 36 }, "This week": { top: 36, bottom: 1236 } });

    expect(sectionFade("Today")).toBe("hidden");
    expect(sectionFade("This week")).toBe("shown");
  });

  it("gives it back to Today, then fades nothing, scrolling back to the top", async () => {
    await openTheWeek();
    place({ Today: { top: -300, bottom: 36 }, "This week": { top: 36, bottom: 1236 } });

    place({ Today: { top: -100, bottom: 236 }, "This week": { top: 236, bottom: 1436 } });
    expect(sectionFade("Today")).toBe("shown");
    expect(sectionFade("This week")).toBe("hidden");

    place({ Today: { top: 64, bottom: 400 }, "This week": { top: 400, bottom: 1600 } });
    expect(sectionFade("Today")).toBe("hidden");
    expect(sectionFade("This week")).toBe("hidden");
  });
});
