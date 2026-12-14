import { useOutletContext } from "react-router-dom";
import WeekPlan from "../features/tasks/components/WeekPlan/WeekPlan";
import type { AppShellOutletContext } from "../features/tasks/model/taskTypes";

export default function WeekPage() {
  const { setSelectedTaskId, setSelectedTaskPanelKey } =
    useOutletContext<AppShellOutletContext>();

  function closePanel() {
    setSelectedTaskId(null);
    setSelectedTaskPanelKey(null);
  }

  return (
    <div
      className="min-h-full w-full p-6"
      onMouseDown={() => {
        closePanel();
      }}
    >
      <div className="flex flex-col gap-3">
        <div onMouseDown={(e) => e.stopPropagation()}>
            <WeekPlan list="tasks" />
        </div>
      </div>
    </div>
  );
}
