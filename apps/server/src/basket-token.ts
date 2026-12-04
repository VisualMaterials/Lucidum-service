/**
 * Signed basket handles (spec 04). The basket lives in the handle, not in a database:
 * `nfb1.<payload>.<signature>`, where payload is base64url JSON and signature is
 * HMAC-SHA256 over "nfb1.<payload>" with BASKET_SECRET.
 *
 * This follows MCP's guidance that servers needing cross-call state use
 * server-minted handles passed as ordinary tool arguments (2026-07-28 changelog).
 *
 * The handle holds only SKUs, quantities, ship-to country, arrive-by date and
 * creation time. It never holds prices: those are re-read from the catalogue on
 * every call. The payload is signed, not encrypted: anyone holding the link can
 * read which SKUs are in it, which is fine for a basket and holds no personal data.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Country, IsoDate } from "@agent-ready/contracts";
import { ToolFailure } from "./errors.ts";

export const BASKET_PREFIX = "nfb1";
export const BASKET_MAX_LINES = 20;
export const BASKET_MAX_QUANTITY = 10;
export const BASKET_MAX_HANDLE_LENGTH = 2048;
export const BASKET_TTL_MS = 24 * 60 * 60 * 1000;
/** Shortest BASKET_SECRET accepted: 32 bytes' worth of characters. */
export const BASKET_SECRET_MIN_LENGTH = 32;

export interface BasketState {
  ship_to_country: Country;
  arrive_by?: IsoDate;
  /** Epoch milliseconds. Kept across changes: a basket expires 24 hours after it was created. */
  created_at: number;
  lines: { sku: string; quantity: number }[];
}

/** Compact wire form of BasketState. Field names are short to keep handles small. */
interface Payload {
  c: string;
  a?: string;
  t: number;
  l: [string, number][];
}

/** A random secret for when BASKET_SECRET is not set. Baskets then stop working when the process restarts. */
export const ephemeralBasketSecret = (): string => randomBytes(32).toString("base64url");

const INVALID_MESSAGE =
  "This basket link is not valid. It may have been changed or cut short. Start a new basket with create_basket.";

const invalid = () => new ToolFailure("INVALID_INPUT", INVALID_MESSAGE);

export class BasketSigner {
  private readonly secret: string;

  constructor(secret: string) {
    if (secret.length < BASKET_SECRET_MIN_LENGTH) {
      throw new Error(`BASKET_SECRET must be at least ${BASKET_SECRET_MIN_LENGTH} characters`);
    }
    this.secret = secret;
  }

  private sign(body: string): Buffer {
    return createHmac("sha256", this.secret).update(body).digest();
  }

  encode(state: BasketState): string {
    const payload: Payload = {
      c: state.ship_to_country,
      ...(state.arrive_by ? { a: state.arrive_by } : {}),
      t: Math.floor(state.created_at / 1000),
      l: state.lines.map((l) => [l.sku, l.quantity]),
    };
    const body = `${BASKET_PREFIX}.${Buffer.from(JSON.stringify(payload)).toString("base64url")}`;
    const handle = `${body}.${this.sign(body).toString("base64url")}`;
    if (handle.length > BASKET_MAX_HANDLE_LENGTH) {
      throw new ToolFailure(
        "INVALID_INPUT",
        "This basket is too big to save. Remove a line or start a second basket.",
        { max_handle_length: BASKET_MAX_HANDLE_LENGTH },
      );
    }
    return handle;
  }

  /** Verify and read a handle. Throws INVALID_INPUT for anything tampered or malformed, BASKET_EXPIRED when old. */
  decode(handle: string, nowMs: number): BasketState {
    if (handle.length > BASKET_MAX_HANDLE_LENGTH) throw invalid();
    const parts = handle.split(".");
    if (parts.length !== 3 || parts[0] !== BASKET_PREFIX) throw invalid();
    const [prefix, payloadB64 = "", sigB64 = ""] = parts;
    const expected = this.sign(`${prefix}.${payloadB64}`);
    const given = Buffer.from(sigB64, "base64url");
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw invalid();

    // Signed by us, so well-formed unless the secret leaked; check the shape anyway.
    let p: Payload;
    try {
      p = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as Payload;
    } catch {
      throw invalid();
    }
    const okShape =
      p !== null &&
      typeof p === "object" &&
      typeof p.c === "string" &&
      /^[A-Z]{2}$/.test(p.c) &&
      (p.a === undefined || (typeof p.a === "string" && /^\d{4}-\d{2}-\d{2}$/.test(p.a))) &&
      Number.isInteger(p.t) &&
      Array.isArray(p.l) &&
      p.l.length <= BASKET_MAX_LINES &&
      p.l.every(
        (l) =>
          Array.isArray(l) &&
          typeof l[0] === "string" &&
          Number.isInteger(l[1]) &&
          l[1] >= 1 &&
          l[1] <= BASKET_MAX_QUANTITY,
      );
    if (!okShape) throw invalid();

    const createdAt = p.t * 1000;
    if (nowMs - createdAt > BASKET_TTL_MS) {
      throw new ToolFailure(
        "BASKET_EXPIRED",
        "This basket has expired: baskets last 24 hours. Start a new one with create_basket.",
        { expired_at: new Date(createdAt + BASKET_TTL_MS).toISOString() },
      );
    }
    return {
      ship_to_country: p.c,
      ...(p.a ? { arrive_by: p.a } : {}),
      created_at: createdAt,
      lines: p.l.map(([sku, quantity]) => ({ sku, quantity })),
    };
  }
}
