// DC6: the signed-in console on the public port (specs/demo-console/04-access-and-showcase.md).
import { mkdtempSync } from "node:fs";
import { createServer as createHttp, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadSitePacks } from "@agent-ready/capabilities";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAdminHandler } from "../src/admin.ts";
import {
  createConsoleAccess,
  generatePassword,
  hashPassword,
  SESSION_COOKIE,
  SignInLimiter,
  signSession,
  verifyPassword,
  verifySession,
} from "../src/console-access.ts";
import { fileState } from "../src/console-state.ts";
import { consoleUi } from "../src/console-ui.ts";
import { createServer, silentLogger } from "../src/index.ts";
import { createSiteRouter, type SiteRouter } from "../src/sites.ts";

const PASSWORD = "correct-horse-battery-staple-42";
const KEY = "k".repeat(40);
const SECRET = "test-basket-secret-0123456789abcdef0123456789";
const shared = { logger: silentLogger, rateLimit: false as const };
const northfield = loadSitePacks().find((p) => p.json.id === "northfield");
if (!northfield) throw new Error("northfield pack missing");

// Every admin API route (admin.ts), so a new route without the guard fails here.
const ROUTES: [string, string][] = [
  ["GET", "/admin/api/registry"],
  ["GET", "/admin/api/sites"],
  ["GET", "/admin/api/sites/northfield"],
  ["GET", "/admin/api/sites/northfield/showcase/catalogue/0"],
  ["GET", "/admin/api/sites/northfield/inspect"],
  ["POST", "/admin/api/sites/northfield/try"],
  ["POST", "/admin/api/sites/northfield/preview"],
  ["PUT", "/admin/api/sites/northfield/switches"],
  ["POST", "/admin/api/sites/northfield/reset"],
  ["POST", "/admin/api/sites/northfield/preset/l2"],
  ["GET", "/admin/api/changes"],
];

describe("password and session primitives", () => {
  it("hashes with scrypt and verifies only the right password", () => {
    const h = hashPassword(PASSWORD);
    expect(h).toMatch(/^scrypt\$16384\$8\$1\$/);
    expect(verifyPassword(PASSWORD, h)).toBe(true);
    expect(verifyPassword(`${PASSWORD}x`, h)).toBe(false);
    expect(verifyPassword(PASSWORD, "scrypt$1$1$1$x$y")).toBe(false);
    expect(verifyPassword(PASSWORD, "plain")).toBe(false);
  });

  it("generates long random passwords without look-alike characters", () => {
    const a = generatePassword();
    expect(a).toHaveLength(24);
    expect(a).not.toMatch(/[0O1lI]/);
    expect(generatePassword()).not.toBe(a);
  });

  it("refuses tampered, expired and foreign-key sessions", () => {
    const t = 1_800_000_000_000;
    const s = signSession(KEY, t, 30);
    expect(verifySession(KEY, s, t + 1000)).toBe(true);
    expect(verifySession(KEY, s, t + 31 * 86_400_000)).toBe(false);
    expect(verifySession("z".repeat(40), s, t + 1000)).toBe(false);
    const [body, mac] = s.split(".");
    const forged = Buffer.from(JSON.stringify({ iat: t, exp: t + 999 * 86_400_000, v: 1 })).toString("base64url");
    expect(verifySession(KEY, `${forged}.${mac}`, t + 1000)).toBe(false);
    expect(verifySession(KEY, `${body}.`, t + 1000)).toBe(false);
    expect(verifySession(KEY, undefined, t)).toBe(false);
  });

  it("locks a client out after 5 failures for 15 minutes, and slows everyone after 20 an hour", () => {
    let t = 0;
    const l = new SignInLimiter(() => t);
    for (let i = 0; i < 5; i++) {
      expect(l.wait("a")).toBe(0);
      l.fail("a");
    }
    expect(l.wait("a")).toBeGreaterThan(0);
    expect(l.wait("b")).toBe(0);
    t += 15 * 60_000;
    expect(l.wait("a")).toBe(0);
    for (let i = 0; i < 25; i++) l.fail(`c${i}`);
    expect(l.wait("fresh")).toBeGreaterThan(0);
    t += 61_000;
    expect(l.wait("fresh")).toBe(0);
  });
});

describe("the gate on the public port", () => {
  let base = "";
  let origin = "";
  let router: SiteRouter;
  let server: Server;
  let now = Date.now();
  const events: { event: string; ok: boolean }[] = [];
  let ip = "1.1.1.1";

  beforeAll(async () => {
    router = createSiteRouter({
      packs: [northfield],
      state: fileState(join(mkdtempSync(join(tmpdir(), "access-")), "state.json")),
      root: createServer({ ...shared, basket: { secret: SECRET } }),
      shared,
      basketSecret: SECRET,
    });
    server = createHttp();
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    origin = base; // the test serves plain http on its own origin
    const gate = createConsoleAccess({
      admin: createAdminHandler({
        router,
        ui: consoleUi(),
        via: "signed-in",
        signedIn: true,
        allowedOrigins: [origin],
      }),
      passwordHash: hashPassword(PASSWORD),
      sessionKey: KEY,
      publicOrigin: origin,
      clientKey: () => ip,
      now: () => now,
      log: (e) => events.push(e),
    });
    server.on("request", (req, res) => {
      void gate(req, res).then((handled) => {
        if (!handled) {
          res.writeHead(200, { "content-type": "text/plain" });
          res.end("store");
        }
      });
    });
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  const signIn = (password: string, headers: Record<string, string> = {}) =>
    fetch(`${base}/console/sign-in`, {
      method: "POST",
      redirect: "manual",
      headers: { "content-type": "application/x-www-form-urlencoded", origin, ...headers },
      body: new URLSearchParams({ username: "console", password }).toString(),
    });
  const sessionFrom = (res: Response) => (res.headers.get("set-cookie") ?? "").split(";")[0] ?? "";

  it("leaves every other path to the site", async () => {
    expect(await (await fetch(`${base}/`)).text()).toBe("store");
    expect(await (await fetch(`${base}/s/northfield/mcp`)).text()).toBe("store");
  });

  it("refuses every admin route without a session, writes included", async () => {
    for (const [method, path] of ROUTES) {
      const res = await fetch(`${base}${path}`, {
        method,
        headers: { "content-type": "application/json", origin },
        ...(method === "GET" ? {} : { body: "{}" }),
      });
      expect(res.status, `${method} ${path}`).toBe(401);
    }
    expect(router.state.changes("northfield")).toHaveLength(0);
  });

  it("sends the console UI to sign-in without a session, but serves the stylesheet", async () => {
    const res = await fetch(`${base}/console/`, { redirect: "manual" });
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/console/sign-in");
    expect((await fetch(`${base}/console/console.js`, { redirect: "manual" })).status).toBe(303);
    expect((await fetch(`${base}/console/console.css`)).status).toBe(200);
    const page = await fetch(`${base}/console/sign-in`);
    expect(page.status).toBe(200);
    expect(page.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(page.headers.get("content-security-policy")).toContain("form-action 'self'");
    expect(await page.text()).toContain('autocomplete="current-password"');
  });

  it("shows only fixed messages on the sign-in page", async () => {
    expect(await (await fetch(`${base}/console/sign-in?m=failed`)).text()).toContain("didn't work");
    const evil = await (await fetch(`${base}/console/sign-in?m=%3Cscript%3E`)).text();
    expect(evil).not.toContain("<script>");
    expect(evil).not.toContain("signin-msg");
    expect(await (await fetch(`${base}/console/sign-in?m=constructor`)).text()).not.toContain("signin-msg");
  });

  it("refuses a sign-in posted from another origin, or not as a form", async () => {
    expect((await signIn(PASSWORD, { origin: "https://evil.example" })).status).toBe(403);
    const json = await fetch(`${base}/console/sign-in`, {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify({ password: PASSWORD }),
    });
    expect(json.status).toBe(415);
  });

  it("signs in with the right password and sets a locked-down cookie", async () => {
    const wrong = await signIn("nope");
    expect(wrong.status).toBe(303);
    expect(wrong.headers.get("location")).toBe("/console/sign-in?m=failed");
    expect(wrong.headers.get("set-cookie")).toBeNull();

    const res = await signIn(PASSWORD);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/console/");
    const raw = res.headers.get("set-cookie") ?? "";
    expect(raw.startsWith(`${SESSION_COOKIE}=`)).toBe(true);
    for (const flag of ["Path=/", "Secure", "HttpOnly", "SameSite=Strict", `Max-Age=${30 * 86_400}`]) {
      expect(raw).toContain(flag);
    }
    expect(raw).not.toContain("Domain=");
    expect(events.filter((e) => e.event === "console_sign_in").map((e) => e.ok)).toEqual([false, true]);
  });

  it("with a session: serves the console, reads and writes, and logs the change as signed-in", async () => {
    const cookie = sessionFrom(await signIn(PASSWORD));
    const page = await fetch(`${base}/console/`, { headers: { cookie } });
    expect(page.status).toBe(200);
    expect(page.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    const sites = (await (await fetch(`${base}/admin/api/sites`, { headers: { cookie } })).json()) as {
      signedIn?: boolean;
    };
    expect(sites.signedIn).toBe(true);

    const put = await fetch(`${base}/admin/api/sites/northfield/switches`, {
      method: "PUT",
      headers: { cookie, origin, "content-type": "application/json" },
      body: JSON.stringify({ switches: { "size-advice": false } }),
    });
    expect(put.status).toBe(200);
    expect(router.state.changes("northfield")[0]?.via).toBe("signed-in");

    const foreign = await fetch(`${base}/admin/api/sites/northfield/reset`, {
      method: "POST",
      headers: { cookie, origin: "https://evil.example", "content-type": "application/json" },
      body: "{}",
    });
    expect(foreign.status).toBe(403);
    await fetch(`${base}/admin/api/sites/northfield/reset`, {
      method: "POST",
      headers: { cookie, origin, "content-type": "application/json" },
      body: "{}",
    });
  });

  it("refuses a tampered or expired cookie", async () => {
    const cookie = sessionFrom(await signIn(PASSWORD));
    const tampered = `${cookie.slice(0, -2)}xx`;
    expect((await fetch(`${base}/admin/api/sites`, { headers: { cookie: tampered } })).status).toBe(401);
    const saved = now;
    now += 31 * 86_400_000;
    expect((await fetch(`${base}/admin/api/sites`, { headers: { cookie } })).status).toBe(401);
    now = saved;
  });

  it("signs out with a POST from the console only", async () => {
    const cookie = sessionFrom(await signIn(PASSWORD));
    expect((await fetch(`${base}/console/sign-out`, { headers: { cookie } })).status).toBe(405);
    const out = await fetch(`${base}/console/sign-out`, {
      method: "POST",
      headers: { cookie, origin, "content-type": "application/json" },
      body: "{}",
    });
    expect(out.status).toBe(200);
    expect(out.headers.get("set-cookie")).toContain("Max-Age=0");
  });

  it("after 5 wrong passwords, refuses even the right one until the window passes", async () => {
    ip = "9.9.9.9";
    for (let i = 0; i < 5; i++) await signIn("wrong");
    const locked = await signIn(PASSWORD);
    expect(locked.headers.get("location")).toBe("/console/sign-in?m=wait");
    expect(locked.headers.get("set-cookie")).toBeNull();
    expect(Number(locked.headers.get("retry-after"))).toBeGreaterThan(0);
    now += 15 * 60_000 + 1000;
    expect((await signIn(PASSWORD)).headers.get("location")).toBe("/console/");
  });
});
