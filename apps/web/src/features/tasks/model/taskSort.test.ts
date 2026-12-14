import { expect, it } from "vitest";
import { sortTasks, type SortDirection, type TaskSortField } from "./taskSort";
import type { TaskViewModel } from "./taskTypes";

const TODAY = "2026-12-16";

function task(title: string, fields: Partial<TaskViewModel>): TaskViewModel {
  return {
    id: title,
    title,
    completed: false,
    lexoRank: "U",
    createdAtUtc: "2026-12-01T00:00:00Z",
    updatedAtUtc: "2026-12-01T00:00:00Z",
    subtasks: [],
    ...fields,
  };
}

const tasks = [
  task("banana", {
    dueDate: "2026-12-20",
    createdAtUtc: "2026-12-03T00:00:00Z",
    // What the API sends for a task that has never been edited.
    updatedAtUtc: "0001-01-01T00:00:00+00:00",
  }),
  task("Cherry", {
    createdAtUtc: "2026-12-01T00:00:00Z",
    updatedAtUtc: "2026-12-05T00:00:00Z",
  }),
  task("apple", {
    // Due on the day it is planned for, as it has no due date of its own.
    plannedWeekStart: "2026-12-14",
    plannedDate: "2026-12-17",
    createdAtUtc: "2026-12-02T00:00:00Z",
    updatedAtUtc: "2026-12-02T00:00:00Z",
  }),
];

it.each<[TaskSortField, SortDirection, string[]]>([
  ["default", "asc", ["banana", "Cherry", "apple"]],
  ["due", "asc", ["apple", "banana", "Cherry"]],
  ["due", "desc", ["banana", "apple", "Cherry"]],
  ["created", "asc", ["Cherry", "apple", "banana"]],
  ["created", "desc", ["banana", "apple", "Cherry"]],
  ["edited", "asc", ["apple", "banana", "Cherry"]],
  ["edited", "desc", ["Cherry", "banana", "apple"]],
  ["alphabetical", "asc", ["apple", "banana", "Cherry"]],
  ["alphabetical", "desc", ["Cherry", "banana", "apple"]],
])("sorts by %s, %s", (field, direction, expected) => {
  const sorted = sortTasks(tasks, { field, direction }, TODAY);

  expect(sorted.map(({ title }) => title)).toEqual(expected);
  // The user's own order has to survive, to be able to go back to it.
  expect(tasks.map(({ title }) => title)).toEqual(["banana", "Cherry", "apple"]);
});

it.each<SortDirection>(["asc", "desc"])("keeps the user's order for equal tasks, %s", (direction) => {
  const sameDay = ["2", "1", "3"].map((title) => task(title, { dueDate: TODAY }));

  const sorted = sortTasks(sameDay, { field: "due", direction }, TODAY);

  expect(sorted.map(({ title }) => title)).toEqual(["2", "1", "3"]);
});
