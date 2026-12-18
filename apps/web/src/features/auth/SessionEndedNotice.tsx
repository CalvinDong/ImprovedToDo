import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation } from "react-router-dom";
import { useAuth } from "./authContext";

/**
 * Shown over the page, which stays up, when the session can't be renewed. A
 * page with nothing on it yet goes straight to signing in.
 */
export default function SessionEndedNotice() {
  const { hasSessionEnded, login } = useAuth();
  const { pathname, search, hash } = useLocation();
  const queryClient = useQueryClient();
  const hadEnded = useRef(false);

  // Signing in from another tab brings this one back, so it needs fresh data.
  useEffect(() => {
    if (hadEnded.current && !hasSessionEnded) void queryClient.invalidateQueries();
    hadEnded.current = hasSessionEnded;
  }, [hasSessionEnded, queryClient]);

  // As on opening the app a day later, when no data has loaded to lose.
  const hasNothingToLose =
    hasSessionEnded && queryClient.getQueryCache().getAll().every((query) => query.state.data === undefined);

  useEffect(() => {
    if (hasNothingToLose) void login(pathname + search + hash);
  }, [hasNothingToLose, login, pathname, search, hash]);

  if (!hasSessionEnded || hasNothingToLose) return null;

  return (
    <div role="alert" className="alert alert-warning fixed bottom-4 left-1/2 z-50 -translate-x-1/2 shadow-lg">
      <span>Your session has ended. Sign in again to keep making changes.</span>
      <button type="button" className="btn btn-sm" onClick={() => void login(pathname + search + hash)}>
        Sign in
      </button>
    </div>
  );
}
