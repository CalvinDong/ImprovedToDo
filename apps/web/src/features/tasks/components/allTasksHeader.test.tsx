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
  await screen.findByRole("heading", { name: "All Tasks" });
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
