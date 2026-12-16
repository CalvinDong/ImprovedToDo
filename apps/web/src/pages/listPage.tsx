import { Link, useNavigate, useOutletContext, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import TaskList from "../features/tasks/components/TaskList/TaskList";
import ErrorPage from "../features/errors/ErrorPage";
import TaskListSkeleton from "../features/tasks/components/TaskListSkeleton";
import ListHeading from "../features/lists/ListHeading";
import { listsQueryOptions } from "../features/lists/listApi";
import {
  useDeleteListMutation,
  useDropMutation,
  useRenameListMutation,
} from "../features/lists/useListMutations";
import { buildTree, moveToEnd } from "../features/lists/model/listTree";
import { tasksQueryOptions } from "../features/tasks/api/taskQueries";
import type { AppShellOutletContext } from "../features/tasks/model/taskTypes";

/** One of the user's own lists, showing only the tasks in it. */
export default function ListPage() {
  const { listId = "" } = useParams();
  // Another list's page starts afresh, without the last one's menus or errors.
  return <ListPageContent key={listId} listId={listId} />;
}

function ListPageContent({ listId }: { listId: string }) {
  const navigate = useNavigate();
  const { setSelectedTaskId, setSelectedTaskPanelKey } =
    useOutletContext<AppShellOutletContext>();

  const { data: lists, isLoading, isLoadingError } = useQuery(listsQueryOptions);
  const folders = lists?.folders ?? [];
  const { data: tasks = [] } = useQuery(tasksQueryOptions("tasks"));
  const renameListMutation = useRenameListMutation();
  const deleteListMutation = useDeleteListMutation();
  const dropMutation = useDropMutation();

  const list = lists?.lists.find(({ id }) => id === listId);

  function closePanel() {
    setSelectedTaskId(null);
    setSelectedTaskPanelKey(null);
  }

  let content;
  if (isLoading) {
    content = <TaskListSkeleton title="" />;
  } else if (isLoadingError) {
    content = <div role="alert">Your lists could not be loaded.</div>;
  } else if (!list) {
    content = (
      <ErrorPage
        title="List not found"
        message="This list doesn't exist, or has been deleted."
        // The same choices as Page not found.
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
    );
  } else {
    content = (
        <TaskList
          list="tasks"
          todoListId={list.id}
          title={list.name}
          heading={
            <ListHeading
              list={list}
              taskCount={tasks.filter((task) => task.todoListId === list.id).length}
              error={
                deleteListMutation.isError
                  ? "The list could not be deleted. Please try again."
                  : dropMutation.isError
                    ? "The list could not be moved. Its previous place has been restored."
                    : renameListMutation.isError
                    ? "The list could not be renamed. Its previous name has been restored."
                    : undefined
              }
              folders={folders}
              onRename={(name) => renameListMutation.mutate({ listId: list.id, name })}
              onMove={(folderId) =>
                dropMutation.mutate(moveToEnd(buildTree(lists!), list.id, folderId))
              }
              onDelete={() =>
                deleteListMutation.mutate(list.id, {
                  onSuccess: () => {
                    closePanel();
                    navigate("/all-tasks");
                  },
                })
              }
            />
          }
        />
    );
  }

  return (
    <div className="min-h-full w-full p-6" onMouseDown={closePanel}>
      <div className="flex flex-col gap-3">
        <div onMouseDown={(e) => e.stopPropagation()}>{content}</div>
      </div>
    </div>
  );
}
