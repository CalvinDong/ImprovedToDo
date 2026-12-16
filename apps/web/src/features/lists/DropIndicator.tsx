import type { DropZone } from "./model/listTree";

/**
 * Shows what dropping here does: a line where the item will go beside this one,
 * or an outline when it will go into it. Place it in a positioned element.
 */
export default function DropIndicator({ zone }: { zone: DropZone | null }) {
  if (!zone) return null;

  if (zone === "into") {
    return (
      <span
        aria-hidden="true"
        data-drop-zone="into"
        className="pointer-events-none absolute inset-0 rounded-md ring-2 ring-primary/60"
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      data-drop-zone={zone}
      className={`pointer-events-none absolute inset-x-2 h-0.5 rounded-full bg-primary ${
        zone === "before" ? "-top-0.5" : "-bottom-0.5"
      }`}
    />
  );
}
