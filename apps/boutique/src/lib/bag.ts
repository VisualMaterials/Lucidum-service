// The demo bag kept in this browser (localStorage). No server, no order, no payment.
export interface BagLine {
  id: string;
  sku: string;
  qty: number;
}
const KEY = "sf:bag";

export function readBag(): BagLine[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]") as BagLine[];
    return Array.isArray(v) ? v.filter((l) => l && typeof l.sku === "string" && l.qty > 0) : [];
  } catch {
    return [];
  }
}
export function writeBag(lines: BagLine[]) {
  localStorage.setItem(KEY, JSON.stringify(lines));
  window.dispatchEvent(new Event("sf:bag"));
}
export function addToBag(id: string, sku: string, qty = 1) {
  const lines = readBag();
  const hit = lines.find((l) => l.sku === sku);
  if (hit) hit.qty = Math.min(10, hit.qty + qty);
  else lines.push({ id, sku, qty });
  writeBag(lines);
}
