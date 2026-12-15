"use client";
// Header "Bag" with the item count. It opens the checkout page for this browser's bag in the shopper's
// market (the bag drawer replaces this in S5); with no bag it opens the checkout page's empty state.
import { bagHref, useBag } from "@/lib/bag";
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
