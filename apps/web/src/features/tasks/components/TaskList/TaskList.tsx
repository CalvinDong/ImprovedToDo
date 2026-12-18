import { useOutletContext } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { tasksQueryOptions } from "../../api/taskQueries";
import { useCompleteTaskMutation } from "../../hooks/useCompleteTaskMutation.ts";
import { useAddTask } from "../../hooks/useAddTask.ts";
import { useReorderTaskMutation } from "../../hooks/useReorderTaskMutation.ts";
import { useToday } from "../../hooks/useToday.ts";
import { findScrollParent, useScrollEdges } from "../../hooks/useScrollEdges.ts";
import { DEFAULT_SORT, sortTasks } from "../../model/taskSort.ts";

import TaskCard from "./TaskCard.tsx";
import AddTaskInput from "../../components/AddTaskInput.tsx";
import SortableTaskList from "../../components/SortableTaskList.tsx";
import TaskSortDropdown from "../../components/TaskSortDropdown.tsx";
import ScrollFade from "../../components/ScrollFade.tsx";
import TaskListSkeleton from "../../components/TaskListSkeleton.tsx";

import type { AppShellOutletContext, TaskViewModel } from "../../model/taskTypes.ts";
import { useId, useMemo, useState, type ReactNode } from "react";
import { AnimatePresence } from "framer-motion";



interface Props {
  list: string;
  /** Shows only the tasks in this list, and adds new tasks to it. Every task when left out. */
  todoListId?: string;
  title?: string;
  /** Replaces the plain title, for a heading with its own controls */
  heading?: ReactNode;
}

const ALL_TASKS_COMPLETED_COLLAPSED_KEY = "all_tasks_completed_collapsed";

const TaskList = ({ list, todoListId, title = "All Tasks", heading }: Props) => {
    // Each list remembers on its own whether its Completed group is folded away.
    const completedCollapsedKey = todoListId
        ? `list_${todoListId}_completed_collapsed`
        : ALL_TASKS_COMPLETED_COLLAPSED_KEY;
    const { setSelectedTaskId, selectedTaskId, setSelectedTaskPanelKey, selectedTaskPanelKey } = useOutletContext<AppShellOutletContext>();
    const [sort, setSort] = useState(DEFAULT_SORT);
    const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);
    // Folded away unless the user has opened it before.
    const [isCompletedCollapsed, setIsCompletedCollapsed] = useState(
        () => localStorage.getItem(completedCollapsedKey) !== "false"
    );
    const completedId = useId();
    // The page scrolls in whatever area holds it, so the header looks for it.
    const [header, setHeader] = useState<HTMLDivElement | null>(null);
    const scroller = useMemo(() => (header ? findScrollParent(header) : null), [header]);
    const { isMoreAbove } = useScrollEdges(scroller);

    const today = useToday();
    const completeTaskMutation = useCompleteTaskMutation(list);
    const { addTask } = useAddTask(list, todoListId);
    const reorderTaskMutation = useReorderTaskMutation(list);

    function toggleCompleted() {
        const isCollapsed = !isCompletedCollapsed;
        setIsCompletedCollapsed(isCollapsed);
        localStorage.setItem(completedCollapsedKey, String(isCollapsed));
    }

    function openPanel(id: string, clientId?: string){
        console.log("openPanel", { id, clientId });
        if (id === selectedTaskId || clientId === selectedTaskPanelKey){
            setSelectedTaskId(null);
            setSelectedTaskPanelKey(null);
            return;
        }
        setSelectedTaskId(id)
        setSelectedTaskPanelKey(clientId ?? id);
    }

    const {
        data: allTasks = [],
        isLoading,
        isLoadingError,
        error,
    } = useQuery(tasksQueryOptions(list));

    //tasks.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
    /*let counter = 0; # convert this to a check that ensures that every task has a position number assigned so dnd kit doesn't break
    const newTasks = tasks.map((item) => {
        const updated = {
            ...item,
            order: counter
        };
        
        counter += 1;

        return updated
    })*/ 

    if (isLoading) {
        return <TaskListSkeleton title={title} />;
    }

    if (isLoadingError) {
        return <div>{error instanceof Error ? error.message : "Failed to load tasks."}</div>;
    }
    

    const tasks = todoListId
        ? allTasks.filter((task) => task.todoListId === todoListId)
        : allTasks;
    const sortedTasks = sortTasks(tasks, sort, today);
    const openTasks = sortedTasks.filter((task) => !task.completed);
    const completedTasks = sortedTasks.filter((task) => task.completed);

    // Both groups move tasks within the one order of every task, which a list
    // shows only part of.
    const listProps = {
        order: "all" as const,
        allTasks,
        // A list's own page shows only its tasks, so there is nothing to tell apart.
        showList: !todoListId,
        today,
        isSortable: sort.field === "default",
        onMove: reorderTaskMutation.mutate,
        onOpen: (task: TaskViewModel) => openPanel(task.id, task.clientId),
        onComplete: (id: string, completed: boolean) =>
            completeTaskMutation.mutate({ id, completed: { completed } }),
    };

    return (
        <AnimatePresence mode="popLayout">
            <div className="h-full">
                <div
                    className="flex flex-col gap-3 min-h-full"
                    onMouseDown={() => {
                        /*if (e.target === e.currentTarget) {
                        setSelectedTaskId(null);
                        setSelectedTaskPanelKey(null);
                        }*/
                    }}
                >
                    {/* Covers the page's padding, so the title stays put once it sticks
                        and tasks don't show beside it. */}
                    <div
                        ref={setHeader}
                        className="sticky top-0 z-50 -mx-6 -mt-6 flex items-start justify-between gap-3 bg-base-300 px-6 pt-6"
                    >
                        {heading ?? <h1 className="text-4xl font-bold">{title}</h1>}
                        <div className="flex shrink-0 items-center gap-3 text-sm">
                            {tasks.length > 0 && (
                                <span className="text-base-content/60">
                                    {completedTasks.length} of {tasks.length} done
                                </span>
                            )}
                            <TaskSortDropdown
                                label={title}
                                sort={sort}
                                onSortChange={setSort}
                            />
                        </div>
                        {/* Tasks blur and fade as they scroll up under the header. */}
                        <ScrollFade edge="top" visible={isMoreAbove} background="base-300" />
                    </div>

                    {isQuickAddOpen ? (
                        <div className="card card-xs h-18 overflow-hidden bg-base-200 shadow-sm">
                            <div className="flex min-h-0 flex-1 items-center px-4">
                                <AddTaskInput
                                    label="Add new task"
                                    autoFocus
                                    onAdd={(title, openPanel) => {
                                        addTask(title, openPanel);
                                        setIsQuickAddOpen(false);
                                    }}
                                    onCancel={() => setIsQuickAddOpen(false)}
                                />
                            </div>
                            <button
                                type="button"
                                className="flex h-4 w-full shrink-0 cursor-n-resize items-center justify-center bg-base-300
                                           text-base-content/50 transition-colors hover:bg-base-100 hover:text-base-content
                                           focus-visible:bg-base-100 focus-visible:text-base-content focus-visible:outline-none"
                                aria-label="Close quick add"
                                onClick={() => setIsQuickAddOpen(false)}
                            >
                                <span aria-hidden="true" className="text-sm leading-none">↑</span>
                            </button>
                        </div>
                    ) : (
                        // Quiet until wanted, like "Add a subtask" in the task panel.
                        <button
                            type="button"
                            className="flex h-7 w-full items-center justify-center gap-1.5 rounded-field border border-dashed
                                       border-base-content/15 text-sm text-base-content/50 transition-colors
                                       hover:border-base-content/30 hover:text-base-content
                                       focus-visible:border-primary focus-visible:text-base-content focus-visible:outline-none"
                            aria-label="Add a new task at the top of the list"
                            onClick={() => setIsQuickAddOpen(true)}
                        >
                            <span aria-hidden="true" className="text-base leading-none">+</span>
                            Add a new task
                        </button>
                    )}

                    {reorderTaskMutation.isError && (
                        <div role="alert" className="alert alert-error">
                            <span>
                                The task could not be moved. Its previous position has been restored.
                            </span>
                            <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => reorderTaskMutation.reset()}
                            >
                                Dismiss
                            </button>
                        </div>
                    )}

                    <SortableTaskList tasks={openTasks} {...listProps} />

                    <TaskCard>
                        <AddTaskInput label="Add new task" onAdd={addTask} />
                    </TaskCard>

                    {completedTasks.length > 0 && (
                        <section aria-label="Completed" className="mt-3 flex flex-col gap-3">
                            <h2 className="text-lg font-semibold text-base-content/70">
                                <button
                                    type="button"
                                    className="flex cursor-pointer items-center gap-2 rounded-sm
                                               focus-visible:outline-2 focus-visible:outline-primary"
                                    aria-expanded={!isCompletedCollapsed}
                                    aria-controls={completedId}
                                    onClick={toggleCompleted}
                                >
                                    <svg
                                        xmlns="http://www.w3.org/2000/svg"
                                        fill="none"
                                        viewBox="0 0 24 24"
                                        strokeWidth={2.5}
                                        stroke="currentColor"
                                        className={`size-4 shrink-0 transition-transform ${
                                            isCompletedCollapsed ? "" : "rotate-90"
                                        }`}
                                        aria-hidden="true"
                                    >
                                        <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
                                    </svg>
                                    Completed ({completedTasks.length})
                                </button>
                            </h2>
                            <div id={completedId} hidden={isCompletedCollapsed} className="flex flex-col gap-3">
                                {!isCompletedCollapsed && (
                                    <SortableTaskList tasks={completedTasks} {...listProps} />
                                )}
                            </div>
                        </section>
                    )}
                </div>
            </div>
        </AnimatePresence>
    );
};

export default TaskList;
