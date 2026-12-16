import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  beginLogin,
  clearTokens,
  getAccessToken,
  isAuthenticated as hasAuth,
  logout as authLogout,
  refreshTokens,
  subscribeToSignOut,
  subscribeToTokens,
} from "./authService";
import type { AuthContextValue } from "./authTypes";

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

interface AuthProviderProps {
  children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [accessToken, setAccessToken] = useState<string | null>(() => getAccessToken());
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => hasAuth());
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const hasTokens = useSyncExternalStore(subscribeToTokens, hasAuth);
  // Pages stay up when a session ends under them, so that nothing on screen is lost.
  const hasSessionEnded = isAuthenticated && !hasTokens && !isLoggingOut;

  // A full load, so that none of the user's tasks are left on screen or in memory.
  useEffect(() => subscribeToSignOut(() => window.location.replace("/")), []);

  async function login(returnTo?: string): Promise<void> {
    await beginLogin(returnTo);
  }

  async function refreshAccessToken(): Promise<string | null> {
    const token = await refreshTokens();
    setAccessToken(token);
    setIsAuthenticated(!!token);
    return token;
  }

  function syncFromStorage(): void {
    const token = getAccessToken();
    setAccessToken(token);
    setIsAuthenticated(!!token);
  }

  function clearSession(): void {
    clearTokens();
    setAccessToken(null);
    setIsAuthenticated(false);
    setIsLoggingOut(false)
  }

  function logout(): void {
    setIsLoggingOut(true);
    authLogout();
  }

  const value = useMemo<AuthContextValue>(
    () => ({
      accessToken,
      isAuthenticated,
      isLoggingOut,
      hasSessionEnded,
      login,
      logout,
      refreshAccessToken,
      syncFromStorage,
      clearSession,
    }),
    [accessToken, isAuthenticated, isLoggingOut, hasSessionEnded]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }

  return context;
}