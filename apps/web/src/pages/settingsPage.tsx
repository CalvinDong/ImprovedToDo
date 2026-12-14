import { useOutletContext } from "react-router-dom";
import Settings from "../features/settings/Settings";
import type { AppShellOutletContext } from "../features/tasks/model/taskTypes";

export default function SettingsPage() {
  const { setSelectedTaskId, setSelectedTaskPanelKey } =
    useOutletContext<AppShellOutletContext>();

  function closePanel() {
    setSelectedTaskId(null);
    setSelectedTaskPanelKey(null);
  }

  return (
    <div className="min-h-full w-full p-6" onMouseDown={closePanel}>
      <Settings />
    </div>
  );
}
