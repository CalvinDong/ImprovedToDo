import { isRouteErrorResponse, useRouteError } from "react-router-dom";
import ErrorPage from "../features/errors/ErrorPage";

/** What a page that failed to show threw, for development builds only. */
function describe(error: unknown) {
  if (!import.meta.env.DEV) return undefined;
  if (error instanceof Error) return error.stack ?? `${error.name}: ${error.message}`;
  return String(error);
}

/**
 * Shown when a page fails while showing. On its own, without the navigation
 * panel, as that may be what failed.
 */
export default function RouteErrorPage() {
  const error = useRouteError();
  const isNotFound = isRouteErrorResponse(error) && error.status === 404;

  return (
    <div className="min-h-screen w-full bg-base-300 p-6">
      {isNotFound ? (
        <ErrorPage
          code="404"
          title="Page not found"
          message="There's no page at this address. It may have moved, or the link may be wrong."
          actions={
            <a href="/the-week" className="btn btn-primary btn-sm">
              Go to The Week
            </a>
          }
        />
      ) : (
        <ErrorPage
          title="Something went wrong"
          message="This page ran into a problem and couldn't be shown. Trying again often helps."
          actions={
            <>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => window.location.reload()}
              >
                Try again
              </button>
              {/* A full load, in case what failed is still in memory. */}
              <a href="/the-week" className="btn btn-sm">
                Go to The Week
              </a>
            </>
          }
          details={describe(error)}
        />
      )}
    </div>
  );
}
