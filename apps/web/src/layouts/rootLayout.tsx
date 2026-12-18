import { useEffect, useRef, useState } from "react";
import { Outlet } from "react-router-dom";
import { motion } from "framer-motion";
import { useAuth } from "../features/auth/authContext";
import SelectedTaskPanel from "../features/tasks/components/SelectedTaskPanel/SelectedTaskPanel";
import SessionEndedNotice from "../features/auth/SessionEndedNotice";
import SidebarLists from "../features/lists/SidebarLists";
import TodayDate from "./TodayDate";
import { SidebarButton, SidebarLink } from "./SidebarLink";
import type { AppShellOutletContext } from "../features/tasks/model/taskTypes";

function pxToRem(px: number) {
  const rootFontSize = parseFloat(
    getComputedStyle(document.documentElement).fontSize
  );
  return px / rootFontSize;
}


export default function AppShellLayout() {
  const [leftWidth, setLeftWidth] = useState(280);
  const [rightWidth, setRightWidth] = useState(360);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [selectedTaskPanelKey, setSelectedTaskPanelKey] = useState<string | null>(null);

  const { logout } = useAuth();

  const draggingRef = useRef<null | "left" | "right">(null);

  const rightOpen = !!selectedTaskId;

  // Drag logic (still px-based)
  useEffect(() => {
    function onMouseMove(e: MouseEvent) {
      if (draggingRef.current === "left") {
        setLeftWidth(Math.max(200, Math.min(500, e.clientX)));
      }

      if (draggingRef.current === "right") {
        const next = window.innerWidth - e.clientX;
        setRightWidth(Math.max(280, Math.min(600, next)));
      }
    }

    function onMouseUp() {
      draggingRef.current = null;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    }

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);

    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, []);

  function closePanel(){
    setSelectedTaskId(null)
    setSelectedTaskPanelKey(null);
  }

  function startDragging(side: "left" | "right") {
    draggingRef.current = side;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  }

  const templateColumns = `
    ${pxToRem(leftWidth)}rem 
    0.375rem 
    1fr 
    0.375rem 
    ${rightOpen ? `${pxToRem(rightWidth)}rem` : "0rem"}
  `;

  return(
    <motion.div
      layout
      transition={{ type: "spring", stiffness: 320, damping: 32 }}
      // The one row is the screen's height, so each column scrolls on its own
      // rather than a tall one stretching them all.
      className="grid h-screen grid-rows-[minmax(0,1fr)] overflow-hidden bg-base-200"
      style={{ gridTemplateColumns: templateColumns }}
    >
      <SessionEndedNotice />
      {/* LEFT PANEL */}
      <aside className="min-w-0 overflow-y-auto border-base-300 bg-base-100 p-4" onMouseDown={closePanel}>
        {/* At least the panel's height, so Settings and Log out sit at its bottom. */}
        <div className="flex min-h-full flex-col">
          <TodayDate />
          <nav aria-label="Pages" className="flex flex-col gap-1" onMouseDown={(e) => e.stopPropagation()}>
            <SidebarLink to="/profile" icon="userCircle" label="Profile" />
            <SidebarLink to="/the-week" icon="calendarDays" label="The Week" />
            <SidebarLink to="/all-tasks" icon="rectangleStack" label="All Tasks" />
          </nav>

          <div className="divider my-1.5"></div>

          <div onMouseDown={(e) => e.stopPropagation()}>
            <SidebarLists />
          </div>

          <nav
            aria-label="Account"
            className="mt-auto flex flex-col gap-1 pt-4"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <SidebarLink to="/settings" icon="cog" label="Settings" />
            <SidebarButton icon="arrowRightStartOnRectangle" label="Log out" onClick={logout} />
          </nav>
        </div>
      </aside>

      {/* LEFT RESIZER */}
      <div
        className="cursor-col-resize border-none box-shadow-xl bg-base-300 hover:bg-primary transition-colors"
        onMouseDown={() => startDragging("left")}
      />

      {/* MAIN PANEL */}
      <motion.main 
        className="min-w-0 overflow-auto bg-base-300" 
        layout="position"
        transition={{ type: "spring", stiffness: 320, damping: 32 }} 
      >
        <Outlet context={{ selectedTaskId, setSelectedTaskId, selectedTaskPanelKey, setSelectedTaskPanelKey } satisfies AppShellOutletContext}  />
      </motion.main>

      {/* RIGHT RESIZER */}
      <motion.div
        className={`cursor-col-resize transition-colors ${
          rightOpen ? "bg-base-300 hover:bg-primary" : "bg-transparent"
        }`}
        onMouseDown={() => {
          if (rightOpen) startDragging("right");
        }}
        layout
        transition={{ duration: 0.25 }}
      />

      {/* RIGHT PANEL */}
      <motion.aside
        layout
        // The task panel scrolls itself, to keep its footer in reach.
        className="relative min-w-0 overflow-hidden border-l border-base-300 bg-base-200 p-3"
        transition={{ duration: 0.25 }}
      >
       
          {/*<PanelEdgeOverlay rightWidth={`${pxToRem(rightWidth -13)}rem`}/>*/}
          {rightOpen && selectedTaskId && selectedTaskPanelKey && (
            <SelectedTaskPanel 
              key={selectedTaskPanelKey} 
              selectedTaskId={selectedTaskId} 
              list={"tasks"} 
              onClose={() => {
                closePanel()
              }}/>
          )}
      </motion.aside>
    </motion.div>
  );
}
