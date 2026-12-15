"use client";
// The bag (storefront-finish §9, Q2): the shared demo basket, the same signed handle the assistant's
// basket tools use, so a bag started here can be finished in Claude and the reverse. The site keeps only
// the latest handle per delivery country, in localStorage (no cookies, nothing sent anywhere but our own
// /api/basket). The handle expires after 24 hours on the server; an expired one starts a new bag.
import type { Basket } from "@agent-ready/contracts/browser";
import { useEffect, useState } from "react";

/** Where the basket API lives. Empty: this origin (production). Set for a storefront dev server. */
export const API_ORIGIN = process.env.NEXT_PUBLIC_BASKET_API_ORIGIN ?? "";
const KEY = "nf:bag";
const EVENT = "nf:bag";

interface Saved {
  id: string;
  count: number;
  expires_at: string;
}
type Store = Record<string, Saved>;

export class BagError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

function read(): Store {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Store;
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

function current(country: string): Saved | undefined {
  const s = read()[country];
  return s && Date.parse(s.expires_at) > Date.now() ? s : undefined;
}

function save(basket: Basket) {
  const store = read();
  store[basket.ship_to_country] = {
    id: basket.basket_id,
    count: basket.lines.reduce((n, l) => n + l.quantity, 0),
    expires_at: basket.expires_at,
  };
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    // Storage refused (private mode, quota): the bag still works for this page view.
  }
  window.dispatchEvent(new Event(EVENT));
}

async function call(body: Record<string, unknown>): Promise<Basket> {
  let res: Response;
  try {
    res = await fetch(`${API_ORIGIN}/api/basket`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new BagError("NETWORK", "Couldn't reach the store. Check your connection and try again.");
  }
  const out = (await res.json().catch(() => ({}))) as { basket?: Basket; error?: { code?: string; message?: string } };
  if (res.ok && out.basket) return out.basket;
  throw new BagError(out.error?.code ?? "ERROR", out.error?.message ?? "The bag couldn't be updated. Try again.");
}

/** Adds one of `sku` to the bag for `country`, starting a bag when there is none (or it has expired). */
export async function addToBag(country: string, sku: string): Promise<Basket> {
  const saved = current(country);
  let id = saved?.id ?? (await call({ action: "create", ship_to_country: country })).basket_id;
  let basket: Basket;
  try {
    basket = await call({ action: "add", basket_id: id, sku });
  } catch (e) {
    if (!(e instanceof BagError) || e.code !== "BASKET_EXPIRED") throw e;
    id = (await call({ action: "create", ship_to_country: country })).basket_id;
    basket = await call({ action: "add", basket_id: id, sku });
  }
  save(basket);
  return basket;
}

/** The bag as the server holds it now: today's prices, stock and delivery. */
export async function getBag(id: string): Promise<Basket> {
  let res: Response;
  try {
    res = await fetch(`${API_ORIGIN}/api/basket?basket=${encodeURIComponent(id)}`);
  } catch {
    throw new BagError("NETWORK", "Couldn't reach the store. Check your connection and try again.");
  }
  const out = (await res.json().catch(() => ({}))) as { basket?: Basket; error?: { code?: string; message?: string } };
  if (res.ok && out.basket) return out.basket;
  throw new BagError(out.error?.code ?? "ERROR", out.error?.message ?? "Your bag couldn't be loaded. Try again.");
}

/** Sets a line's quantity (0 removes it) and keeps the new handle. */
export async function setLine(id: string, sku: string, quantity: number): Promise<Basket> {
  const basket = await call({ action: "update", basket_id: id, sku, quantity });
  save(basket);
  return basket;
}

/** Forgets the bag for `country`, after its handle has expired on the server. */
export function forgetBag(country: string) {
  const store = read();
  delete store[country];
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    // Nothing stored to forget.
  }
  window.dispatchEvent(new Event(EVENT));
}

const OPEN = "nf:bag-open";
/** Opens the bag drawer, with the basket when the caller already has it. */
export const openBag = (basket?: Basket) => window.dispatchEvent(new CustomEvent(OPEN, { detail: basket }));
export const onOpenBag = (fn: (basket?: Basket) => void) => {
  const h = (e: Event) => fn((e as CustomEvent<Basket | undefined>).detail);
  window.addEventListener(OPEN, h);
  return () => window.removeEventListener(OPEN, h);
};

/** The checkout page for the bag: the same page an assistant's start_checkout link opens. */
export const bagHref = (id: string, country: string) =>
  `/checkout?basket=${encodeURIComponent(id)}${country === "GB" ? "" : `&m=${country}`}`;

/** The bag for `country` as this browser last saw it: its handle and item count. */
export function useBag(country: string): { id: string; count: number } | undefined {
  const [bag, setBag] = useState<Saved | undefined>(undefined);
  useEffect(() => {
    const sync = () => setBag(current(country));
    sync();
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, [country]);
  return bag && bag.count > 0 ? { id: bag.id, count: bag.count } : undefined;
}
