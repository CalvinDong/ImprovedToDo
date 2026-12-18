import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FakeTaskServer,
  openPage,
  setUpTaskPages,
  tearDownTaskPages,
} from "../tasks/components/testUtils";

// What a visitor sees at the front door, and the ways in from it. The test
// environment's API is https://api.test.
const signUp = "https://api.test/register";

const heading = (level: number, name: string | RegExp) => screen.getByRole("heading", { level, name });

afterEach(tearDownTaskPages);

describe("the front page for a visitor who isn't signed in", () => {
  beforeEach(async () => {
    // Not signed in: no token, and no API to talk to.
    vi.stubGlobal("fetch", () => Promise.reject(new Error("The front page shouldn't call the API.")));
    await openPage("/");
  });

  it("says what the app is, under one main heading", () => {
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(heading(1, "Plan the week. Pick today.")).toBeTruthy();
    expect(screen.getByText(/lets you choose each morning which of them are for today/)).toBeTruthy();
  });

  it("leads to signing in from every place that offers it, and nowhere else", () => {
    const logIns = screen.getAllByRole("link", { name: "Log in" });

    // The header, the opening, the closing call and the footer.
    expect(logIns).toHaveLength(4);
    for (const link of logIns) expect(link.getAttribute("href")).toBe("/login");
  });

  it("leads to signing up, on the API's own page, from every place that offers it", () => {
    const signUps = screen.getAllByRole("link", { name: "Create account" });

    expect(signUps).toHaveLength(4);
    for (const link of signUps) expect(link.getAttribute("href")).toBe(signUp);
  });

  it("has both ways in at the top, where they can be reached without scrolling, and again at the bottom", () => {
    for (const area of [screen.getByRole("banner"), screen.getByRole("contentinfo")]) {
      expect(within(area).getByRole("link", { name: "Log in" }).getAttribute("href")).toBe("/login");
      expect(within(area).getByRole("link", { name: "Create account" }).getAttribute("href")).toBe(signUp);
    }
    const hero = screen.getByRole("region", { name: "Plan the week. Pick today." });
    expect(within(hero).getByRole("link", { name: "Create account" })).toBeTruthy();
    expect(within(hero).getByRole("link", { name: "Log in" })).toBeTruthy();
  });

  it("is laid out in landmarks, with a headed section for each part", () => {
    expect(screen.getAllByRole("banner")).toHaveLength(1);
    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(screen.getAllByRole("contentinfo")).toHaveLength(1);

    const main = within(screen.getByRole("main"));
    expect(main.getAllByRole("region").map((section) => section.getAttribute("aria-labelledby")).sort()).toEqual([
      "closing-heading",
      "features-heading",
      "hero-heading",
      "how-heading",
    ]);
    for (const section of main.getAllByRole("region")) {
      const labelledBy = section.getAttribute("aria-labelledby")!;
      expect(section.querySelector(`#${labelledBy}`)?.textContent?.trim()).toBeTruthy();
    }
  });

  it("explains the three steps in order, and what the app has", () => {
    const howItWorks = within(screen.getByRole("region", { name: "A week at a time, a day at a time" }));
    expect(howItWorks.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
      "Plan the week",
      "Pick today",
      "Tick it off",
    ]);

    const features = within(screen.getByRole("region", { name: /Enough to stay organised/ }));
    expect(features.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
      "Lists and folders",
      "Subtasks that add up",
      "Your order, or a sorted one",
      "Settings that suit you",
    ]);
  });

  it("shows an example of The Week, described to screen readers once, that can't be focused or pressed", () => {
    const example = screen.getByRole("img", { name: /An example of The Week page/ });

    expect(example.getAttribute("aria-label")).toContain("Today has three tasks");
    // Inert: nothing in it can take focus, and a click does nothing.
    expect(example.querySelector("[inert]")).not.toBeNull();
    expect(example.querySelectorAll("a[href]")).toHaveLength(0);
  });

  describe("the example of The Week", () => {
    const card = (title: string) => screen.getByText(title).closest<HTMLElement>(".card")!;

    it("has a Today section and a This week section, as the app does", () => {
      const example = within(screen.getByRole("img", { name: /An example of The Week page/ }));

      expect(example.getByText("Today")).toBeTruthy();
      expect(example.getByText("This week")).toBeTruthy();
      expect(example.getByText("1 of 3 done")).toBeTruthy();
      expect(example.getByText("+ Add a task for today")).toBeTruthy();
      expect(example.getByText("+ Add a task for this week")).toBeTruthy();
    });

    it("shows when a task is due under its title, in the app's words, and not at the side of the card", () => {
      // A weekday name, or tomorrow or today on the last days of the week, as the app words them.
      const later = /^Due (Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|tomorrow|today)$/;
      for (const [title, due] of [
        ["Buy groceries", later],
        ["Renew the passport", later],
      ] as const) {
        const title_ = screen.getByText(title);
        // In the block that holds the title, so under it, as the app lays it out.
        const label = within(title_.parentElement!).getByText(due);
        expect(label.className).toContain("text-xs");
        // And not in the right-hand part of the card, beside the title's block.
        expect(title_.closest(".card")!.querySelector(".badge")).toBeNull();
      }
    });

    it("offers Add to Today only on a task in This week that is due now, as the app does", () => {
      expect(within(card("Call the plumber")).getByText("Add to Today")).toBeTruthy();
      expect(within(card("Call the plumber")).getByText("Due today").className).toContain("text-error");

      expect(within(card("Buy groceries")).queryByText("Add to Today")).toBeNull();
      expect(within(card("Renew the passport")).queryByText("Add to Today")).toBeNull();
      // A task already in Today doesn't need it.
      expect(within(card("Book the dentist")).queryByText("Add to Today")).toBeNull();
    });

    it("shows a finished task struck through and without a due date in red, and the progress of one with subtasks", () => {
      const finished = card("Send the invoice to Dana");
      expect(within(finished).getByText("Send the invoice to Dana").className).toContain("line-through");
      expect(within(finished).getByRole("checkbox", { hidden: true })).toHaveProperty("checked", true);

      const planning = card("Plan Friday's talk");
      expect(within(planning).getByText("1/3")).toBeTruthy();
      expect(planning.querySelector("progress")?.getAttribute("value")).toBe("1");
    });
  });

  it("links only to the app's own pages and the API, as its security policy allows nothing else", () => {
    for (const link of screen.getAllByRole("link")) {
      const href = link.getAttribute("href")!;
      expect(href.startsWith("/") || href === signUp, `${href} is somewhere else`).toBe(true);
      expect(link.getAttribute("target")).toBeNull();
    }
  });

  it("loads nothing from elsewhere", () => {
    expect(document.querySelectorAll("img, iframe, script[src], link[rel=stylesheet]")).toHaveLength(0);
  });
});

describe("the front page for someone who is signed in", () => {
  it("goes straight on to their week, and is never shown", async () => {
    const server = new FakeTaskServer();
    setUpTaskPages(server, new Date(2026, 11, 16, 10));

    await openPage("/");

    expect(await screen.findByRole("navigation", { name: "Pages" })).toBeTruthy();
    expect(window.location.pathname).toBe("/the-week");
    expect(screen.queryByRole("heading", { name: "Plan the week. Pick today." })).toBeNull();
    expect(screen.queryByRole("link", { name: "Create account" })).toBeNull();
    cleanup();
  });
});
