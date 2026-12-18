import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "../features/auth/authContext";

export default function LoginPage() {
  const { login } = useAuth();
  const { state } = useLocation();
  const from = typeof state?.from === "string" ? state.from : undefined;

  useEffect(() => {
    void login(from);
  }, [login, from]);

  return(
    <div className="flex items-center justify-center h-screen">
      <div className="loading loading-ring loading-xl"></div>
    </div>
  );
}