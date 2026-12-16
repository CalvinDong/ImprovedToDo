import { describe, expect, it, vi } from "vitest";
import { pressesAnotherControl } from "./sidebarDrag";

// jsdom lacks this, and dnd-kit needs it as soon as it loads.
vi.hoisted(() => {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

// Items in the navigation panel are links and buttons themselves. A drag has to
// start from anywhere on one, its name and icon included, but not from another
// control, such as a folder's menu button.

function panel() {
  document.body.innerHTML = `
    <a href="/lists/1" id="list"><span id="icon">*</span><span id="name">Groceries</span></a>
    <div><button id="folder"><span id="folder-name">Errands</span></button><button id="menu"><svg id="dots"></svg></button></div>`;
  const $ = (id: string) => document.getElementById(id)!;
  return $;
}

describe("pressesAnotherControl", () => {
  it("lets a drag start from an item, or its name or icon", () => {
    const $ = panel();
    expect(pressesAnotherControl($("list"), $("list"))).toBe(false);
    expect(pressesAnotherControl($("name"), $("list"))).toBe(false);
    expect(pressesAnotherControl($("icon"), $("list"))).toBe(false);
    expect(pressesAnotherControl($("folder-name"), $("folder"))).toBe(false);
  });

  it("doesn't start a drag from another control", () => {
    const $ = panel();
    expect(pressesAnotherControl($("dots"), $("folder"))).toBe(true);
    expect(pressesAnotherControl($("menu"), $("folder"))).toBe(true);
    expect(pressesAnotherControl($("name"), $("folder"))).toBe(true);
  });
});
