// The shop's filters must give the same answer as the search_products tool, so "same results your assistant
// sees" is checked, not claimed. Ranking is the tool's own function; the filters are compared here.
import { loadCatalog } from "@agent-ready/catalog-core";
import { fixedClock, rank } from "@agent-ready/server";
import { describe, expect, it } from "vitest";
// The tool class itself, from source: it is not part of the server package's public exports.
import { CatalogTools } from "../../server/src/tools.ts";
import { type Country, currencyFor } from "../src/lib/format";
import {
  applyFilters,
  filtersFromParams,
  filtersToParams,
  NO_FILTERS,
  priceSteps,
  type ShopFilters,
  sizeOptions,
  sortItems,
} from "../src/lib/shop";

const catalog = loadCatalog();
const items = catalog.items;
const dispatch = catalog.store.dispatch;

const QUERIES = ["jacket", "waterproof", "tent", "hiking", "camping", "boots", "warm hat", "stove gas", "merino"];
const INSTANTS = ["2026-12-07T10:00:00Z", "2026-12-07T20:00:00Z", "2026-12-11T15:00:00Z", "2026-12-24T15:00:00Z"];
const COUNTRIES: Country[] = ["GB", "US", "DE"];

describe("shop filters agree with search_products", () => {
  for (const at of INSTANTS) {
    const tools = new CatalogTools(catalog, fixedClock(at));
    const now = Date.parse(at);
    for (const country of COUNTRIES) {
      it(`${country} at ${at}`, () => {
        const day = (n: number) => new Date(now + n * 86_400_000).toISOString().slice(0, 10);
        const cases: ShopFilters[] = [
          NO_FILTERS,
          { ...NO_FILTERS, available: true },
          { ...NO_FILTERS, maxPrice: 100 },
          { ...NO_FILTERS, available: true, maxPrice: 150 },
          { ...NO_FILTERS, arriveBy: day(1) },
          { ...NO_FILTERS, arriveBy: day(2) },
          { ...NO_FILTERS, arriveBy: day(5), maxPrice: 200 },
          { ...NO_FILTERS, arriveBy: day(12) },
        ];
        for (const f of cases) {
          const where = f.available || f.arriveBy ? { ship_to_country: country } : { currency: currencyFor(country) };
          for (const query of QUERIES) {
            const tool = tools
              .searchProducts({
                query,
                limit: 50,
                filters: {
                  ...where,
                  ...(f.available ? { in_stock_only: true } : {}),
                  ...(f.maxPrice !== undefined ? { max_price: f.maxPrice } : {}),
                  ...(f.arriveBy ? { arrive_by: f.arriveBy } : {}),
                },
              })
              .output.results.map((r) => r.id);
            const shop = rank(applyFilters(items, f, { country, now, dispatch }), query).map((r) => r.item.id);
            expect(shop, `${query} ${JSON.stringify(f)}`).toEqual(tool);
          }
        }
      });
    }
  }
});

describe("shop helpers", () => {
  it("offers only sizes the catalogue has, in catalogue order", () => {
    const jackets = items.filter((i) => i.category === "jackets");
    expect(sizeOptions(jackets)).toEqual(["S", "M", "L", "XL"]);
    // a size counts only while some variant in it is in stock: the women's Fellside M is sold out
    const m = applyFilters(jackets, { ...NO_FILTERS, sizes: ["M"] }, { country: "GB", now: 0, dispatch });
    expect(m.map((i) => i.id)).toEqual(["nf-002", "nf-003", "nf-004"]);
  });

  it("sorts by price in the shopper's currency and by weight", () => {
    const camping = items.filter((i) => i.category === "camping");
    expect(sortItems(camping, "price-asc", "GB")[0]?.id).toBe("nf-017");
    expect(sortItems(camping, "price-desc", "US")[0]?.id).toBe("nf-011");
    expect(sortItems(camping, "lightest", "GB")[0]?.id).toBe("nf-016");
  });

  it("only offers price steps that split the items", () => {
    expect(
      priceSteps(
        items.filter((i) => i.category === "jackets"),
        "GB",
      ),
    ).toEqual([100, 150, 200]);
  });

  it("round-trips filters through the URL and ignores junk", () => {
    const f: ShopFilters = { sizes: ["M", "UK 9"], maxPrice: 150, available: true, arriveBy: "2026-12-10" };
    const p = filtersToParams(f, "price-asc", new URLSearchParams("m=DE"));
    expect(p.get("m")).toBe("DE");
    expect(filtersFromParams(p)).toEqual({ filters: f, sort: "price-asc" });
    const junk = filtersFromParams(new URLSearchParams("max=-3&by=tomorrow&sort=rm -rf&wt=x"));
    expect(junk).toEqual({ filters: NO_FILTERS, sort: "featured" });
  });
});
