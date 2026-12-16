import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation } from "react-router-dom";
import { useAuth } from "./authContext";

/** Shown over the page, which stays up, when the session can't be renewed. */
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

  if (!hasSessionEnded) return null;

  return (
    <div role="alert" className="alert alert-warning fixed bottom-4 left-1/2 z-50 -translate-x-1/2 shadow-lg">
      <span>Your session has ended. Sign in again to keep making changes.</span>
      <button type="button" className="btn btn-sm" onClick={() => void login(pathname + search + hash)}>
        Sign in
      </button>
    </div>
  );
}
