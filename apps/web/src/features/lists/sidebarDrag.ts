import { createContext, useCallback, useContext } from "react";
import { KeyboardSensor, PointerSensor, useDraggable, useDroppable } from "@dnd-kit/react";
import type { DropZone } from "./model/listTree";

/** The item being dragged over, and which part of it. */
export type DropIntent = { targetId: string; zone: DropZone } | null;

export const DropIntentContext = createContext<DropIntent>(null);

// The items are themselves links and buttons. By default a drag can't start on
// anything inside one, such as an item's name or icon, so it is only refused
// when what is pressed belongs to some other control.
const INTERACTIVE = "input, select, textarea, button, a[href], [contenteditable]:not([contenteditable='false'])";

/** Whether pressing on target should not start dragging the item element. */
export function pressesAnotherControl(target: EventTarget | null, element: Element | undefined) {
  if (!(target instanceof Element)) return false;
  const control = target.closest(INTERACTIVE);
  return control !== null && control !== element;
}

// Space picks an item up and puts it down, so that Enter still opens a list or
// a folder rather than starting a drag.
const SENSORS = [
  PointerSensor.configure({
    preventActivation: (event, source) => pressesAnotherControl(event.target, source.element),
  }),
  KeyboardSensor.configure({
    keyboardCodes: {
      start: ["Space"],
      cancel: ["Escape"],
      end: ["Space", "Enter"],
      up: ["ArrowUp"],
      down: ["ArrowDown"],
      left: ["ArrowLeft"],
      right: ["ArrowRight"],
    },
  }),
];

/**
 * Makes an item in the navigation panel something to drag and to drop on.
 *
 * @param folderId The folder a list is in, which can't be dropped on its own lists
 */
export function useTreeItemDrag(id: string, kind: "list" | "folder", folderId: string | null = null) {
  const { ref: dragRef, isDragSource } = useDraggable({ id, type: kind, sensors: SENSORS });
  const { ref: dropRef } = useDroppable({
    id,
    type: kind,
    accept: (source) => source.id !== id && source.id !== folderId,
  });
  const intent = useContext(DropIntentContext);

  const ref = useCallback(
    (element: Element | null) => {
      dragRef(element);
      dropRef(element);
    },
    [dragRef, dropRef]
  );

  return { ref, isDragSource, zone: intent?.targetId === id ? intent.zone : null };
}

/**
 * Makes the end of a place something to drop on, though not to drag.
 *
 * @param id END_OF_TOP_LEVEL, or endOfFolder for a folder's end
 * @param acceptsFolders False at a folder's end, as folders can't go in folders
 */
export function useEndDrop(id: string, acceptsFolders: boolean) {
  const { ref } = useDroppable({
    id,
    accept: (source) => acceptsFolders || source.type !== "folder",
  });
  const intent = useContext(DropIntentContext);
  return { ref, isTarget: intent?.targetId === id };
}
