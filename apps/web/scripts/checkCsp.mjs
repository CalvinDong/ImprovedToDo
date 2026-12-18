// Checks apps/web/vercel.json before a build, as a mistake in it ships quietly:
// a Content-Security-Policy that doesn't name the API stops the app reaching it,
// and a missing rewrite makes every link but the home page a 404 on Vercel.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** The domain the example settings use, which is no one's real API. */
const PLACEHOLDER_HOST = /(^|\.)example\.com$/i;

/**
 * What is wrong with the config, as sentences. Empty means it's fine.
 * @param {any} config the parsed vercel.json
 * @param {Record<string, string | undefined>} env the build's environment
 */
export function checkVercelConfig(config, env) {
  const problems = [];

  const rewrites = Array.isArray(config?.rewrites) ? config.rewrites : [];
  if (!rewrites.some((r) => r.source === "/(.*)" && r.destination === "/index.html")) {
    problems.push(
      'vercel.json has no rewrite of "/(.*)" to "/index.html", so links such as /auth/callback would be a 404.',
    );
  }

  const headers = headersFor(config, "/(.*)");
  for (const [key, value] of [
    ["X-Content-Type-Options", "nosniff"],
    ["X-Frame-Options", "DENY"],
    ["Referrer-Policy", "no-referrer"],
  ]) {
    if (headers.get(key.toLowerCase()) !== value) problems.push(`vercel.json doesn't send ${key}: ${value}.`);
  }

  const policy = headers.get("content-security-policy");
  if (!policy) {
    problems.push("vercel.json doesn't send a Content-Security-Policy.");
    return problems;
  }

  const directives = parsePolicy(policy);
  const sources = (name) => directives.get(name) ?? [];

  if (!sources("frame-ancestors").includes("'none'")) problems.push("The policy doesn't set frame-ancestors 'none'.");
  if (!sources("script-src").includes("'self'")) problems.push("The policy's script-src isn't 'self'.");
  for (const unsafe of ["'unsafe-inline'", "'unsafe-eval'"]) {
    if (sources("script-src").includes(unsafe)) problems.push(`The policy's script-src allows ${unsafe}.`);
  }
  for (const source of sources("connect-src")) {
    if (source === "*" || source === "https:" || source === "http:" || source.includes("*")) {
      problems.push(`The policy's connect-src allows ${source}, which is any address, not the API.`);
    }
  }

  const apiUrl = env.VITE_API_URL?.trim();
  const onVercel = Boolean(env.VERCEL);

  if (!apiUrl) {
    if (onVercel) problems.push("VITE_API_URL isn't set, so the app wouldn't know where the API is.");
    return problems;
  }

  let origin;
  try {
    origin = new URL(apiUrl).origin;
  } catch {
    problems.push(`VITE_API_URL ("${apiUrl}") isn't a web address.`);
    return problems;
  }

  // Exactly, not by containing it, which https://api.example.com.evil.test would pass.
  if (!sources("connect-src").includes(origin)) {
    problems.push(
      `The policy's connect-src doesn't include ${origin}, the API's address in VITE_API_URL, so the browser would block every request to it. Put it in vercel.json.`,
    );
  }
  if (onVercel && PLACEHOLDER_HOST.test(new URL(origin).hostname)) {
    problems.push(`${origin} is still the placeholder. Set VITE_API_URL and vercel.json to the real API address.`);
  }

  return problems;
}

function headersFor(config, source) {
  const found = new Map();
  for (const rule of Array.isArray(config?.headers) ? config.headers : []) {
    if (rule.source !== source) continue;
    for (const header of rule.headers ?? []) found.set(String(header.key).toLowerCase(), header.value);
  }
  return found;
}

function parsePolicy(policy) {
  const directives = new Map();
  for (const part of policy.split(";")) {
    const [name, ...sources] = part.trim().split(/\s+/);
    if (name) directives.set(name.toLowerCase(), sources);
  }
  return directives;
}

// Run as a script: node scripts/checkCsp.mjs
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let config;
  try {
    config = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
  } catch (error) {
    console.error(`vercel.json can't be read: ${error.message}`);
    process.exit(1);
  }

  const problems = checkVercelConfig(config, process.env);
  if (problems.length > 0) {
    console.error(`vercel.json has problems:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
    process.exit(1);
  }
  console.log("vercel.json: ok");
}
