// Signed-in console on the public port (DC6, specs/demo-console/04-access-and-showcase.md).
//
// With CONSOLE_PUBLIC=on, /console/* and /admin/api/* on the public port go through this gate. One
// password (stored only as a scrypt hash in a Fly secret) signs Taylor in; a signed cookie keeps him
// signed in. Without a valid session the UI redirects to the sign-in page and every API route answers
// 401, writes included. The private admin port is unchanged and needs no sign-in (break-glass route).
//
//   GET  /console/sign-in    the sign-in page
//   POST /console/sign-in    form post: password -> session cookie, 303 to /console/
//   POST /console/sign-out   JSON post from the console: clears the cookie
//
// Brute force: 5 failures per client per 15 minutes, then refused (even with the right password)
// until the window passes; beyond 20 failures an hour from everyone, each attempt must wait a growing
// delay (capped at a minute). Counters live in memory only. No IPs are logged or stored on disk.
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";
import { CONSOLE_DIR } from "./console-ui.ts";

export const SESSION_COOKIE = "__Host-console_session";
const SIGN_IN = "/console/sign-in";
const SIGN_OUT = "/console/sign-out";
const MAX_FORM = 2048;

/* ---------- password hashing (scrypt, node:crypto only) ---------- */

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 32 } as const;
const b64 = (b: Buffer) => b.toString("base64url");

/** `scrypt$N$r$p$salt$hash`, base64url. */
export function hashPassword(password: string, salt: Buffer = randomBytes(16)): string {
  const { N, r, p, keylen } = SCRYPT;
  const hash = scryptSync(password, salt, keylen, { N, r, p });
  return ["scrypt", N, r, p, b64(salt), b64(hash)].join("$");
}

export function verifyPassword(password: string, stored: string): boolean {
  const [kind, n, r, p, salt, hash] = stored.split("$");
  if (kind !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64url");
  const N = Number(n);
  const R = Number(r);
  const P = Number(p);
  if (!expected.length || ![N, R, P].every((x) => Number.isInteger(x) && x > 0)) return false;
  try {
    const got = scryptSync(password, Buffer.from(salt, "base64url"), expected.length, {
      N,
      r: R,
      p: P,
      maxmem: 64 * 1024 * 1024,
    });
    return timingSafeEqual(got, expected);
  } catch {
    return false;
  }
}

/** A random password for the operator: 24 characters from an unambiguous alphabet (about 135 bits). */
export function generatePassword(length = 24): string {
  const alphabet = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 56 symbols, no 0/O/1/l/I
  let out = "";
  while (out.length < length) {
    for (const byte of randomBytes(length * 2)) {
      if (byte < 224 && out.length < length) out += alphabet[byte % 56]; // 224 = 4 × 56: no modulo bias
    }
  }
  return out;
}

/* ---------- session cookie (HMAC-SHA256 signed, no server-side store) ---------- */

interface Session {
  iat: number;
  exp: number;
  v: 1;
}

export function signSession(key: string, now: number, days: number): string {
  const body = b64(Buffer.from(JSON.stringify({ iat: now, exp: now + days * 86_400_000, v: 1 } satisfies Session)));
  return `${body}.${b64(createHmac("sha256", key).update(body).digest())}`;
}

export function verifySession(key: string, token: string | undefined, now: number): boolean {
  if (!token || token.length > 512) return false;
  const [body, mac] = token.split(".");
  if (!body || !mac) return false;
  const expected = createHmac("sha256", key).update(body).digest();
  const got = Buffer.from(mac, "base64url");
  if (got.length !== expected.length || !timingSafeEqual(got, expected)) return false;
  try {
    const s = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Partial<Session>;
    return s.v === 1 && typeof s.exp === "number" && s.exp > now && typeof s.iat === "number" && s.iat <= now;
  } catch {
    return false;
  }
}

function readCookie(req: IncomingMessage, name: string): string | undefined {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return undefined;
}

/* ---------- brute-force limits ---------- */

export class SignInLimiter {
  private readonly perClient = new Map<string, number[]>();
  private global: number[] = [];
  private readonly now: () => number;
  private readonly perClientMax = 5;
  private readonly windowMs = 15 * 60_000;
  private readonly globalMax = 20;
  constructor(now: () => number) {
    this.now = now;
  }

  /** Seconds to wait before this client may try again, or 0. */
  wait(client: string): number {
    const t = this.now();
    const mine = (this.perClient.get(client) ?? []).filter((x) => t - x < this.windowMs);
    if (mine.length) this.perClient.set(client, mine);
    else this.perClient.delete(client);
    if (mine.length >= this.perClientMax) return Math.ceil(((mine[0] ?? t) + this.windowMs - t) / 1000);
    this.global = this.global.filter((x) => t - x < 3_600_000);
    const over = this.global.length - this.globalMax;
    if (over >= 0) {
      const delay = Math.min(60_000, 1000 * 2 ** over);
      const since = t - (this.global.at(-1) ?? 0);
      if (since < delay) return Math.ceil((delay - since) / 1000);
    }
    return 0;
  }

  fail(client: string): void {
    const t = this.now();
    this.perClient.set(client, [...(this.perClient.get(client) ?? []), t]);
    this.global.push(t);
    // Bound memory: forget the oldest clients beyond 10,000.
    while (this.perClient.size > 10_000) {
      const oldest = this.perClient.keys().next().value;
      if (oldest === undefined) break;
      this.perClient.delete(oldest);
    }
  }

  succeed(client: string): void {
    this.perClient.delete(client);
  }
}

/* ---------- the gate ---------- */

export interface ConsoleAccessOptions {
  /** The admin handler (API and console UI), built for the public port: via "signed-in", allowedOrigins [publicOrigin]. */
  admin: (req: IncomingMessage, res: ServerResponse) => Promise<void>;
  /** `scrypt$...` from `pnpm console:password`. */
  passwordHash: string;
  /** HMAC key for session cookies, at least 32 characters. Rotating it signs every session out. */
  sessionKey: string;
  /** The public origin, e.g. https://dry-water-8759.fly.dev. Form posts must come from it. */
  publicOrigin: string;
  /** Rate-limit key for a request (the client IP, read the same way as the MCP rate limiter). */
  clientKey: (req: IncomingMessage) => string;
  /** How long a session lasts. Default 30. */
  sessionDays?: number;
  now?: () => number;
  /** Sign-in events (no IPs), for the server log. */
  log?: (event: { event: "console_sign_in" | "console_sign_out"; ok: boolean; reason?: string }) => void;
  /** Folder with sign-in.html and console.css. Default: apps/console/public. */
  dir?: string;
}

// "same-origin", not "no-referrer": with no-referrer, browsers send `Origin: null` on form posts, and
// the Origin check would refuse every sign-in.
const HEADERS = {
  "x-robots-tag": "noindex, nofollow",
  "referrer-policy": "same-origin",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
} as const;

const SIGN_IN_CSP =
  "default-src 'none'; style-src 'self'; img-src 'self' data:; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";

const MESSAGES: Record<string, string> = {
  failed: "That password didn't work.",
  wait: "Too many tries. Wait a few minutes, then try again.",
  out: "You're signed out.",
};

const isConsolePath = (p: string) =>
  p === "/console" || p.startsWith("/console/") || p === "/admin/api" || p.startsWith("/admin/api/");

/** Returns a handler for the public port: resolves true when it answered the request. */
export function createConsoleAccess(o: ConsoleAccessOptions) {
  if (!o.passwordHash.startsWith("scrypt$"))
    throw new Error("CONSOLE_PASSWORD_HASH must come from `pnpm console:password`.");
  if (o.sessionKey.length < 32) throw new Error("CONSOLE_SESSION_KEY must be at least 32 characters.");
  const now = o.now ?? Date.now;
  const days = o.sessionDays ?? 30;
  const origin = new URL(o.publicOrigin).origin;
  const limiter = new SignInLimiter(now);
  const page = readFileSync(join(o.dir ?? CONSOLE_DIR, "sign-in.html"), "utf8");

  const signedIn = (req: IncomingMessage) => verifySession(o.sessionKey, readCookie(req, SESSION_COOKIE), now());
  const cookie = (value: string, maxAge: number) =>
    `${SESSION_COOKIE}=${value}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${maxAge}`;

  const redirect = (res: ServerResponse, to: string, extra: Record<string, string> = {}) => {
    res.writeHead(303, { ...HEADERS, location: to, "cache-control": "no-store", ...extra });
    res.end();
  };
  const json = (res: ServerResponse, status: number, body: unknown, extra: Record<string, string> = {}) => {
    res.writeHead(status, { ...HEADERS, "content-type": "application/json", "cache-control": "no-store", ...extra });
    res.end(JSON.stringify(body));
  };
  const signInPage = (res: ServerResponse, status: number, msg?: string) => {
    const text = msg && Object.hasOwn(MESSAGES, msg) ? MESSAGES[msg] : "";
    // The message is one of three fixed strings: nothing from the request reaches the page.
    const html = page.replace("<!--message-->", text ? `<p class="signin-msg" role="alert">${text}</p>` : "");
    res.writeHead(status, {
      ...HEADERS,
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "content-security-policy": SIGN_IN_CSP,
    });
    res.end(html);
  };

  async function readForm(req: IncomingMessage): Promise<URLSearchParams | undefined> {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const c of req) {
      size += (c as Buffer).length;
      if (size > MAX_FORM) return undefined;
      chunks.push(c as Buffer);
    }
    return new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
  }

  return async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
    const url = new URL(req.url ?? "/", "http://public.local");
    const path = url.pathname;
    if (!isConsolePath(path)) return false;

    if (path === SIGN_IN && (req.method === "GET" || req.method === "HEAD")) {
      if (signedIn(req)) redirect(res, "/console/");
      else signInPage(res, 200, url.searchParams.get("m") ?? undefined);
      return true;
    }

    if (path === SIGN_IN && req.method === "POST") {
      // Browsers always send Origin on a form POST: require ours (login CSRF).
      if (req.headers.origin !== origin) {
        json(res, 403, { error: "forbidden_origin" });
        return true;
      }
      if (!(req.headers["content-type"] ?? "").startsWith("application/x-www-form-urlencoded")) {
        json(res, 415, { error: "Send the sign-in form." });
        return true;
      }
      const client = o.clientKey(req);
      const wait = limiter.wait(client);
      if (wait > 0) {
        o.log?.({ event: "console_sign_in", ok: false, reason: "rate_limited" });
        redirect(res, `${SIGN_IN}?m=wait`, { "retry-after": String(wait) });
        return true;
      }
      const form = await readForm(req);
      const password = form?.get("password") ?? "";
      if (!password || password.length > 256 || !verifyPassword(password, o.passwordHash)) {
        limiter.fail(client);
        o.log?.({ event: "console_sign_in", ok: false, reason: "wrong_password" });
        redirect(res, `${SIGN_IN}?m=failed`);
        return true;
      }
      limiter.succeed(client);
      o.log?.({ event: "console_sign_in", ok: true });
      redirect(res, "/console/", { "set-cookie": cookie(signSession(o.sessionKey, now(), days), days * 86_400) });
      return true;
    }

    // The stylesheet is shared with the sign-in page, so it is the one file served without a session.
    if (path === "/console/console.css" && req.method === "GET") {
      res.setHeader("x-robots-tag", HEADERS["x-robots-tag"]);
      await o.admin(req, res);
      return true;
    }

    // Everything below needs a session.
    if (!signedIn(req)) {
      if (path.startsWith("/admin/api")) json(res, 401, { error: "sign_in_required" });
      else redirect(res, SIGN_IN);
      return true;
    }

    if (path === SIGN_OUT) {
      if (req.method !== "POST" || req.headers.origin !== origin) {
        json(res, req.method === "POST" ? 403 : 405, { error: "Sign out with a POST from the console." });
        return true;
      }
      o.log?.({ event: "console_sign_out", ok: true });
      json(res, 200, { signedOut: true, next: `${SIGN_IN}?m=out` }, { "set-cookie": cookie("", 0) });
      return true;
    }

    for (const [k, v] of Object.entries(HEADERS)) res.setHeader(k, v);
    await o.admin(req, res);
    return true;
  };
}

/** Client key for the sign-in limiter, read like the MCP rate limiter reads it (server.ts). */
export function clientKeyFrom(opts: { trustProxy?: boolean; clientIpHeader?: string }) {
  return (req: IncomingMessage): string => {
    if (opts.trustProxy && opts.clientIpHeader) {
      const v = req.headers[opts.clientIpHeader.toLowerCase()];
      const ip = (Array.isArray(v) ? v[0] : v)?.trim();
      if (ip) return ip;
    } else if (opts.trustProxy) {
      const fwd = req.headers["x-forwarded-for"];
      const last = (Array.isArray(fwd) ? fwd.join(",") : (fwd ?? ""))
        .split(",")
        .map((h) => h.trim())
        .filter(Boolean)
        .at(-1);
      if (last) return last;
    }
    return req.socket.remoteAddress ?? "unknown";
  };
}
