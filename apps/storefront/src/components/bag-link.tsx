"use client";
// Header "Bag" with the item count. It opens the bag drawer; without JavaScript the link still opens the
// checkout page for this browser's bag in the shopper's market (or the checkout page's empty state).
import { bagHref, openBag, useBag } from "@/lib/bag";
import { BagMark } from "./icons";
import { useMarket, useMarketHref } from "./market";

export function BagLink() {
  const country = useMarket();
  const bag = useBag(country);
  const empty = useMarketHref("/checkout");
  return (
    <a
      href={bag ? bagHref(bag.id, country) : empty}
      className="head-act head-bag"
      aria-haspopup="dialog"
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        openBag();
      }}
      aria-label={bag ? `Bag, ${bag.count} ${bag.count === 1 ? "item" : "items"}` : "Bag"}
    >
      <BagMark className="ico" />
      <span className="lbl">Bag</span>
      {bag && (
        <span className="bag-n" aria-hidden="true">
          {bag.count}
        </span>
      )}
    </a>
  );
}
