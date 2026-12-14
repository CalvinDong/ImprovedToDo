import { useOutletContext } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { tasksQueryOptions } from "../../api/taskQueries";
import { isSortableOperation, useSortable } from '@dnd-kit/react/sortable';
import { DragDropProvider, type DragEndEvent } from '@dnd-kit/react';
import { arrayMove } from '@dnd-kit/helpers';
import { useCompleteTaskMutation } from "../../hooks/useCompleteTaskMutation.ts";
import { useCreateTaskMutation } from "../../hooks/useCreateTaskMutation.ts";
import { useReorderTaskMutation } from "../../hooks/useReorderTaskMutation.ts";
import { useToday } from "../../hooks/useToday.ts";
import { getDueDate } from "../../model/taskPlan.ts";
import { LexoRank } from "../../model/lexoRank.ts";

import TaskCard from "./TaskCard.tsx";
import Checkbox from "../../components/TaskCheckbox.tsx";
import DueDateLabel from "../../components/DueDateLabel.tsx";
import SortDropdown from "../../components/TaskSortDropdown.tsx";

import type { CreateTaskMutationInput, TaskViewModel } from "../../model/taskTypes.ts";
import type { AppShellOutletContext } from "../../model/taskTypes.ts";
import type { SortState } from "../../model/taskTypes.ts";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence } from "framer-motion";



interface Props {
  list: string;
}

type SortableProps = {
  item: TaskViewModel;
  index: number;
};

const TaskList = ({ list }: Props) => {
    /*const createRange = (start: number, end: number, step: number = 1): number[] => {
        const length = Math.max(Math.ceil((end - start) / step), 0);
        return Array.from({ length }, (_, i) => start + i * step);
    };

    type Sortable2Props = {
        id: number;
        index: number;
    };

    function Sortable2({ id, index }: Sortable2Props) {
        const {ref} = useSortable({id, index});

        return (
            <li ref={ref} className="item">Item {id}</li>
        );
    }

    const [items, setItems] = useState(createRange(0, 100));*/

    const { setSelectedTaskId, selectedTaskId, setSelectedTaskPanelKey, selectedTaskPanelKey } = useOutletContext<AppShellOutletContext>();
    const defaultOption = { value: "default", label: "Default", supportsDirection: false }
    const defaultState: SortState<string> = { field: "default", direction: "asc"}
    const sortOptions = [
        defaultOption,
        { value: "due", label: "Due date", supportsDirection: true },
        { value: "created", label: "Created date", supportsDirection: true },
        { value: "edited", label: "Edited date", supportsDirection: true },
        { value: "alphabetical", label: "Alphabetical", supportsDirection: true },
        { value: "tags", label: "Tags", supportsDirection: true },
    ] as const;

    type TaskSortField = (typeof sortOptions)[number]["value"];
    const [sort, setSort] = useState<SortState<TaskSortField>>(defaultState);
    const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);
    const quickAddInputRef = useRef<HTMLInputElement | null>(null);

    useEffect(() => {
        if (isQuickAddOpen) {
            quickAddInputRef.current?.focus();
        }
    }, [isQuickAddOpen]);

    const today = useToday();
    const completeTaskMutation = useCompleteTaskMutation(list);
    const createTaskMutation = useCreateTaskMutation(list);
    const reorderTaskMutation = useReorderTaskMutation(list);

    const handleSubmit = (title: string, openPanel: boolean) => {
        const trimmed = title.trim();
        if (!trimmed) return;

        const response: CreateTaskMutationInput = {
            clientId: crypto.randomUUID(),
            title: title,
            description: null,
            listId: "",
            lexoRank: LexoRank.between(tasks.at(-1)?.lexoRank)
        }

        if (openPanel) {
            setSelectedTaskId(response.clientId);
            setSelectedTaskPanelKey(response.clientId)
        }

        createTaskMutation.mutate(response, {
            onSuccess: (newTask, _variables, context) => {
                if (openPanel) {
                    setSelectedTaskId((current) =>
                        current === context?.clientId ? newTask.id : current
                    );
                }
                tasks.concat(newTask);
            },
            onError: (_error, _variables, context) => {
                if (openPanel) {
                        setSelectedTaskId((current) =>
                        current === context?.clientId ? null : current
                    );
                        setSelectedTaskPanelKey((current) =>
                        current === context?.clientId ? null : current
                    );
                }
            },
        });
    };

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

    function handleDragEnd(event: Parameters<DragEndEvent>[0]) {
        if (
            event.canceled ||
            sort.field !== "default" ||
            !isSortableOperation(event.operation)
        ) return;

        const { source } = event.operation;

        if (!source) return;

        const taskId = String(source.id);
        const sourceIndex = source.initialIndex;
        const targetIndex = source.index;

        if (sourceIndex === targetIndex) return;

        const reorderedTasks = arrayMove(tasks, sourceIndex, targetIndex);
        const previousTask = reorderedTasks[targetIndex - 1];
        const nextTask = reorderedTasks[targetIndex + 1];
        const lexoRank = LexoRank.between(
            previousTask?.lexoRank,
            nextTask?.lexoRank
        );

        reorderTaskMutation.mutate({
            taskId,
            sourceIndex,
            targetIndex,
            lexoRank,
            beforeTaskId: previousTask?.id ?? null,
            afterTaskId: nextTask?.id ?? null,
        });
    }

    function Sortable({ item, index }: SortableProps) {
        const [element, setElement] = useState<Element | null>(null);
        const handleRef = useRef<HTMLButtonElement | null>(null);
        const isCustomSort = sort.field === "default";
        const {isDragging} = useSortable({
            id: item.id, 
            index, element, 
            handle: handleRef,
            disabled: !isCustomSort
        });

        /*const { isDragging } = useSortable({
            id: item.id,
            index,
            element,
            handle: handleRef,
        });*/

        return (
            <div ref={setElement} data-shadow={isDragging || undefined}>
                <TaskCard
                    completed={item.completed}
                    onClick={() => openPanel(item.id, item.clientId)}
                >
                    <div className="flex w-full min-w-0">
                        <div className="flex flex-1 min-w-0 items-center gap-3">
                            <div className="shrink-0 self-center">
                            <Checkbox
                                checked={item.completed}
                                onChange={(checked) =>
                                completeTaskMutation.mutate({
                                    id: item.id,
                                    completed: { completed: checked },
                                })
                                }
                            />
                            </div>

                            <div className="flex-1 min-w-0">
                            <p
                            className={`card-title hover:cursor-default whitespace-pre-wrap break-all leading-tight ${
                                item.completed ? "text-base-content/50 line-through" : ""
                            }`}
                            >
                            {item.title}
                            </p>
                            <DueDateLabel task={item} today={today} />
                            </div>
                        </div>
                        {isCustomSort ? <button
                            ref={handleRef}
                            type="button"
                            className="shrink-0 cursor-grab"
                            aria-label="Drag task"
                        >
                            ⋮⋮
                        </button> : <div/>}
                    </div>
                </TaskCard>
            </div>
        );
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

    const sortedTasks = useMemo(() => {
        const tasksCopy = [...tasks];

        switch(sort.field){
            case "due":
                tasksCopy.sort((a, b) => {
                    const aDue = getDueDate(a, today);
                    const bDue = getDueDate(b, today);
                    if (aDue === bDue) return 0;
                    // Undated tasks go last in both directions
                    if (!aDue) return 1;
                    if (!bDue) return -1;
                    const result = aDue < bDue ? -1 : 1;
                    return sort.direction === "asc" ? result : -result;
                });
                break;

            case "created":
                tasksCopy.sort((a, b) => {
                    const aTime = new Date(a.createdAtUtc).getTime();
                    const bTime = new Date(b.createdAtUtc).getTime();
                    return sort.direction === "asc" ? aTime - bTime : bTime - aTime;
                });
                break;

            case "edited":
                tasksCopy.sort((a, b) => {
                    const aTime = new Date(a.updatedAtUtc).getTime();
                    const bTime = new Date(b.updatedAtUtc).getTime();
                    return sort.direction === "asc" ? aTime - bTime : bTime - aTime;
                });
                break;
                
            case "alphabetical":
                tasksCopy.sort((a, b) => {
                    const result = a.title.localeCompare(b.title);
                    return sort.direction === "asc" ? result : -result
                });
                break;

            case "default":
                break;
        }
        return tasksCopy;
    }, [tasks, sort, today])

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
                    className="flex flex-col gap-3 mb-3 min-h-full"
                    onMouseDown={() => {
                        /*if (e.target === e.currentTarget) {
                        setSelectedTaskId(null);
                        setSelectedTaskPanelKey(null);
                        }*/
                    }}
                >
                    <div className="flex items-center justify-between sticky top-0 z-50 bg-base-300">
                        <h1 className="text-4xl font-bold">All Tasks</h1>
                        <SortDropdown
                            options={sortOptions}
                            sort={sort}
                            defaultState={defaultState}
                            onSortChange={setSort}
                        />
                    </div>

                    {isQuickAddOpen ? (
                        <div className="card card-xs h-18 overflow-hidden bg-base-200 shadow-sm">
                            <div className="flex min-h-0 flex-1 items-center px-4">
                                <input
                                    ref={quickAddInputRef}
                                    type="text"
                                    className="input h-auto min-h-0 w-full border-none bg-transparent p-0 leading-none shadow-none break-all
                                                focus:border-none focus:ring-0 focus:shadow-none focus:outline-none"
                                    placeholder="Add new task"
                                    maxLength={100}
                                    onClick={(e) => e.stopPropagation()}
                                    onKeyDown={(e) => {
                                        if (e.key === "Escape") {
                                            setIsQuickAddOpen(false);
                                            return;
                                        }

                                        if (e.key === "Enter") {
                                            const value = e.currentTarget.value.trim();
                                            if (!value) return;
                                            handleSubmit(value, e.shiftKey);
                                            setIsQuickAddOpen(false);
                                        }
                                    }}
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

                    <DragDropProvider onDragEnd={handleDragEnd}>
                        {sortedTasks.map((item, index) => (
                            <Sortable
                                key={item.clientId ?? item.id}
                                item={item}
                                index={index}
                            />
                        ))}
                    </DragDropProvider>

                    {/*<ul className="list">
                        {items.map((id, index) =>
                            <Sortable2 key={id} id={id} index={index} />
                        )}
                    </ul>*/}

                    <TaskCard>
                        <input
                        type="text"
                        className="input shadow-none p-0 leading-none border-none bg-transparent w-full break-all
                                    focus:outline-none focus:ring-0 focus:border-none focus:shadow-none"
                        placeholder="Add new task"
                        maxLength={100}
                        onClick={(e) => e.stopPropagation()}
                        onKeyDown={(e) => {
                            if (e.key === "Enter") {
                            const value = e.currentTarget.value.trim();
                            if (!value) return;
                            handleSubmit(value, e.shiftKey);
                            e.currentTarget.value = "";
                            }
                        }}
                        />
                    </TaskCard>
                </div>
            </div>
        </AnimatePresence>
    );
};

export default TaskList;
