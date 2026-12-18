import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "./authContext";

export default function AuthRoute() {
  const { isAuthenticated, isLoggingOut } = useAuth();
  const location = useLocation();

  if (!isAuthenticated && !isLoggingOut) {
    const from = location.pathname + location.search + location.hash;
    return <Navigate to="/login" replace state={{ from }} />;
  }

  return <Outlet />;
}