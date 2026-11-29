// The "degraded" catalogue for the data-quality experiment (spec 03). It is
// derived from the full catalogue by fixed rules, so both conditions always
// describe the same products, SKUs, prices and stock:
//
//   attributes      -> {}                    (missing attributes)
//   tags            -> []                    (treated as attributes)
//   title           -> "<brand> <category>"  (vague titles, e.g. "Northfield jackets")
//   shipping        -> []                    (no shipping data)
//   image_alt       -> "Product image"       (the old alt text repeats the title)
//
// Unchanged: id, brand, category, description, url, image_url, variants,
// returns_policy. Note that an item with no shipping entries is, per
// contracts/README.md, not shipped anywhere: availability and shipping calls
// return UNSUPPORTED_COUNTRY. That is the honest server behaviour for a feed
// with no shipping data, and is part of what the experiment measures.
import type { Catalog } from "@agent-ready/contracts";

export function degradeCatalog(full: Catalog): Catalog {
  return {
    ...full,
    items: full.items.map((item) => ({
      ...item,
      title: `${item.brand} ${item.category}`,
      tags: [],
      attributes: {},
      image_alt: "Product image",
      shipping: [],
    })),
  };
}
