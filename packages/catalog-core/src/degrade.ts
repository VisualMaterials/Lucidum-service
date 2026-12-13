// The "degraded" catalogue for the data-quality experiment (spec 03). It is
// derived from the full catalogue by fixed rules, so both conditions always
// describe the same products, SKUs, prices and stock:
//
//   attributes      -> {}                    (missing attributes)
//   tags            -> []                    (treated as attributes)
//   title           -> "<brand> <category>"  (vague titles, e.g. "Northfield jackets")
//   shipping        -> []                    (no shipping data)
//   image_alt       -> "Product image"       (the old alt text repeats the title)
//   fit, compatibility, kit_role       -> removed (phase 2 item data, spec 07)
//   store.dispatch, store.size_charts  -> removed (no arrival dates or size charts)
//
// Unchanged: id, brand, category, description, url, image_url, variants,
// returns_policy. Note that an item with no shipping entries is, per
// contracts/README.md, not shipped anywhere: availability and shipping calls
// return UNSUPPORTED_COUNTRY. That is the honest server behaviour for a feed
// with no shipping data, and is part of what the experiment measures.
import type { Catalog } from "@agent-ready/contracts";

export function degradeCatalog(full: Catalog): Catalog {
  const { dispatch: _dispatch, size_charts: _sizeCharts, ...store } = full.store;
  return {
    ...full,
    store,
    items: full.items.map(({ fit: _fit, compatibility: _compat, kit_role: _role, ...item }) => ({
      ...item,
      title: `${item.brand} ${item.category}`,
      tags: [],
      attributes: {},
      image_alt: "Product image",
      shipping: [],
    })),
  };
}
