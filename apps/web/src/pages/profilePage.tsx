import { useOutletContext } from "react-router-dom";
import Profile from "../features/profile/Profile";
import type { AppShellOutletContext } from "../features/tasks/model/taskTypes";

export default function ProfilePage() {
  const { setSelectedTaskId, setSelectedTaskPanelKey } =
    useOutletContext<AppShellOutletContext>();

  function closePanel() {
    setSelectedTaskId(null);
    setSelectedTaskPanelKey(null);
  }

  return (
    <div className="min-h-full w-full p-6" onMouseDown={closePanel}>
      <Profile />
    </div>
  );
}
