import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { RouterProvider } from "react-router-dom";
import { vi } from "vitest";
import type {
  CreateFolderRequest,
  CreateListRequest,
  CreateSubtaskRequest,
  CreateTaskRequest,
  SettingsDto,
  SetTaskCompletedRequest,
  TaskDto,
  ListFolderDto,
  ProfileDto,
  UpdateProfileRequest,
  ListsDto,
  TodoListDto,
  SubTaskDto,
  UpdateFolderPositionRequest,
  UpdateFolderRequest,
  UpdateListPositionRequest,
  UpdateListRequest,
  UpdateSettingsRequest,
  UpdateSubtaskPositionRequest,
  UpdateSubtaskRequest,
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

/** An in-memory stand-in for the API. */
export class FakeTaskServer {
  tasks: TaskDto[] = [];
  lists: TodoListDto[] = [];
  folders: ListFolderDto[] = [];
  profile: ProfileDto = {
    displayName: "Ann Example",
    email: "ann@example.com",
    createdAtUtc: "2026-12-01T09:30:00Z",
  };
  failProfile = false;
  created: CreateTaskRequest[] = [];
  settings: SettingsDto = {
    keepFinishedTasksInWeek: true,
    completeSubtasksWithTask: false,
    removeEmptyFolders: true,
    deleteListsWithFolder: false,
  };
  failSettings = false;
  failCreates = false;
  failUpdates = false;
  failSubtasks = false;
  failLists = false;
  /** Fails loading the tasks, as when the connection drops */
  failLoads = false;
  private subtaskCount = 0;
  private gate = Promise.resolve();

  /** Keeps create requests waiting until the returned function is called. */
  holdCreates() {
    let release = () => {};
    this.gate = new Promise((resolve) => {
      release = resolve;
    });
    return () => release();
  }

  inOrder(rankField: "lexoRank" | "weekLexoRank" = "lexoRank") {
    const rankOf = (task: TaskDto) => task[rankField] ?? "";
    return [...this.tasks].sort((a, b) =>
      rankOf(a) < rankOf(b) ? -1 : rankOf(a) > rankOf(b) ? 1 : 0
    );
  }

  /** Like the API, gives a planned task a place in its week and others none. */
  private placeInWeek(task: TaskDto, rank?: string, previousWeek?: string | null) {
    if (!task.plannedWeekStart) {
      task.weekLexoRank = null;
    } else if (rank) {
      task.weekLexoRank = rank;
    } else if (task.plannedWeekStart !== previousWeek) {
      const last = this.inOrder("weekLexoRank")
        .filter((t) => t !== task && t.plannedWeekStart === task.plannedWeekStart)
        .at(-1);
      task.weekLexoRank = LexoRank.between(last?.weekLexoRank);
    }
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
      subtasks: [],
      ...fields,
    };
    this.placeInWeek(task, fields.weekLexoRank ?? undefined);
    this.tasks.push(task);
    return task;
  }

  /** Adds a list that was saved before the page was opened, last at the top level or in a folder. */
  seedList(name: string, folderId: string | null = null) {
    const list: TodoListDto = {
      id: `list-${++this.listCount}`,
      name,
      folderId,
      lexoRank: LexoRank.between(this.lastRankIn(folderId)),
    };
    this.lists.push(list);
    return list;
  }

  /** Adds a folder holding the given lists, in that order, last at the top level. */
  seedFolder(name: string, listIds: string[] = []) {
    const folder: ListFolderDto = {
      id: `folder-${++this.folderCount}`,
      name,
      lexoRank: LexoRank.between(this.lastRankIn(null)),
    };
    this.folders.push(folder);
    let rank: string | undefined;
    for (const id of listIds) {
      const list = this.lists.find((l) => l.id === id)!;
      rank = LexoRank.between(rank);
      Object.assign(list, { folderId: folder.id, lexoRank: rank });
    }
    return folder;
  }

  /** The panel as text, as the API orders it: "A, Folder[B, C], D". */
  describeLists() {
    const byRank = <T extends { lexoRank: string }>(a: T, b: T) =>
      a.lexoRank < b.lexoRank ? -1 : a.lexoRank > b.lexoRank ? 1 : 0;
    const inFolder = (id: string) =>
      this.lists.filter((l) => l.folderId === id).sort(byRank).map((l) => l.name).join(", ");
    return [
      ...this.folders.map((f) => ({ lexoRank: f.lexoRank, text: `${f.name}[${inFolder(f.id)}]` })),
      ...this.lists.filter((l) => !l.folderId).map((l) => ({ lexoRank: l.lexoRank, text: l.name })),
    ]
      .sort(byRank)
      .map((item) => item.text)
      .join(", ");
  }

  private listCount = 0;
  private folderCount = 0;

  /** The items in a folder, or at the top level when null, with their ranks. */
  private itemsIn(folderId: string | null) {
    const lists = this.lists.filter((l) => (l.folderId ?? null) === folderId);
    return folderId === null ? [...lists, ...this.folders] : lists;
  }

  private lastRankIn(folderId: string | null) {
    return this.itemsIn(folderId).map((item) => item.lexoRank).sort().at(-1);
  }

  private tree() {
    const byRank = <T extends { lexoRank: string }>(a: T, b: T) =>
      a.lexoRank < b.lexoRank ? -1 : a.lexoRank > b.lexoRank ? 1 : 0;
    return Response.json({
      folders: [...this.folders].sort(byRank),
      lists: [...this.lists].sort(byRank),
    } satisfies ListsDto);
  }

  /** Like the API, a folder whose last list has left goes, if the user wants that. */
  private removeIfEmpty(folderId: string | null | undefined) {
    if (!folderId || !this.settings.removeEmptyFolders) return;
    if (this.lists.some((l) => l.folderId === folderId)) return;
    this.folders = this.folders.filter((f) => f.id !== folderId);
  }

  /** Like the API, a rank between neighbours that are both in the given place. */
  private rankBetween(folderId: string | null, beforeId: string | null, afterId: string | null) {
    const items = this.itemsIn(folderId);
    const before = items.find(({ id }) => id === beforeId);
    const after = items.find(({ id }) => id === afterId);
    if ((beforeId && !before) || (afterId && !after)) return null;
    if (before && after && before.lexoRank >= after.lexoRank) return null;
    return LexoRank.between(before?.lexoRank, after?.lexoRank);
  }

  /** Like the API: lists and folders, moved, grouped, renamed and deleted. */
  private handleLists(request: string, init: RequestInit) {
    if (request === "GET https://api.test/lists") return this.tree();

    if (request === "POST https://api.test/lists") {
      if (this.failLists) return new Response(null, { status: 500 });
      const body = JSON.parse(String(init.body)) as CreateListRequest;
      if (!body.name.trim()) return new Response(null, { status: 400 });
      const folderId = body.folderId ?? null;
      if (folderId && !this.folders.some((f) => f.id === folderId)) return new Response(null, { status: 404 });
      return Response.json(this.seedList(body.name.trim(), folderId), { status: 201 });
    }

    if (request === "POST https://api.test/folders") {
      if (this.failLists) return new Response(null, { status: 500 });
      const body = JSON.parse(String(init.body)) as CreateFolderRequest;
      const target = this.lists.find(({ id }) => id === body.targetListId);
      const list = this.lists.find(({ id }) => id === body.listId);
      if (!target || !list) return new Response(null, { status: 404 });
      if (target.folderId || target === list) return new Response(null, { status: 400 });
      const previousFolder = list.folderId;
      const folder: ListFolderDto = { id: `folder-${++this.folderCount}`, name: body.name.trim(), lexoRank: target.lexoRank };
      this.folders.push(folder);
      Object.assign(target, { folderId: folder.id, lexoRank: LexoRank.between() });
      Object.assign(list, { folderId: folder.id, lexoRank: LexoRank.between(target.lexoRank) });
      this.removeIfEmpty(previousFolder);
      return this.tree();
    }

    const match = request.match(/^(PATCH|DELETE) https:\/\/api\.test\/(lists|folders)\/([^/]+)(\/position)?$/);
    if (!match) return null;
    const [, method, kind, id, isMove] = match;

    if (kind === "folders") {
      const folder = this.folders.find((f) => f.id === id);
      if (!folder) return new Response(null, { status: 404 });
      if (this.failLists) return new Response(null, { status: 500 });

      if (method === "DELETE") {
        const lists = this.lists.filter((l) => l.folderId === id).sort((a, b) => (a.lexoRank < b.lexoRank ? -1 : 1));
        if (this.settings.deleteListsWithFolder) {
          const ids = new Set(lists.map((l) => l.id));
          this.lists = this.lists.filter((l) => !ids.has(l.id));
          this.tasks = this.tasks.filter((t) => !t.todoListId || !ids.has(t.todoListId));
        } else {
          const next = this.itemsIn(null)
            .filter((item) => item.id !== id && item.lexoRank > folder.lexoRank)
            .map((item) => item.lexoRank)
            .sort()[0];
          let previous: string | undefined;
          for (const list of lists) {
            previous = previous === undefined ? folder.lexoRank : LexoRank.between(previous, next);
            Object.assign(list, { folderId: null, lexoRank: previous });
          }
        }
        this.folders = this.folders.filter((f) => f !== folder);
        return this.tree();
      }

      if (isMove) {
        const body = JSON.parse(String(init.body)) as UpdateFolderPositionRequest;
        const rank = this.rankBetween(null, body.beforeId, body.afterId);
        if (rank === null) return new Response(null, { status: 404 });
        folder.lexoRank = rank;
        return this.tree();
      }

      const body = JSON.parse(String(init.body)) as UpdateFolderRequest;
      if (body.name !== undefined && !body.name.trim()) return new Response(null, { status: 400 });
      if (body.name !== undefined) folder.name = body.name.trim();
      return this.tree();
    }

    const list = this.lists.find((l) => l.id === id);
    if (!list) return new Response(null, { status: 404 });
    if (this.failLists) return new Response(null, { status: 500 });

    if (method === "DELETE") {
      this.lists = this.lists.filter((l) => l !== list);
      this.tasks = this.tasks.filter((task) => task.todoListId !== id);
      this.removeIfEmpty(list.folderId);
      return new Response(null, { status: 204 });
    }

    if (isMove) {
      const body = JSON.parse(String(init.body)) as UpdateListPositionRequest;
      if (body.folderId && !this.folders.some((f) => f.id === body.folderId)) {
        return new Response(null, { status: 404 });
      }
      const rank = this.rankBetween(body.folderId, body.beforeId, body.afterId);
      if (rank === null) return new Response(null, { status: 404 });
      const previousFolder = list.folderId;
      Object.assign(list, { folderId: body.folderId, lexoRank: rank });
      if (previousFolder !== body.folderId) this.removeIfEmpty(previousFolder);
      return this.tree();
    }

    const body = JSON.parse(String(init.body)) as UpdateListRequest;
    if (body.name !== undefined && !body.name.trim()) return new Response(null, { status: 400 });
    if (body.name !== undefined) list.name = body.name.trim();
    return Response.json(list);
  }

  /** Builds a subtask, given a place after any subtasks of the task it is added to. */
  subtask(title: string, fields: Partial<SubTaskDto> = {}): SubTaskDto {
    this.subtaskCount++;
    return {
      id: `subtask-${this.subtaskCount}`,
      title,
      completed: false,
      lexoRank: String.fromCharCode("A".charCodeAt(0) + this.subtaskCount),
      ...fields,
    };
  }

  /** The task's subtasks, in order. */
  subtaskTitles(task: TaskDto) {
    return sortSubtasks(task.subtasks).map((subtask) => subtask.title);
  }

  /** Like the API, returns a task with its subtasks in order. */
  private respondWith(task: TaskDto, status = 200) {
    return Response.json({ ...task, subtasks: sortSubtasks(task.subtasks) }, { status });
  }

  private handleSubtasks(request: string, init: RequestInit) {
    const match = request.match(
      /^(POST|PATCH|DELETE) https:\/\/api\.test\/tasks\/([^/]+)\/subtasks(?:\/([^/]+))?(\/position)?$/
    );
    if (!match) return null;
    const [, method, taskId, subtaskId, isMove] = match;

    // Like the API, another task's subtask, or a missing one, is not found.
    const task = this.tasks.find(({ id }) => id === taskId);
    if (!task) return new Response(null, { status: 404 });
    if (this.failSubtasks) return new Response(null, { status: 500 });

    if (method === "POST" && !subtaskId) {
      const body = JSON.parse(String(init.body)) as CreateSubtaskRequest;
      if (!body.title.trim()) return new Response(null, { status: 400 });
      const last = sortSubtasks(task.subtasks).at(-1);
      task.subtasks.push(
        this.subtask(body.title, {
          dueDate: body.dueDate ?? null,
          lexoRank: LexoRank.between(last?.lexoRank),
        })
      );
      return this.respondWith(task);
    }

    const subtask = task.subtasks.find(({ id }) => id === subtaskId);
    if (!subtask) return new Response(null, { status: 404 });

    if (method === "DELETE") {
      task.subtasks = task.subtasks.filter((s) => s !== subtask);
      return this.respondWith(task);
    }

    if (isMove) {
      const body = JSON.parse(String(init.body)) as UpdateSubtaskPositionRequest;
      const before = task.subtasks.find(({ id }) => id === body.beforeSubtaskId);
      const after = task.subtasks.find(({ id }) => id === body.afterSubtaskId);
      if ((body.beforeSubtaskId && !before) || (body.afterSubtaskId && !after)) {
        return new Response(null, { status: 404 });
      }
      if (before && after && before.lexoRank >= after.lexoRank) {
        return new Response(null, { status: 400 });
      }
      subtask.lexoRank = LexoRank.between(before?.lexoRank, after?.lexoRank);
      return this.respondWith(task);
    }

    const body = JSON.parse(String(init.body)) as UpdateSubtaskRequest;
    if (body.title !== undefined && !body.title.trim()) {
      return new Response(null, { status: 400 });
    }
    if (body.title !== undefined) subtask.title = body.title;
    if (body.completed !== undefined) subtask.completed = body.completed;
    if (body.dueDateSet) subtask.dueDate = body.dueDate;
    return this.respondWith(task);
  }

  handle = async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const request = `${init.method ?? "GET"} ${String(input)}`;

    const subtaskResponse = this.handleSubtasks(request, init);
    if (subtaskResponse) return subtaskResponse;

    const listResponse = this.handleLists(request, init);
    if (listResponse) return listResponse;

    if (request.endsWith(" https://api.test/profile")) {
      if (this.failProfile) return new Response(null, { status: 500 });
      if (init.method === "PATCH") {
        // Like the API: trimmed, and never blank.
        const { displayName } = JSON.parse(String(init.body)) as UpdateProfileRequest;
        if (displayName !== undefined && !displayName.trim()) return new Response(null, { status: 400 });
        if (displayName !== undefined) this.profile = { ...this.profile, displayName: displayName.trim() };
      }
      return Response.json(this.profile);
    }

    if (request === "GET https://api.test/tasks") {
      if (this.failLoads) return new Response(null, { status: 500 });
      return Response.json(this.inOrder());
    }

    if (request.endsWith(" https://api.test/settings")) {
      if (this.failSettings) return new Response(null, { status: 500 });
      if (init.method === "PATCH") {
        const changes = JSON.parse(String(init.body)) as UpdateSettingsRequest;
        this.settings = { ...this.settings, ...changes };
      }
      return Response.json(this.settings);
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
        subtasks: [],
      };
      this.placeInWeek(task, body.weekLexoRank);
      this.tasks.push(task);
      return Response.json(task, { status: 201 });
    }

    const deletedTask = this.tasks.find(
      ({ id }) => request === `DELETE https://api.test/tasks/${id}`
    );
    if (deletedTask) {
      this.tasks = this.tasks.filter((task) => task !== deletedTask);
      return new Response(null, { status: 204 });
    }

    const task = this.tasks.find(
      ({ id }) => request === `PATCH https://api.test/tasks/${id}`
    );
    if (task) {
      if (this.failUpdates) return new Response(null, { status: 500 });

      // Like the API, only applies the dates when their flag is set.
      const body = JSON.parse(String(init.body)) as UpdateTaskRequest;
      if (body.planSet) {
        const previousWeek = task.plannedWeekStart;
        task.plannedWeekStart = body.plannedWeekStart;
        task.plannedDate = body.plannedDate;
        this.placeInWeek(task, body.weekLexoRank, previousWeek);
      }
      if (body.dueDateSet) task.dueDate = body.dueDate;
      if (body.todoListIdSet) {
        if (body.todoListId && !this.lists.some(({ id }) => id === body.todoListId)) {
          return new Response(null, { status: 404 });
        }
        task.todoListId = body.todoListId ?? null;
      }
      return Response.json(task);
    }

    const completedTask = this.tasks.find(
      ({ id }) => request === `PATCH https://api.test/tasks/${id}/complete`
    );
    if (completedTask) {
      const { completed } = JSON.parse(String(init.body)) as SetTaskCompletedRequest;
      // Like the API, only completing the task, and only with the setting on,
      // completes its subtasks.
      if (completed && !completedTask.completed && this.settings.completeSubtasksWithTask) {
        completedTask.subtasks.forEach((subtask) => (subtask.completed = true));
      }
      completedTask.completed = completed;
      completedTask.completedAtUtc = completed ? new Date().toISOString() : null;
      return this.respondWith(completedTask);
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
      const rankField = body.order === "week" ? "weekLexoRank" : "lexoRank";
      const ranks = [before, after].map((task) => task?.[rankField]);
      const isOutsideWeek = [before, after].some(
        (task) => task && task.plannedWeekStart !== movedTask.plannedWeekStart
      );
      if (
        (body.order === "week" && (!movedTask.plannedWeekStart || isOutsideWeek)) ||
        (before && after && ranks[0]! >= ranks[1]!)
      ) {
        return new Response(null, { status: 400 });
      }
      movedTask[rankField] = LexoRank.between(ranks[0], ranks[1]);
      return Response.json(movedTask);
    }

    throw new Error(`Unexpected request: ${request}`);
  };
}

function sortSubtasks(subtasks: SubTaskDto[]) {
  return [...subtasks].sort((a, b) =>
    a.lexoRank < b.lexoRank ? -1 : a.lexoRank > b.lexoRank ? 1 : 0
  );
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

/** Moves to another page without reloading the app. */
export async function goTo(path: string) {
  await act(() => router.navigate(path));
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
