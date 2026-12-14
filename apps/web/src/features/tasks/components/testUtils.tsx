import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { RouterProvider } from "react-router-dom";
import { vi } from "vitest";
import type {
  CreateTaskRequest,
  TaskDto,
  UpdateTaskPositionRequest,
  UpdateTaskRequest,
} from "@todo/contracts";
import { AuthProvider } from "../../auth/authContext";
import { router } from "../../../router";
import { LexoRank } from "../model/lexoRank";

// jsdom has no layout, so it lacks this. dnd-kit needs it as soon as it loads,
// so it has to be defined before the imports run.
vi.hoisted(() => {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

/** An in-memory stand-in for the tasks API. */
export class FakeTaskServer {
  tasks: TaskDto[] = [];
  created: CreateTaskRequest[] = [];
  failCreates = false;
  failUpdates = false;
  private gate = Promise.resolve();

  /** Keeps create requests waiting until the returned function is called. */
  holdCreates() {
    let release = () => {};
    this.gate = new Promise((resolve) => {
      release = resolve;
    });
    return () => release();
  }

  inOrder() {
    return [...this.tasks].sort((a, b) =>
      a.lexoRank < b.lexoRank ? -1 : a.lexoRank > b.lexoRank ? 1 : 0
    );
  }

  /** Adds a task that was saved before the page was opened. */
  seed(title: string, fields: Partial<TaskDto> = {}) {
    const task: TaskDto = {
      id: `server-${this.tasks.length + 1}`,
      title,
      completed: false,
      lexoRank: String.fromCharCode("A".charCodeAt(0) + this.tasks.length),
      createdAtUtc: "2026-12-01T00:00:00Z",
      updatedAtUtc: "2026-12-01T00:00:00Z",
      ...fields,
    };
    this.tasks.push(task);
    return task;
  }

  handle = async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const request = `${init.method ?? "GET"} ${String(input)}`;

    if (request === "GET https://api.test/tasks") {
      return Response.json(this.inOrder());
    }

    if (request === "POST https://api.test/tasks") {
      const body = JSON.parse(String(init.body)) as CreateTaskRequest;
      this.created.push(body);
      await this.gate;
      if (this.failCreates) return new Response(null, { status: 500 });

      const now = new Date().toISOString();
      const task: TaskDto = {
        ...body,
        id: `server-${this.tasks.length + 1}`,
        completed: false,
        createdAtUtc: now,
        updatedAtUtc: now,
      };
      this.tasks.push(task);
      return Response.json(task, { status: 201 });
    }

    const task = this.tasks.find(
      ({ id }) => request === `PATCH https://api.test/tasks/${id}`
    );
    if (task) {
      if (this.failUpdates) return new Response(null, { status: 500 });

      // Like the API, only applies the dates when their flag is set.
      const body = JSON.parse(String(init.body)) as UpdateTaskRequest;
      if (body.planSet) {
        task.plannedWeekStart = body.plannedWeekStart;
        task.plannedDate = body.plannedDate;
      }
      if (body.dueDateSet) task.dueDate = body.dueDate;
      return Response.json(task);
    }

    const movedTask = this.tasks.find(
      ({ id }) => request === `PATCH https://api.test/tasks/${id}/position`
    );
    if (movedTask) {
      if (this.failUpdates) return new Response(null, { status: 500 });

      // Like the API, only accepts neighbours that exist and have different ranks.
      const body = JSON.parse(String(init.body)) as UpdateTaskPositionRequest;
      const before = this.tasks.find(({ id }) => id === body.beforeTaskId);
      const after = this.tasks.find(({ id }) => id === body.afterTaskId);
      if ((body.beforeTaskId && !before) || (body.afterTaskId && !after)) {
        return new Response(null, { status: 404 });
      }
      if (before && after && before.lexoRank >= after.lexoRank) {
        return new Response(null, { status: 400 });
      }
      movedTask.lexoRank = LexoRank.between(before?.lexoRank, after?.lexoRank);
      return Response.json(movedTask);
    }

    throw new Error(`Unexpected request: ${request}`);
  };
}

/** Renders the real app, logged in, at the given path. */
export async function openPage(path: string) {
  await router.navigate(path);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>
  );
}

export function setUpTaskPages(server: FakeTaskServer, now: Date) {
  vi.useFakeTimers({ toFake: ["Date"], now });
  // The layout converts its column widths to rem.
  document.documentElement.style.fontSize = "16px";
  vi.stubGlobal("fetch", server.handle);
  localStorage.setItem("access_token", "test-token");
  return userEvent.setup();
}

/** Task titles in the order they appear, within an element or on the whole page. */
export function shownTitles(container: ParentNode = document) {
  return [...container.querySelectorAll("p.card-title")].map((p) => p.textContent);
}

/**
 * Fills in what dnd-kit needs from a browser but jsdom lacks, including a layout
 * where the task cards are stacked in document order.
 */
export function stubDragAndDropLayout() {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    }
  );
  // Reports reduced motion, so that drags don't wait for animations.
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  }));
  Object.assign(document, { getAnimations: () => [] });
  Object.assign(Element.prototype, {
    getAnimations: () => [],
    animate: () => ({
      finished: Promise.resolve(),
      cancel() {},
      addEventListener() {},
    }),
    scrollIntoView() {},
    showPopover() {},
    hidePopover() {},
  });
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function (this: Element) {
      const handles = [...document.querySelectorAll('button[aria-label^="Drag "]')];
      const contained = handles.filter((handle) => this.contains(handle));
      return contained.length === 1
        ? new DOMRect(0, handles.indexOf(contained[0]) * 80, 400, 70)
        : new DOMRect(0, 0, 1000, 1000);
    }
  );
}

/** Drags a task with the keyboard. Negative steps move it up. */
export async function dragTask(user: UserEvent, title: string, steps: number) {
  const isDragging = () => document.querySelector("[data-dnd-dragging]") !== null;
  const handle = screen.getByRole("button", { name: `Drag "${title}"` });
  act(() => handle.focus());

  await user.keyboard(" ");
  await waitFor(() => {
    if (!isDragging()) throw new Error("The drag did not start.");
  });

  for (let i = 0; i < Math.abs(steps); i++) {
    const before = shownTitles().join();
    await user.keyboard(steps > 0 ? "{ArrowDown}" : "{ArrowUp}");
    await waitFor(() => {
      if (shownTitles().join() === before) throw new Error("The task did not move.");
    });
  }

  await user.keyboard(" ");
  await waitFor(() => {
    if (isDragging()) throw new Error("The drag did not end.");
  });
}

export function tearDownTaskPages() {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
}
