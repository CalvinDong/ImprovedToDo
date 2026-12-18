import { createPkcePair, randomString } from "./pkce";
import type { TokenResponse } from "./authTypes";
import { envConfig } from "../../shared/envValues";

const AUTH_SERVER = envConfig.AUTH_SERVER;
const CLIENT_ID = envConfig.CLIENT_ID;
const REDIRECT_URI = `${envConfig.SPA_SERVER}/auth/callback`;
const POST_LOGOUT_REDIRECT_URI = `${envConfig.SPA_SERVER}/logout-page`;

const SCOPES = "openid profile offline_access api";
/** A renewal left hanging would hold up every request waiting on it. */
const REFRESH_TIMEOUT_MS = 15_000;

const STORAGE_KEYS = {
  accessToken: "access_token",
  refreshToken: "refresh_token",
  idToken: "id_token",
  pkceVerifier: "pkce_code_verifier",
  oauthState: "oauth_state",
  returnTo: "return_to",
  signedOutAt: "signed_out_at",
} as const;

/** Sends the user to sign in, to come back to `returnTo` afterwards. */
export async function beginLogin(returnTo?: string): Promise<void> {
  const state = randomString(48);
  const { codeVerifier, codeChallenge, codeChallengeMethod } =
    await createPkcePair();

  sessionStorage.setItem(STORAGE_KEYS.pkceVerifier, codeVerifier);
  sessionStorage.setItem(STORAGE_KEYS.oauthState, state);
  if (returnTo) sessionStorage.setItem(STORAGE_KEYS.returnTo, returnTo);
  else sessionStorage.removeItem(STORAGE_KEYS.returnTo);

  const url = new URL(`${AUTH_SERVER}/connect/authorize`);
  url.searchParams.set("client_id", CLIENT_ID);
  url.searchParams.set("redirect_uri", REDIRECT_URI);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", SCOPES);
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", codeChallenge);
  url.searchParams.set("code_challenge_method", codeChallengeMethod);

  window.location.assign(url.toString());
}

export async function handleAuthCallback(search: string): Promise<TokenResponse> {
  const params = new URLSearchParams(search);

  const code = params.get("code");
  const returnedState = params.get("state");
  const storedState = sessionStorage.getItem(STORAGE_KEYS.oauthState);
  const codeVerifier = sessionStorage.getItem(STORAGE_KEYS.pkceVerifier);

  if (!code) {
    throw new Error("Missing authorization code.");
  }

  if (!returnedState || !storedState || returnedState !== storedState) {
    throw new Error("Invalid OAuth state.");
  }

  if (!codeVerifier) {
    throw new Error("Missing PKCE code verifier.");
  }

  const body = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: CLIENT_ID,
    code,
    redirect_uri: REDIRECT_URI,
    code_verifier: codeVerifier,
  });

  const response = await fetch(`${AUTH_SERVER}/connect/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Token exchange failed: ${text}`);
  }

  const data = (await response.json()) as TokenResponse;

  if (data.access_token) {
    localStorage.setItem(STORAGE_KEYS.accessToken, data.access_token);
  }

  if (data.refresh_token) {
    localStorage.setItem(STORAGE_KEYS.refreshToken, data.refresh_token);
  }

  if (data.id_token) {
    localStorage.setItem(STORAGE_KEYS.idToken, data.id_token);
  }

  sessionStorage.removeItem(STORAGE_KEYS.pkceVerifier);
  sessionStorage.removeItem(STORAGE_KEYS.oauthState);

  notifyTokenListeners();
  return data;
}

/**
 * The page to show after signing in, forgetting it. Only ever one of the app's
 * own, as the address it came from could have been a link from anyone.
 */
export function takeReturnPath(): string {
  const saved = sessionStorage.getItem(STORAGE_KEYS.returnTo);
  sessionStorage.removeItem(STORAGE_KEYS.returnTo);

  if (!saved?.startsWith("/")) return "/home";

  let url: URL;
  try {
    // Resolved as a browser would, which sees through backslashes, tabs and dots.
    url = new URL(saved, window.location.origin);
  } catch {
    // Not URL.canParse, which Safari 16 and Chrome before 120 don't have.
    return "/home";
  }
  const { origin, pathname, search, hash } = url;
  const isElsewhere = origin !== window.location.origin || pathname.startsWith("//");
  const isSigningInOrOut = /^\/(login|logout-page|auth\/callback)\/*$/i.test(pathname);

  return isElsewhere || isSigningInOrOut ? "/home" : pathname + search + hash;
}

const tokenListeners = new Set<() => void>();

/** Hears tokens change, in this tab or another. */
export function subscribeToTokens(listener: () => void) {
  tokenListeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    tokenListeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function notifyTokenListeners() {
  tokenListeners.forEach((listener) => listener());
}

let refreshing: Promise<string | null> | null = null;

/** Null means the session is over. Throws when it might not be, as when offline. */
export function refreshTokens(): Promise<string | null> {
  refreshing ??= requestNewTokens().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

async function requestNewTokens(): Promise<string | null> {
  const refreshToken = localStorage.getItem(STORAGE_KEYS.refreshToken);

  if (!refreshToken) {
    clearTokens();
    return null;
  }

  const body = new URLSearchParams({
    grant_type: "refresh_token",
    client_id: CLIENT_ID,
    refresh_token: refreshToken,
  });

  const response = await fetch(`${AUTH_SERVER}/connect/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
    signal: AbortSignal.timeout(REFRESH_TIMEOUT_MS),
  });

  // The session changed meanwhile, by a log out or another tab.
  if (localStorage.getItem(STORAGE_KEYS.refreshToken) !== refreshToken) {
    return getAccessToken();
  }

  if (response.status === 400 || response.status === 401) {
    clearTokens();
    return null;
  }

  if (!response.ok) {
    throw new Error(`Token refresh failed: ${response.status}`);
  }

  const data = (await response.json()) as TokenResponse;

  // Again, as reading the body waits too.
  if (localStorage.getItem(STORAGE_KEYS.refreshToken) !== refreshToken) {
    return getAccessToken();
  }

  if (data.access_token) {
    localStorage.setItem(STORAGE_KEYS.accessToken, data.access_token);
  }

  if (data.refresh_token) {
    localStorage.setItem(STORAGE_KEYS.refreshToken, data.refresh_token);
  }

  if (data.id_token) {
    localStorage.setItem(STORAGE_KEYS.idToken, data.id_token);
  }

  notifyTokenListeners();
  return data.access_token ?? null;
}

export function getAccessToken(): string | null {
  return localStorage.getItem(STORAGE_KEYS.accessToken);
}

export function isAuthenticated(): boolean {
  return !!getAccessToken();
}

export function clearTokens(): void {
  localStorage.removeItem(STORAGE_KEYS.accessToken);
  localStorage.removeItem(STORAGE_KEYS.refreshToken);
  localStorage.removeItem(STORAGE_KEYS.idToken);
  notifyTokenListeners();
}

/** Hears another tab log out, which is unlike a session running out. */
export function subscribeToSignOut(listener: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key === STORAGE_KEYS.signedOutAt && event.newValue) listener();
  }

  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}

/**
 * Ends the session on the server. The login cookie would do it too, but it goes
 * when the browser closes and the tokens don't.
 */
function revokeSession(refreshToken: string) {
  fetch(`${AUTH_SERVER}/connect/revoke`, {
    method: "POST",
    // Outlives leaving the page.
    keepalive: true,
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      client_id: CLIENT_ID,
      token: refreshToken,
      token_type_hint: "refresh_token",
    }).toString(),
  }).catch(() => {
    // Offline, say. Logging out here mustn't wait on it, or fail with it.
  });
}

export function logout(): void {
  const refreshToken = localStorage.getItem(STORAGE_KEYS.refreshToken);
  if (refreshToken) revokeSession(refreshToken);

  clearTokens();
  localStorage.setItem(STORAGE_KEYS.signedOutAt, String(Date.now()));

  const url = new URL(`${AUTH_SERVER}/connect/logout`);
  url.searchParams.set(
    "post_logout_redirect_uri",
    POST_LOGOUT_REDIRECT_URI
  );

  window.location.assign(url.toString());
}