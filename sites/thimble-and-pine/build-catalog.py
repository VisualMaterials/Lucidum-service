"""Builds catalog.json for Thimble & Pine, a fictional rival store for the agent shopper lab
(specs/agent-lab/01-rival-stores-and-briefs.md).

Character: the cheaper everyday shop. Lower prices than Sorrel & Fig and a good fragrance-free,
vegan range, but fewer gift services: gift wrap is paid or not offered, there is no next-day
delivery, the cut-off is midday, and it doesn't ship to the US.

Every product, price, ingredient and policy here is invented. Text-only store: every item uses
one placeholder image. Run: python3 sites/thimble-and-pine/build-catalog.py && pnpm biome format --write sites/thimble-and-pine
"""

import json
import math
from pathlib import Path

HERE = Path(__file__).parent
SITE = "https://thimble-and-pine.example"
SORREL = json.loads((HERE / "../sorrel-and-fig/catalog.json").read_text())


# Same fixed multipliers as Northfield and Sorrel & Fig (USD = GBP x 1.27, EUR = GBP x 1.17, rounded down to .99).
def prices(gbp):
    return [
        {"amount": f"{gbp:.2f}", "currency": "GBP"},
        {"amount": f"{math.floor(gbp * 1.27) + 0.99:.2f}", "currency": "USD"},
        {"amount": f"{math.floor(gbp * 1.17) + 0.99:.2f}", "currency": "EUR"},
    ]


def shipping():
    return [
        {"country": "GB", "service": "Standard", "price": {"amount": "2.95", "currency": "GBP"}, "min_days": 3, "max_days": 5},
        {"country": "IE", "service": "Standard", "price": {"amount": "5.95", "currency": "EUR"}, "min_days": 5, "max_days": 8},
    ]


RETURNS = "Unopened items can be returned within 14 days of delivery. Return postage is paid by the customer."
NO_WRAP = "not offered"
PAID_WRAP = "paid, £3.50"
NA = "not applicable"

# id, title, category, subcategory, gbp, description, tags, attributes, stock
P = [
    ("tp-001", "Oat Milk Face Cream, 50ml", "beauty", "skincare", 14,
     "A plain, soothing day cream with oat milk for dry or sensitive skin. No added fragrance.",
     ["face cream", "skincare", "for mum", "under £15"],
     {"skin_type": "dry, sensitive", "vegan": "yes", "fragrance_free": "yes", "size": "50ml"}, 30),
    ("tp-002", "Gentle Gel Cleanser, 150ml", "beauty", "skincare", 9,
     "A low-foam gel cleanser for every skin type. No added fragrance.",
     ["cleanser", "skincare", "under £10"],
     {"skin_type": "all", "vegan": "yes", "fragrance_free": "yes", "size": "150ml"}, 40),
    ("tp-003", "Rosehip Face Oil, 30ml", "beauty", "skincare", 19,
     "A simple rosehip face oil with a light rose scent, for skin that feels dry by evening.",
     ["face oil", "skincare", "for her", "under £20"],
     {"skin_type": "dry, normal", "vegan": "yes", "fragrance_free": "no", "size": "30ml", "scent_family": "rose"}, 18),
    ("tp-004", "Shea Lip Balm, pair", "beauty", "lips", 6,
     "Two tins of shea and beeswax lip balm with a hint of vanilla.",
     ["lips", "stocking filler", "under £10"],
     {"skin_type": NA, "vegan": "no (beeswax)", "fragrance_free": "no", "size": "2 x 15g", "scent_family": "vanilla"}, 50),
    ("tp-005", "Unscented Hand Cream, 75ml", "beauty", "bath and body", 8,
     "A thick, fast-absorbing hand cream for dry hands. No added fragrance.",
     ["hand cream", "stocking filler", "under £10", "for teachers"],
     {"skin_type": "dry", "vegan": "yes", "fragrance_free": "yes", "size": "75ml"}, 35),
    ("tp-006", "Lavender Bath Salts, 500g", "beauty", "bath and body", 12,
     "Coarse sea salt and magnesium with lavender oil, in a resealable pouch.",
     ["bath", "relaxing", "for mum", "under £15"],
     {"skin_type": NA, "vegan": "yes", "fragrance_free": "no", "size": "500g", "scent_family": "lavender"}, 22),
    ("tp-007", "Cocoa Body Butter, 200ml", "beauty", "bath and body", 11,
     "A rich cocoa and shea body butter for dry skin, in a recycled tub.",
     ["body", "bath", "for her", "under £15"],
     {"skin_type": "dry", "vegan": "yes", "fragrance_free": "no", "size": "200ml", "scent_family": "cocoa"}, 16),
    ("tp-008", "Unscented Bath Oil, 100ml", "beauty", "bath and body", 10,
     "A light bath oil of sunflower and oat oils for dry or sensitive skin. No added fragrance.",
     ["bath", "relaxing", "under £10"],
     {"skin_type": "dry, sensitive", "vegan": "yes", "fragrance_free": "yes", "size": "100ml"}, 20),
    ("tp-009", "Cotton Sleep Mask", "beauty", "sleep", 9,
     "A padded cotton sleep mask with an adjustable strap.",
     ["sleep", "travel", "stocking filler", "under £10"],
     {"skin_type": NA, "vegan": "yes", "fragrance_free": "yes", "size": "one size", "material": "cotton"}, 25),
    ("tp-010", "Bamboo Face Cloths, set of 5", "beauty", "skincare", 7,
     "Five soft bamboo face cloths in natural colours.",
     ["skincare", "stocking filler", "under £10"],
     {"skin_type": "all", "vegan": "yes", "fragrance_free": "yes", "size": "25 x 25cm each", "material": "bamboo viscose"}, 45),
    ("tp-011", "Fig & Amber Candle, travel tin", "home", "fragrance", 12,
     "A soy wax candle in a lidded tin with a warm fig and amber scent. About 25 hours.",
     ["candle", "home fragrance", "stocking filler", "under £15"],
     {"skin_type": NA, "vegan": "yes", "fragrance_free": "no", "size": "200g", "scent_family": "fig, amber",
      "burn_time_hours": "25", "wax": "soy"}, 28),
    ("tp-012", "Pine & Cedar Candle, glass jar", "home", "fragrance", 18,
     "A soy wax candle in a clear glass jar with a fresh pine and cedar scent. About 45 hours.",
     ["candle", "home fragrance", "housewarming", "under £20"],
     {"skin_type": NA, "vegan": "yes", "fragrance_free": "no", "size": "300g", "scent_family": "pine, woody",
      "burn_time_hours": "45", "wax": "soy"}, 14),
    ("tp-013", "Lemon Verbena Reed Diffuser, 100ml", "home", "fragrance", 15,
     "A small reed diffuser with a bright lemon verbena scent. About 6 weeks.",
     ["diffuser", "home fragrance", "housewarming", "under £20"],
     {"skin_type": NA, "vegan": "yes", "fragrance_free": "no", "size": "100ml", "scent_family": "citrus", "lasts_weeks": "6"}, 12),
    ("tp-014", "Stoneware Mug", "home", "ceramics", 9,
     "A plain glazed stoneware mug that holds a big tea.",
     ["mug", "ceramics", "for dad", "under £10"],
     {"skin_type": NA, "vegan": "yes", "fragrance_free": "yes", "size": "350ml", "material": "stoneware"}, 30),
    ("tp-015", "Glass Bud Vase", "home", "living", 10,
     "A small recycled-glass bud vase in soft green.",
     ["vase", "housewarming", "under £10"],
     {"skin_type": NA, "vegan": "yes", "fragrance_free": "yes", "size": "15cm tall", "material": "recycled glass"}, 0),
    ("tp-016", "Cotton Napkins, set of 4", "home", "table", 14,
     "Four washed cotton napkins in oatmeal.",
     ["table", "hosting", "housewarming", "under £15"],
     {"skin_type": NA, "vegan": "yes", "fragrance_free": "yes", "size": "40 x 40cm", "material": "cotton"}, 20),
    ("tp-017", "Printed Tea Towels, pair", "home", "kitchen", 8,
     "Two cotton tea towels with a simple leaf print.",
     ["kitchen", "stocking filler", "housewarming", "under £10"],
     {"skin_type": NA, "vegan": "yes", "fragrance_free": "yes", "size": "50 x 70cm", "material": "cotton"}, 40),
    ("tp-018", "Wool-blend Throw", "home", "living", 45,
     "A soft wool and acrylic blend throw in a grey herringbone.",
     ["throw", "living", "cosy", "for mum"],
     {"skin_type": NA, "vegan": "no (wool)", "fragrance_free": "yes", "size": "130 x 170cm",
      "material": "50% wool, 50% acrylic"}, 9),
    ("tp-019", "Kraft Notebook, A5", "gifts", "stationery", 5,
     "A plain kraft-covered A5 notebook with 120 lined pages.",
     ["notebook", "stationery", "for teachers", "under £10"],
     {"skin_type": NA, "vegan": "yes", "fragrance_free": "yes", "size": "A5", "pages": "120 lined"}, 60),
    ("tp-020", "Thank You Cards, set of 8", "gifts", "stationery", 6,
     "Eight blank cards printed with 'thank you', with kraft envelopes.",
     ["cards", "stationery", "thank you", "for teachers", "under £10"],
     {"skin_type": NA, "vegan": "yes", "fragrance_free": "yes", "size": "A6"}, 50),
    ("tp-021", "Pamper Gift Set", "gifts", "gift sets", 24,
     "Lavender bath salts, a cocoa body butter and two bamboo face cloths in a kraft box.",
     ["gift set", "bath", "self-care", "for mum", "birthday", "under £25"],
     {"skin_type": "dry", "vegan": "yes", "fragrance_free": "no", "size": "3 items",
      "contents": "tp-006 bath salts (250g), tp-007 body butter (100ml), 2 bamboo face cloths"}, 15),
    ("tp-022", "Mini Candle Trio", "gifts", "gift sets", 20,
     "Three small soy candles: fig and amber, pine and cedar, lemon verbena.",
     ["gift set", "candle", "housewarming", "under £20"],
     {"skin_type": NA, "vegan": "yes", "fragrance_free": "no", "size": "3 x 80g", "wax": "soy"}, 12),
    ("tp-023", "Fragrance-free Skincare Trio", "gifts", "gift sets", 28,
     "The gel cleanser, oat milk face cream and unscented hand cream in a box, for sensitive skin.",
     ["gift set", "skincare", "for a friend", "under £30"],
     {"skin_type": "sensitive, dry", "vegan": "yes", "fragrance_free": "yes", "size": "3 items",
      "contents": "tp-002 cleanser, tp-001 face cream, tp-005 hand cream"}, 10),
]

# Paid wrap on the gift sets and candles; nothing else can be wrapped.
WRAPPABLE = {"tp-011", "tp-012", "tp-021", "tp-022", "tp-023"}


def item(p):
    pid, title, category, sub, gbp, desc, tags, attrs, stock = p
    attributes = {"subcategory": sub, "gift_wrap": PAID_WRAP if pid in WRAPPABLE else NO_WRAP, **attrs}
    return {
        "id": pid,
        "title": title,
        "brand": "Thimble & Pine",
        "category": category,
        "description": desc,
        "tags": tags,
        "attributes": attributes,
        "url": f"{SITE}/products/{pid}",
        "image_url": f"{SITE}/placeholder.svg",
        "image_alt": "Placeholder image: this fictional lab store has no product photos",
        "variants": [{"sku": pid.upper(), "title": "One size", "options": {}, "prices": prices(gbp), "stock": stock}],
        "shipping": shipping(),
        "returns_policy": RETURNS,
    }


dispatch = {
    **SORREL["store"]["dispatch"],
    "cutoff_local": "12:00",
    "dispatch_weekdays": [1, 2, 3, 4, 5],
}
catalog = {
    "schema_version": "1",
    "store": {
        "name": "Thimble & Pine (fictional)",
        "base_url": SITE,
        "markets": [{"country": "GB", "currency": "GBP"}, {"country": "IE", "currency": "EUR"}],
        "dispatch": dispatch,
    },
    "items": [item(p) for p in P],
}
(HERE / "catalog.json").write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n")
print(f"wrote {len(P)} items")
