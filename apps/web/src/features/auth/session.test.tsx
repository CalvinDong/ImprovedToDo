import { focusManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { StrictMode } from "react";
import { RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FakeTaskServer,
  setUpTaskPages,
  tearDownTaskPages,
} from "../tasks/components/testUtils";
// After testUtils, which defines what jsdom lacks for the pages the router loads.
import { router } from "../../router";
import { AuthProvider } from "./authContext";

// A session renews itself unseen. When it can't, for now or for good, what is
// on screen stays. Only the server turning the refresh token down ends a
// session, and signing in again returns to the page the user was on.

const START = new Date(2026, 11, 16, 10);
const API = "https://api.test";

let server: FakeTaskServer;
let user: UserEvent;
/** The access tokens the API accepts. */
let accepted: Set<string>;
/** How the token endpoint answers. */
let answerToken: (body: URLSearchParams, init: RequestInit) => Promise<Response>;
let tokenRequests: URLSearchParams[];
/** What Log out sent to the API, and how the API answers it. */
let revocations: RequestInit[];
let answerRevocation: () => Promise<Response>;
/** Lets a test hold back the API's answers. */
let beforeAnswer: (url: string) => Promise<void>;

const newTokens = async () => {
  accepted.add("new-access");
  return Response.json({ access_token: "new-access", refresh_token: "new-refresh" });
};
const tokenRejected = async () => Response.json({ error: "invalid_grant" }, { status: 400 });

function deferred() {
  let resolve = () => {};
  const promise = new Promise<void>((done) => (resolve = done));
  return { promise, resolve };
}

async function openApp(path: string, state?: unknown) {
  await router.navigate(path, { state });
  // Without retries, so that a failure shows at once rather than 7 seconds on.
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <StrictMode>
      <QueryClientProvider client={client}>
        <AuthProvider>
          <RouterProvider router={router} />
        </AuthProvider>
      </QueryClientProvider>
    </StrictMode>
  );
  return client;
}

/** Back to the tab after long enough away for everything, even the profile, to be stale. */
async function returnToTab() {
  vi.setSystemTime(new Date(Date.now() + 6 * 60 * 1000));
  await act(async () => {
    focusManager.setFocused(false);
    focusManager.setFocused(true);
  });
}

async function settled(client: QueryClient) {
  await waitFor(() => expect(client.isFetching()).toBe(0));
  // Lets React show the result.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

/** A change made to storage by another tab. */
async function inAnotherTab(key: string, value: string | null) {
  await act(async () => {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    window.dispatchEvent(new StorageEvent("storage", { key, newValue: value }));
  });
}

function watchNavigation() {
  const assign = vi.fn<(url: string) => void>();
  const replace = vi.fn<(url: string) => void>();
  vi.stubGlobal("location", {
    href: window.location.href,
    origin: window.location.origin,
    assign,
    replace,
  });
  return { assign, replace };
}

const task = (title = "Pay rent") => screen.queryByText(title, { selector: "p.card-title" });
const findTask = (title = "Pay rent") => screen.findByText(title, { selector: "p.card-title" });
const notice = () => screen.queryByText(/session has ended/i);

beforeEach(() => {
  server = new FakeTaskServer();
  user = setUpTaskPages(server, START);
  localStorage.setItem("refresh_token", "old-refresh");

  accepted = new Set(["test-token"]);
  tokenRequests = [];
  revocations = [];
  answerRevocation = async () => new Response(null, { status: 200 });
  answerToken = newTokens;
  beforeAnswer = async () => {};

  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    if (url === `${API}/connect/token`) {
      const body = new URLSearchParams(String(init.body));
      tokenRequests.push(body);
      return answerToken(body, init);
    }
    if (url === `${API}/connect/revoke`) {
      revocations.push(init);
      return answerRevocation();
    }
    const token = new Headers(init.headers).get("Authorization")?.replace("Bearer ", "");
    const isAccepted = accepted.has(token ?? "");
    await beforeAnswer(url);
    return isAccepted ? server.handle(input, init) : new Response(null, { status: 401 });
  });
});

afterEach(() => {
  focusManager.setFocused(undefined);
  sessionStorage.clear();
  tearDownTaskPages();
});

describe("an access token that expires while idle", () => {
  it("is renewed once for all the page's requests, and the page updates", async () => {
    server.seed("Pay rent");
    const client = await openApp("/all-tasks");
    await findTask();
    accepted.clear();
    server.seed("Added on the phone");

    await returnToTab();

    expect(await findTask("Added on the phone")).toBeTruthy();
    await settled(client);
    expect(tokenRequests).toHaveLength(1);
    expect(tokenRequests[0].get("refresh_token")).toBe("old-refresh");
    expect(localStorage.getItem("refresh_token")).toBe("new-refresh");
    expect(notice()).toBeNull();
  });

  it("isn't renewed again for a request that was already on its way", async () => {
    server.seed("Pay rent");
    const client = await openApp("/all-tasks");
    await findTask();
    await settled(client);
    accepted.clear();
    const late = deferred();
    let isFirst = true;
    beforeAnswer = async (url) => {
      if (url === `${API}/tasks` && isFirst) {
        isFirst = false;
        await late.promise;
      }
    };

    await returnToTab();
    await waitFor(() => expect(localStorage.getItem("access_token")).toBe("new-access"));
    late.resolve();
    await settled(client);

    expect(tokenRequests).toHaveLength(1);
    expect(task()).toBeTruthy();
  });
});

describe("a renewal that fails for the moment", () => {
  const failures: [string, () => Promise<Response>][] = [
    ["a server error", async () => new Response("{}", { status: 500 })],
    ["an unavailable server", async () => new Response(null, { status: 503 })],
    ["too many requests", async () => new Response(null, { status: 429 })],
    ["a lost connection", async () => Promise.reject(new TypeError("Failed to fetch"))],
  ];

  it.each(failures)("keeps the page and the session through %s, then recovers", async (_, fail) => {
    server.seed("Pay rent");
    const client = await openApp("/all-tasks");
    await findTask();
    accepted.clear();
    answerToken = fail;

    await returnToTab();
    await settled(client);

    expect(task()).toBeTruthy();
    expect(localStorage.getItem("refresh_token")).toBe("old-refresh");
    expect(notice()).toBeNull();

    answerToken = newTokens;
    server.seed("Added on the phone");
    await returnToTab();

    expect(await findTask("Added on the phone")).toBeTruthy();
  });

  it("gives up on a renewal that never answers, so the next one can run", async () => {
    const timeout = AbortSignal.timeout.bind(AbortSignal);
    vi.spyOn(AbortSignal, "timeout").mockImplementation(() => timeout(30));
    server.seed("Pay rent");
    const client = await openApp("/all-tasks");
    await findTask();
    accepted.clear();
    answerToken = (_, init) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(new Error("Timed out")));
      });

    await returnToTab();
    await settled(client);
    answerToken = newTokens;
    server.seed("Added on the phone");
    await returnToTab();

    expect(await findTask("Added on the phone")).toBeTruthy();
  });
});

describe("a session that is over", () => {
  it.each([
    ["The Week", "/the-week"],
    ["All Tasks", "/all-tasks"],
    ["a list", "/lists/list-1"],
  ])("leaves %s on screen, with a notice to sign in", async (_, path) => {
    const list = server.seedList("Home");
    server.seed("Pay rent", { plannedWeekStart: "2026-12-14", todoListId: list.id });
    const client = await openApp(path);
    await findTask();
    await settled(client);
    accepted.clear();
    answerToken = tokenRejected;

    await returnToTab();
    await settled(client);

    expect(task()).toBeTruthy();
    expect(screen.queryByText("Your lists could not be loaded.")).toBeNull();
    expect(notice()).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeTruthy();
    expect(localStorage.getItem("access_token")).toBeNull();
    expect(localStorage.getItem("refresh_token")).toBeNull();
  });

  it("leaves the profile on screen", async () => {
    const client = await openApp("/profile");
    await screen.findByText("ann@example.com");
    accepted.clear();
    answerToken = tokenRejected;

    await returnToTab();
    await settled(client);

    expect(screen.getByText("ann@example.com")).toBeTruthy();
    expect(notice()).toBeTruthy();
  });

  it("is also over when there is no refresh token to renew it with", async () => {
    server.seed("Pay rent");
    const client = await openApp("/all-tasks");
    await findTask();
    localStorage.removeItem("refresh_token");
    accepted.clear();

    await returnToTab();
    await settled(client);

    expect(notice()).toBeTruthy();
    expect(localStorage.getItem("access_token")).toBeNull();
  });

  it("ends the notice, and updates the page, on signing in from another tab", async () => {
    server.seed("Pay rent");
    const client = await openApp("/all-tasks");
    await findTask();
    accepted.clear();
    answerToken = tokenRejected;
    await returnToTab();
    await settled(client);
    expect(notice()).toBeTruthy();

    server.seed("Added on the phone");
    accepted.add("other-tab-access");
    await inAnotherTab("refresh_token", "other-tab-refresh");
    await inAnotherTab("access_token", "other-tab-access");

    expect(await findTask("Added on the phone")).toBeTruthy();
    expect(notice()).toBeNull();
  });
});

describe("a page whose data fails to update", () => {
  it("keeps showing what it had", async () => {
    server.seed("Pay rent");
    const client = await openApp("/all-tasks");
    await findTask();
    server.failLoads = true;

    await returnToTab();
    await settled(client);

    expect(task()).toBeTruthy();
  });

  it("still says so when it had nothing to show", async () => {
    server.failLoads = true;

    await openApp("/all-tasks");

    expect(await screen.findByText("Request failed: 500")).toBeTruthy();
  });
});

describe("more than one tab", () => {
  it.each([
    ["turned down", tokenRejected],
    ["granted", newTokens],
  ])("keeps another tab's newer tokens when this tab's renewal is %s", async (_, answer) => {
    server.seed("Pay rent");
    const client = await openApp("/all-tasks");
    await findTask();
    accepted.clear();
    const slow = deferred();
    answerToken = async () => {
      await slow.promise;
      return answer();
    };
    await returnToTab();
    await waitFor(() => expect(tokenRequests.length).toBeGreaterThan(0));

    accepted.add("other-tab-access");
    await inAnotherTab("access_token", "other-tab-access");
    await inAnotherTab("refresh_token", "other-tab-refresh");
    slow.resolve();
    await settled(client);

    expect(localStorage.getItem("refresh_token")).toBe("other-tab-refresh");
    expect(localStorage.getItem("access_token")).toBe("other-tab-access");
    expect(notice()).toBeNull();
  });

  it("isn't signed back in by a renewal that finishes after logging out", async () => {
    watchNavigation();
    server.seed("Pay rent");
    const client = await openApp("/all-tasks");
    await findTask();
    accepted.clear();
    const slow = deferred();
    answerToken = async () => {
      await slow.promise;
      return newTokens();
    };
    await returnToTab();
    await waitFor(() => expect(tokenRequests.length).toBeGreaterThan(0));

    await user.click(screen.getByRole("button", { name: "Log out" }));
    slow.resolve();
    await settled(client);

    expect(localStorage.getItem("access_token")).toBeNull();
    expect(localStorage.getItem("refresh_token")).toBeNull();
    expect(notice()).toBeNull();
  });

  it("takes the tasks off screen when another tab logs out", async () => {
    const { replace } = watchNavigation();
    server.seed("Pay rent");
    await openApp("/all-tasks");
    await findTask();

    await inAnotherTab("signed_out_at", String(START.getTime()));

    expect(replace).toHaveBeenCalledWith("/");
  });

  it("tells other tabs when this one logs out", async () => {
    watchNavigation();
    await openApp("/all-tasks");

    await user.click(await screen.findByRole("button", { name: "Log out" }));

    expect(localStorage.getItem("signed_out_at")).not.toBeNull();
  });
});

describe("logging out", () => {
  async function logOut() {
    await user.click(await screen.findByRole("button", { name: "Log out" }));
  }

  it("ends the session on the server with the refresh token it had", async () => {
    watchNavigation();
    await openApp("/all-tasks");

    await logOut();

    expect(revocations).toHaveLength(1);
    const sent = new URLSearchParams(String(revocations[0].body));
    expect(revocations[0].method).toBe("POST");
    expect(sent.get("token")).toBe("old-refresh");
    expect(sent.has("client_id")).toBe(true);
    // Or leaving the page would cancel it.
    expect(revocations[0].keepalive).toBe(true);
    expect(localStorage.getItem("refresh_token")).toBeNull();
  });

  it.each([
    ["can't be reached", async () => Promise.reject(new TypeError("Failed to fetch"))],
    ["fails", async () => new Response(null, { status: 500 })],
    ["never answers", () => new Promise<Response>(() => {})],
  ])("still logs out here when the API %s", async (_, answer) => {
    answerRevocation = answer;
    const { assign } = watchNavigation();
    await openApp("/all-tasks");

    await logOut();

    expect(localStorage.getItem("access_token")).toBeNull();
    expect(assign.mock.lastCall![0]).toContain("/connect/logout");
  });

  it("goes straight to the API's log out without a refresh token", async () => {
    localStorage.removeItem("refresh_token");
    const { assign } = watchNavigation();
    await openApp("/all-tasks");

    await logOut();

    expect(revocations).toHaveLength(0);
    expect(assign.mock.lastCall![0]).toContain("/connect/logout");
  });

  it("isn't sent to sign in when it had nothing on screen", async () => {
    beforeAnswer = () => new Promise<void>(() => {});
    const { assign } = watchNavigation();
    await openApp("/all-tasks");

    await logOut();

    expect(assign).toHaveBeenCalledTimes(1);
    expect(assign.mock.lastCall![0]).toContain("/connect/logout");
  });
});

describe("signing in", () => {
  /** Comes back from the sign-in page, as the server sends the browser. */
  async function finishSigningIn(assign: ReturnType<typeof watchNavigation>["assign"]) {
    await waitFor(() => expect(assign).toHaveBeenCalled());
    const authorize = new URL(assign.mock.lastCall![0]);
    const callback = `?code=the-code&state=${authorize.searchParams.get("state")}`;
    vi.stubGlobal("location", { ...window.location, search: callback });
    answerToken = newTokens;
    await act(async () => {
      await router.navigate(`/auth/callback${callback}`);
    });
  }

  const address = () => {
    const { pathname, search, hash } = router.state.location;
    return pathname + search + hash;
  };

  it("returns from the notice to the page it was on", async () => {
    server.seed("Pay rent");
    const client = await openApp("/all-tasks?view=compact#top");
    await findTask();
    accepted.clear();
    answerToken = tokenRejected;
    await returnToTab();
    await settled(client);
    const { assign } = watchNavigation();

    await user.click(screen.getByRole("button", { name: "Sign in" }));
    await finishSigningIn(assign);

    await waitFor(() => expect(address()).toBe("/all-tasks?view=compact#top"));
    expect(await findTask()).toBeTruthy();
    expect(notice()).toBeNull();
  });

  it.each(["/the-week", "/all-tasks?view=compact#top", "/settings", "/profile", "/lists/list-1"])(
    "goes straight to signing in on opening %s after the session ended, and returns",
    async (path) => {
      server.seedList("Home");
      accepted.clear();
      answerToken = tokenRejected;
      const { assign } = watchNavigation();

      await openApp(path);
      await waitFor(() => expect(assign).toHaveBeenCalled());

      expect(assign.mock.lastCall![0]).toContain("/connect/authorize");
      expect(notice()).toBeNull();
      await finishSigningIn(assign);
      await waitFor(() => expect(address()).toBe(path));
    }
  );

  it("goes straight to signing in on opening with no refresh token", async () => {
    localStorage.removeItem("refresh_token");
    accepted.clear();
    const { assign } = watchNavigation();

    await openApp("/all-tasks");

    await waitFor(() => expect(assign).toHaveBeenCalled());
    expect(assign.mock.lastCall![0]).toContain("/connect/authorize");
  });

  it("stays put on opening when the session might not be over", async () => {
    accepted.clear();
    answerToken = async () => new Response(null, { status: 503 });
    const { assign } = watchNavigation();

    const client = await openApp("/all-tasks");
    await settled(client);

    expect(assign).not.toHaveBeenCalled();
    expect(localStorage.getItem("refresh_token")).toBe("old-refresh");
  });

  it("doesn't take away a page that has something on it", async () => {
    server.seed("Pay rent");
    const client = await openApp("/all-tasks");
    await findTask();
    await settled(client);
    const { assign } = watchNavigation();
    accepted.clear();
    answerToken = tokenRejected;

    await returnToTab();
    await settled(client);

    expect(assign).not.toHaveBeenCalled();
    expect(task()).toBeTruthy();
    expect(notice()).toBeTruthy();
  });

  it.each(["/settings", "/profile", "/lists/list-1?from=link#tasks"])(
    "returns to %s when opened signed out",
    async (path) => {
      server.seedList("Home");
      localStorage.clear();
      const { assign } = watchNavigation();

      await openApp(path);
      await finishSigningIn(assign);

      await waitFor(() => expect(address()).toBe(path));
    }
  );

  it("returns to the page in a browser without URL.canParse, like Safari 16", async () => {
    vi.spyOn(URL, "canParse").mockImplementation(() => {
      throw new TypeError("URL.canParse is not a function");
    });
    localStorage.clear();
    const { assign } = watchNavigation();

    await openApp("/settings");
    await finishSigningIn(assign);

    await waitFor(() => expect(address()).toBe("/settings"));
  });

  it.each([
    ["nowhere in particular", undefined],
    ["another site", "https://evil.example/x"],
    ["another site without a scheme", "//evil.example/x"],
    ["another site with a backslash", "/\\evil.example/x"],
    ["another site hidden by a tab", "/\t/evil.example/x"],
    ["another site hidden by dots", "/..//evil.example/x"],
    ["an address that can't be read", "//["],
    ["a script", "javascript:alert(1)"],
    ["something that isn't text", { pathname: "/settings" }],
    ["the login page", "/login"],
    ["the login page in capitals", "/LOGIN/"],
    ["the callback", "/auth/callback?code=old"],
    ["the log out page", "/logout-page"],
  ])("goes to The Week when asked to return to %s", async (_, from) => {
    localStorage.clear();
    const { assign } = watchNavigation();

    await openApp("/login", from === undefined ? undefined : { from });
    await finishSigningIn(assign);

    await waitFor(() => expect(address()).toBe("/the-week"));
  });
});
