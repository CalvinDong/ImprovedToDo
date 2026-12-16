import { Link, useNavigate, useOutletContext } from "react-router-dom";
import ErrorPage from "../features/errors/ErrorPage";
import type { AppShellOutletContext } from "../features/tasks/model/taskTypes";

/** For an address that matches no page. Shown in the app, beside the navigation panel. */
export default function NotFoundPage() {
  const navigate = useNavigate();
  const { setSelectedTaskId, setSelectedTaskPanelKey } =
    useOutletContext<AppShellOutletContext>();

  function closePanel() {
    setSelectedTaskId(null);
    setSelectedTaskPanelKey(null);
  }

  return (
    <div className="min-h-full w-full p-6" onMouseDown={closePanel}>
      <ErrorPage
        code="404"
        title="Page not found"
        message="There's no page at this address. It may have moved, or the link may be wrong."
        actions={
          <>
            <Link to="/the-week" className="btn btn-primary btn-sm">
              Go to The Week
            </Link>
            <button type="button" className="btn btn-sm" onClick={() => navigate(-1)}>
              Go back
            </button>
          </>
        }
      />
    </div>
  );
}
