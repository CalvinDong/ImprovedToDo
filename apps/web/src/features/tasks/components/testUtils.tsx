import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RouterProvider } from "react-router-dom";
import { vi } from "vitest";
import type { CreateTaskRequest, TaskDto, UpdateTaskRequest } from "@todo/contracts";
import { AuthProvider } from "../../auth/authContext";
import { router } from "../../../router";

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
      return Response.json(this.tasks);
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

export function tearDownTaskPages() {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
}
