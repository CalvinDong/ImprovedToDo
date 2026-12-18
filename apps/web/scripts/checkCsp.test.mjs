import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkVercelConfig } from "./checkCsp.mjs";

// Tests run from apps/web.
const real = () => JSON.parse(readFileSync(join(process.cwd(), "vercel.json"), "utf8"));

/** The committed config, with its policy's connect-src changed. */
function withConnectSrc(connectSrc) {
  const config = real();
  const header = config.headers[0].headers.find((h) => h.key === "Content-Security-Policy");
  header.value = header.value.replace(/connect-src [^;]+/, `connect-src ${connectSrc}`);
  return config;
}

function withPolicy(change) {
  const config = real();
  const header = config.headers[0].headers.find((h) => h.key === "Content-Security-Policy");
  header.value = change(header.value);
  return config;
}

const local = { VITE_API_URL: "https://api.example.com" };

describe("the committed vercel.json", () => {
  it("passes for the API address it names", () => {
    expect(checkVercelConfig(real(), local)).toEqual([]);
  });

  it("serves the app for every path, as the router's links need", () => {
    expect(real().rewrites).toContainEqual({ source: "/(.*)", destination: "/index.html" });
  });

  it("forbids framing, sniffing and referrers, and loads scripts only from itself", () => {
    const headers = Object.fromEntries(real().headers[0].headers.map((h) => [h.key, h.value]));

    expect(headers["X-Frame-Options"]).toBe("DENY");
    expect(headers["X-Content-Type-Options"]).toBe("nosniff");
    expect(headers["Referrer-Policy"]).toBe("no-referrer");
    expect(headers["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
    expect(headers["Content-Security-Policy"]).toContain("script-src 'self';");
    expect(headers["Content-Security-Policy"]).toContain("object-src 'none'");
  });

  it("allows inline styles but not inline scripts", () => {
    const policy = Object.fromEntries(real().headers[0].headers.map((h) => [h.key, h.value]))["Content-Security-Policy"];

    expect(policy).toMatch(/style-src 'self' 'unsafe-inline'/);
    expect(policy).not.toMatch(/script-src[^;]*unsafe/);
  });
});

describe("the API's address", () => {
  it("is refused if the policy names another", () => {
    const problems = checkVercelConfig(withConnectSrc("'self' https://api.other.com"), local);

    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("https://api.example.com");
    expect(problems[0]).toContain("connect-src");
  });

  it("is not matched by an address that only begins or contains it", () => {
    for (const lookalike of ["https://api.example.com.evil.test", "https://api.example.co", "https://evil.test/https://api.example.com"]) {
      expect(checkVercelConfig(withConnectSrc(`'self' ${lookalike}`), local)).not.toEqual([]);
    }
  });

  it("is matched however the variable ends, as a path or slash is not part of an origin", () => {
    for (const url of ["https://api.example.com/", "https://api.example.com/v1", "HTTPS://API.EXAMPLE.COM"]) {
      expect(checkVercelConfig(real(), { VITE_API_URL: url })).toEqual([]);
    }
  });

  it("is refused if it isn't an address", () => {
    const problems = checkVercelConfig(real(), { VITE_API_URL: "api.example.com" });

    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("isn't a web address");
  });

  it("isn't needed for a local build, which has no Vercel", () => {
    expect(checkVercelConfig(real(), {})).toEqual([]);
  });

  it("is needed on Vercel", () => {
    const problems = checkVercelConfig(real(), { VERCEL: "1" });

    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("VITE_API_URL isn't set");
  });

  it("can't be the placeholder on Vercel, even when both agree", () => {
    const problems = checkVercelConfig(real(), { VERCEL: "1", VITE_API_URL: "https://api.example.com" });

    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("placeholder");
  });

  it("can be a real address on Vercel, once the file has it too", () => {
    const config = withConnectSrc("'self' https://api.theweek.today");

    expect(checkVercelConfig(config, { VERCEL: "1", VITE_API_URL: "https://api.theweek.today" })).toEqual([]);
  });
});

describe("a config that has lost a protection", () => {
  it("is refused without the rewrite", () => {
    const config = real();
    config.rewrites = [];

    expect(checkVercelConfig(config, local).join()).toContain("rewrite");
  });

  it("is refused without a policy", () => {
    const config = real();
    config.headers[0].headers = config.headers[0].headers.filter((h) => h.key !== "Content-Security-Policy");

    expect(checkVercelConfig(config, local).join()).toContain("Content-Security-Policy");
  });

  it("is refused without the headers, or with none at all", () => {
    expect(checkVercelConfig({ rewrites: real().rewrites }, local).join()).toContain("X-Frame-Options");
    expect(checkVercelConfig({}, local)).not.toEqual([]);
  });

  it.each([
    ["inline scripts", (p) => p.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'"), "'unsafe-inline'"],
    ["eval", (p) => p.replace("script-src 'self'", "script-src 'self' 'unsafe-eval'"), "'unsafe-eval'"],
    ["framing", (p) => p.replace("frame-ancestors 'none'", "frame-ancestors *"), "frame-ancestors"],
    ["scripts from anywhere", (p) => p.replace("script-src 'self'", "script-src https:"), "script-src"],
    ["any API address", (p) => p.replace(/connect-src [^;]+/, "connect-src *"), "any address"],
    ["any https address", (p) => p.replace(/connect-src [^;]+/, "connect-src 'self' https:"), "any address"],
    ["a wildcard host", (p) => p.replace(/connect-src [^;]+/, "connect-src 'self' https://*.example.com"), "any address"],
  ])("is refused if it allows %s", (_name, change, mentions) => {
    expect(checkVercelConfig(withPolicy(change), local).join()).toContain(mentions);
  });

  it("is refused if the headers are only for another path", () => {
    const config = real();
    config.headers[0].source = "/assets/(.*)";

    expect(checkVercelConfig(config, local)).not.toEqual([]);
  });
});
