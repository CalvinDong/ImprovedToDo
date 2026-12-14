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

import type { AppShellOutletContext } from "../../model/taskTypes.ts";
import { useMemo, useState } from "react";
import { AnimatePresence } from "framer-motion";



interface Props {
  list: string;
}

const TaskList = ({ list }: Props) => {
    const { setSelectedTaskId, selectedTaskId, setSelectedTaskPanelKey, selectedTaskPanelKey } = useOutletContext<AppShellOutletContext>();
    const [sort, setSort] = useState(DEFAULT_SORT);
    const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);
    // The page scrolls in whatever area holds it, so the header looks for it.
    const [header, setHeader] = useState<HTMLDivElement | null>(null);
    const scroller = useMemo(() => (header ? findScrollParent(header) : null), [header]);
    const { isMoreAbove } = useScrollEdges(scroller);

    const today = useToday();
    const completeTaskMutation = useCompleteTaskMutation(list);
    const { addTask } = useAddTask(list);
    const reorderTaskMutation = useReorderTaskMutation(list);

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
        data: tasks = [],
        isLoading,
        isError,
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
        return <div>Loading tasks...</div>;
    }

    if (isError) {
        return <div>{error instanceof Error ? error.message : "Failed to load tasks."}</div>;
    }
    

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
                        className="sticky top-0 z-50 -mx-6 -mt-6 flex items-center justify-between bg-base-300 px-6 pt-6"
                    >
                        <h1 className="text-4xl font-bold">All Tasks</h1>
                        <TaskSortDropdown
                            label="All Tasks"
                            sort={sort}
                            onSortChange={setSort}
                        />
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
                                className="group flex h-4 w-full shrink-0 cursor-n-resize items-center justify-center bg-neutral-300
                                           transition-colors hover:bg-neutral-200
                                           focus-visible:bg-primary-content/25 focus-visible:outline-none"
                                aria-label="Close quick add"
                                onClick={() => setIsQuickAddOpen(false)}
                            >
                                <span aria-hidden="true" className="text-sm leading-none">↑</span>
                            </button>
                        </div>
                    ) : (
                        <button
                            type="button"
                            className="group flex h-5 w-full items-center justify-center rounded-sm bg-neutral-200 text-neutral-600
                                       transition-colors hover:border-primary hover:bg-neutral-300
                                       hover:text-neutral-800 focus-visible:border-primary focus-visible:bg-neutral-300
                                       focus-visible:text-primary focus-visible:outline-none"
                            aria-label="Add a new task at the top of the list"
                            onClick={() => setIsQuickAddOpen(true)}
                        >
                            <span aria-hidden="true" className="text-lg leading-none">+</span>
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

                    <SortableTaskList
                        tasks={sortTasks(tasks, sort, today)}
                        order="all"
                        allTasks={tasks}
                        today={today}
                        isSortable={sort.field === "default"}
                        onMove={reorderTaskMutation.mutate}
                        onOpen={(task) => openPanel(task.id, task.clientId)}
                        onComplete={(id, completed) =>
                            completeTaskMutation.mutate({ id, completed: { completed } })
                        }
                    />

                    <TaskCard>
                        <AddTaskInput label="Add new task" onAdd={addTask} />
                    </TaskCard>
                </div>
            </div>
        </AnimatePresence>
    );
};

export default TaskList;
