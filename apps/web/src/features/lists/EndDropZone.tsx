import type { ReactNode } from "react";
import DropIndicator from "./DropIndicator";
import { useEndDrop } from "./sidebarDrag";

interface Props {
  /** END_OF_TOP_LEVEL, or endOfFolder for a folder's end */
  id: string;
  acceptsFolders: boolean;
  className?: string;
  children: ReactNode;
}

/**
 * The end of a place in the navigation panel, which a list (or at the top level,
 * a folder) can be dropped on to go last there. Its line shows above what it
 * holds, where the item will go.
 */
export default function EndDropZone({ id, acceptsFolders, className = "", children }: Props) {
  const { ref, isTarget } = useEndDrop(id, acceptsFolders);

  return (
    <div ref={ref} className={`relative ${className}`}>
      <DropIndicator zone={isTarget ? "before" : null} />
      {children}
    </div>
  );
}
