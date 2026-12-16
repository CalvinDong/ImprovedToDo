import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { motion } from "framer-motion";
import { useCompleteTaskMutation } from "../../hooks/useCompleteTaskMutation.ts";
import { useQuery } from "@tanstack/react-query";
import { tasksQueryOptions } from "../../api/taskQueries.ts";
import { listsQueryOptions } from "../../../lists/listApi.ts";
import { buildTree } from "../../../lists/model/listTree.ts";
import { useUpdateTaskMutation } from "../../hooks/useUpdateTaskMutation.ts";
import { useDeleteTaskMutation } from "../../hooks/useDeleteTaskMutation.ts";
import { usePlanTask } from "../../hooks/usePlanTask.ts";
import { useToday } from "../../hooks/useToday.ts";
import { getDueDate, getTaskPlan } from "../../model/taskPlan.ts";
import { useAutoResizeTextarea } from "../../hooks/useAutoResizeTextArea.ts";
import { useScrollEdges } from "../../hooks/useScrollEdges.ts";

import type { UpdateTaskRequest } from "@todo/contracts";

import Checkbox from "../../components/TaskCheckbox.tsx";
import TaskPlanControl from "../../components/TaskPlanControl.tsx";
import DueDateLabel from "../../components/DueDateLabel.tsx";
import DueDatePicker from "../../components/DueDatePicker.tsx";
import SubtaskList from "../../components/SubtaskList.tsx";
import ScrollFade from "../../components/ScrollFade.tsx";

interface Props {
  selectedTaskId: string;
  list: string;
  onClose: () => void;
}

export default function SelectedTaskPanel({
  selectedTaskId,
  list,
  onClose,
}: Props) {
    const completeTaskMutation = useCompleteTaskMutation(list);
    const updateTaskMutation = useUpdateTaskMutation(list);
    const deleteTaskMutation = useDeleteTaskMutation(list);
    const today = useToday();
    const { planTask, setDueDate, isError: isPlanError } = usePlanTask(list, today);

    const { data: tasks = [] } = useQuery(tasksQueryOptions(list));
    const { data: listsData } = useQuery(listsQueryOptions);
    // In the order the navigation panel shows them, grouped by folder.
    const listTree = listsData ? buildTree(listsData) : [];

    const selectedTask = tasks.find((task) => task.id === selectedTaskId) ?? null;

    const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
    const { isMoreBelow } = useScrollEdges(scroller);

    const [title, setTitle] = useState("");
    const [description, setDescription] = useState("");

    const titleRef = useRef<HTMLTextAreaElement | null>(null);
    const containerRef = useRef<HTMLDivElement | null>(null);
    const descriptionRef = useRef<HTMLTextAreaElement | null>(null);

    useAutoResizeTextarea({
        textareaRef: titleRef,
        containerRef,
        value: title,
    });

    useAutoResizeTextarea({
        textareaRef: descriptionRef,
        value: description,
    });

    useEffect(() => {
        if (selectedTask) {
            setTitle(selectedTask.title);
            setDescription(selectedTask.description ?? "");
        }
    }, [selectedTask?.id, selectedTask?.title, selectedTask?.description]);

    if (!selectedTask) return null;

    const plan = getTaskPlan(selectedTask, today);
    const isBeingCreated = selectedTask.id === selectedTask.clientId;

    const saveTaskEdits = () => {
        if (!selectedTask) return;

        const trimmedTitle = title.trim();
        const trimmedDescription = description.trim();

        const originalTitle = selectedTask.title;
        const originalDescription = selectedTask.description ?? "";

        if (!trimmedTitle) {
            setTitle(originalTitle);
            return;
        }

        const updatedFields: Partial<UpdateTaskRequest> = {};

        if (trimmedTitle !== originalTitle) {
            updatedFields.title = trimmedTitle;
        }

        if (trimmedDescription !== originalDescription) {
            updatedFields.description = trimmedDescription;
        }

        if (Object.keys(updatedFields).length === 0) {
            return;
        }

        updateTaskMutation.mutate({
            taskId: selectedTask.id,
            data: updatedFields,
        });
    };

    const getDaysBetween = (date1: Date, date2: Date) => {
        const d1 = new Date(date1);
        const d2 = new Date(date2);

        d1.setHours(0, 0, 0, 0);
        d2.setHours(0, 0, 0, 0);

        const diffMs = Math.abs(d2.getTime() - d1.getTime());
        return Math.floor(diffMs / (1000 * 60 * 60 * 24));
    };

    const convertDate = (utcDate: string) => {
        console.log(utcDate)
        if (utcDate == "0001-01-01T00:00:00+00:00"){
            return "--"
        }

        const localDate = new Date(utcDate);

        const dayString = localDate.toLocaleDateString("en-AU");
        const time = localDate.toLocaleTimeString("en-AU");

        //let displayDay = dayString === today ? "Today" : dayString;

        const diffDate = getDaysBetween(localDate, new Date());

        let displayDay;
        switch(true) {
            case(diffDate == 0):
                displayDay = "Today";
                break;
            case(diffDate == 1):
                displayDay = "Yesterday";
                break;
            case (diffDate >= 2 && diffDate <= 7):
                displayDay = `${diffDate} days ago`
                break;
            default:
                displayDay = dayString;
        } 

        return `${displayDay} at ${time}`;
    }   

    return (
        // The panel scrolls on its own, so that it knows when there is more below.
        <div
            ref={setScroller}
            role="region"
            aria-label="Task details"
            className="h-full overflow-y-auto"
        >
        {/* At least the panel's height, so the footer sits at the bottom of a short
            task, and taller when the notes are long. */}
        <div className="flex flex-col justify-between min-h-full p-4">
            <div>
                <div className="mb-4 flex justify-between min-w-0">
                    <motion.div 
                        initial={{ x: "2rem", opacity: 0 }}
                        animate={{ x: "0rem", opacity: 1 }}
                        exit={{ x: "2rem", opacity: 0 }}
                        transition={{ duration: 0.25 }}
                        className="flex gap-4 items-center w-full min-w-0" ref={containerRef}
                    >
                        <Checkbox
                            checked={selectedTask.completed ?? false}
                            onChange={(checked) => {
                            completeTaskMutation.mutate({
                                id: selectedTask.id,
                                completed: { completed: checked },
                            });
                            }}
                        />
                        
                        <textarea
                            ref={titleRef}
                            rows={1}
                            value={title}
                            maxLength={100}
                            onChange={(e) => setTitle(e.target.value)}
                            onBlur={saveTaskEdits}
                            onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                e.currentTarget.blur();
                                }

                                if (e.key === "Escape") {
                                setTitle(selectedTask.title);
                                setDescription(selectedTask.description ?? "");
                                e.currentTarget.blur();
                                }
                            }}
                            className={`text-xl font-semibold wrap-break-word min-w-0 resize-none overflow-hidden bg-transparent w-full leading-tight p-0 border-0 outline-none shadow-none
                                ${selectedTask.completed ? "text-base-content/50 line-through" : ""}`
                            }
                            />
                    </motion.div>

                    <button className="btn btn-sm btn-ghost" onClick={onClose}>
                    ✕
                    </button>
                </div>

                <motion.div 
                    initial={{ x: "2rem", opacity: 0 }}
                    animate={{ x: "0rem", opacity: 1 }}
                    exit={{ x: "2rem", opacity: 0 }}
                    transition={{ duration: 0.25 }}
                    className="divider">
                </motion.div>

                <motion.div
                    initial={{ x: "2rem", opacity: 0 }}
                    animate={{ x: "0rem", opacity: 1 }}
                    exit={{ x: "2rem", opacity: 0 }}
                    transition={{ duration: 0.25 }}
                    className="w-full"
                >
                    <TaskPlanControl
                        plan={plan}
                        disabled={isBeingCreated}
                        onChange={(newPlan) => planTask(selectedTask.id, newPlan)}
                    />
                </motion.div>

                <motion.div
                    initial={{ x: "2rem", opacity: 0 }}
                    animate={{ x: "0rem", opacity: 1 }}
                    exit={{ x: "2rem", opacity: 0 }}
                    transition={{ duration: 0.25 }}
                    className="divider"
                >
                </motion.div>

                <motion.div
                    initial={{ x: "2rem", opacity: 0 }}
                    animate={{ x: "0rem", opacity: 1 }}
                    exit={{ x: "2rem", opacity: 0 }}
                    transition={{ duration: 0.25 }}
                    className="flex flex-col items-start gap-2"
                >
                    <DueDatePicker
                        value={selectedTask.dueDate ?? null}
                        min={today}
                        // A lapsed plan still makes the task overdue, so it can be cleared too.
                        canClear={
                            !!selectedTask.dueDate ||
                            (plan === "none" && getDueDate(selectedTask, today) !== null)
                        }
                        disabled={isBeingCreated}
                        onChange={(dueDate) => setDueDate(selectedTask, dueDate)}
                    />
                    <DueDateLabel task={selectedTask} today={today} />
                    {isPlanError && (
                        <p role="alert" className="text-sm text-error">
                            The change could not be saved. Please try again.
                        </p>
                    )}
                </motion.div>

                <motion.div
                    initial={{ x: "2rem", opacity: 0 }}
                    animate={{ x: "0rem", opacity: 1 }}
                    exit={{ x: "2rem", opacity: 0 }}
                    transition={{ duration: 0.25 }}
                    className="divider"
                >
                </motion.div>

                <motion.div
                    initial={{ x: "2rem", opacity: 0 }}
                    animate={{ x: "0rem", opacity: 1 }}
                    exit={{ x: "2rem", opacity: 0 }}
                    transition={{ duration: 0.25 }}
                    className="flex items-center gap-3"
                >
                    <label htmlFor="task-list" className="text-sm text-base-content/70">
                        List
                    </label>
                    <select
                        id="task-list"
                        className="select select-sm w-full min-w-0"
                        value={selectedTask.todoListId ?? ""}
                        disabled={isBeingCreated}
                        onChange={(e) =>
                            updateTaskMutation.mutate({
                                taskId: selectedTask.id,
                                data: { todoListIdSet: true, todoListId: e.target.value || null },
                            })
                        }
                    >
                        <option value="">No list</option>
                        {listTree.map((item) =>
                            item.kind === "folder" ? (
                                <optgroup key={item.folder.id} label={item.folder.name}>
                                    {item.lists.map((option) => (
                                        <option key={option.id} value={option.id}>
                                            {option.name}
                                        </option>
                                    ))}
                                </optgroup>
                            ) : (
                                <option key={item.list.id} value={item.list.id}>
                                    {item.list.name}
                                </option>
                            )
                        )}
                    </select>
                </motion.div>
                {updateTaskMutation.isError && (
                    <p role="alert" className="mt-2 text-sm text-error">
                        The change could not be saved. Please try again.
                    </p>
                )}

                <motion.div
                    initial={{ x: "2rem", opacity: 0 }}
                    animate={{ x: "0rem", opacity: 1 }}
                    exit={{ x: "2rem", opacity: 0 }}
                    transition={{ duration: 0.25 }}
                    className="divider"
                >
                </motion.div>

                <motion.div
                    initial={{ x: "2rem", opacity: 0 }}
                    animate={{ x: "0rem", opacity: 1 }}
                    exit={{ x: "2rem", opacity: 0 }}
                    transition={{ duration: 0.25 }}
                >
                    <SubtaskList
                        list={list}
                        task={selectedTask}
                        today={today}
                        disabled={isBeingCreated}
                    />
                </motion.div>

                <motion.div
                    initial={{ x: "2rem", opacity: 0 }}
                    animate={{ x: "0rem", opacity: 1 }}
                    exit={{ x: "2rem", opacity: 0 }}
                    transition={{ duration: 0.25 }}
                    className="divider"
                >
                </motion.div>

                <motion.div 
                    initial={{ x: "2rem", opacity: 0 }}
                    animate={{ x: "0rem", opacity: 1 }}
                    exit={{ x: "2rem", opacity: 0 }}
                    transition={{ duration: 0.25 }}
                    className="text-sm bg-transparent"
                >
                    <textarea
                        className={`font-normal resize-none overflow-hidden whitespace-pre-wrap wrap-break-words outline-none bg-transparent w-full  
                                    ${selectedTask.completed ? "text-base-content/50" : ""}`
                                }
                        ref={descriptionRef}
                        placeholder="Add notes here"
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        onBlur={saveTaskEdits}
                        onKeyDown={(e) => {

                            if (e.key === "Enter" && !e.shiftKey) {
                                e.preventDefault();       
                                saveTaskEdits();           
                                e.currentTarget.blur();    
                            }

                            if (e.key === "Escape") {
                            setTitle(selectedTask.title);
                            setDescription(selectedTask.description ?? "");
                            e.currentTarget.blur();
                            }
                        }}
                        />
                </motion.div>
            </div>


            {/* Stays at the bottom of the panel while there is more above it to
                scroll to, and settles after the notes once scrolled to the end. */}
            <div className="sticky bottom-0 -mx-4 -mb-4 bg-base-200 px-4 pt-2 pb-4">
                {/* The notes fade and blur into the footer while they carry on below it. */}
                <ScrollFade edge="bottom" visible={isMoreBelow} background="base-200" />
                {isMoreBelow && (
                    <button
                        type="button"
                        className="btn btn-xs absolute bottom-full left-1/2 mb-2 -translate-x-1/2 gap-1 rounded-full border-base-300 bg-base-300 shadow-sm"
                        aria-label="Scroll to the end of the task"
                        onClick={() =>
                            scroller?.scrollTo({ top: scroller.scrollHeight, behavior: "smooth" })
                        }
                    >
                        More
                        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="size-3" aria-hidden="true">
                            <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
                        </svg>
                    </button>
                )}
                <div className="flex justify-between items-center">
                    <div>
                        <p className="text-xs text-base-content/50">Created: {convertDate(selectedTask.createdAtUtc)}</p>
                        <p className="text-xs text-base-content/50">Last Edited: {convertDate(selectedTask.updatedAtUtc)}</p>
                    </div>
                    <div>
                        <button className="btn btn-sm btn-neutral-content" 
                            onClick={() =>{ 
                                const taskId = selectedTask.id
                                flushSync(() => {
                                    onClose();
                                });
                                deleteTaskMutation.mutate(taskId);
                            }}
                            >
                            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="size-4">
                                <path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
                            </svg>
                        </button>
                    </div>
                </div>
            </div>
        </div>
        </div>
    );
}
