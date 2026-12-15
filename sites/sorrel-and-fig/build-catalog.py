"""Builds catalog.json for the fictional Sorrel & Fig boutique (specs/sites/sorrel-and-fig.md, section 5).

Every product, price, ingredient and policy here is invented. Run: python3 sites/sorrel-and-fig/build-catalog.py && pnpm biome format --write sites/sorrel-and-fig
"""

import json
import math
from pathlib import Path

HERE = Path(__file__).parent
SITE = "https://dry-water-8759.fly.dev/s/sorrel-and-fig"
NORTHFIELD = json.loads((HERE / "../../fixtures/northfield/catalog.json").read_text())

# Same fixed multipliers as Northfield (USD = GBP x 1.27, EUR = GBP x 1.17, rounded down to .99). Not real rates.
def prices(gbp):
    return [
        {"amount": f"{gbp:.2f}", "currency": "GBP"},
        {"amount": f"{math.floor(gbp * 1.27) + 0.99:.2f}", "currency": "USD"},
        {"amount": f"{math.floor(gbp * 1.17) + 0.99:.2f}", "currency": "EUR"},
    ]

def shipping(us=True, extra_days=0):
    out = [
        {"country": "GB", "service": "Standard", "price": {"amount": "3.95", "currency": "GBP"}, "min_days": 2 + extra_days, "max_days": 4 + extra_days},
        {"country": "GB", "service": "Next day", "price": {"amount": "6.95", "currency": "GBP"}, "min_days": 1 + extra_days, "max_days": 1 + extra_days},
        {"country": "IE", "service": "Standard", "price": {"amount": "6.50", "currency": "EUR"}, "min_days": 3 + extra_days, "max_days": 6 + extra_days},
    ]
    if us:
        out.append({"country": "US", "service": "Standard", "price": {"amount": "12.00", "currency": "USD"}, "min_days": 5 + extra_days, "max_days": 9 + extra_days})
    return out

RETURNS = "Unopened beauty and unused homeware can be returned within 30 days of delivery for a full refund."
RETURNS_PERSONAL = "Personalised items are made for you, so they can't be returned unless they arrive damaged."

# id, title, category, subcategory, gbp, description, tags, attributes, variants [(name, stock)] or stock int, options
P = [
    ("sf-001", "Rosehip & Oat Face Oil, 30ml", "beauty", "skincare", 34,
     "A light, golden face oil with rosehip and oat for skin that feels tight by evening. Three drops, pressed in, after cleansing.",
     ["face oil", "skincare", "self-care", "for her", "for mum"],
     {"skin_type": "dry, normal", "size": "30ml", "scent_family": "soft, herbal", "vegan": "yes",
      "key_ingredients": "rosehip seed oil, oat oil, jojoba (illustrative)", "how_to_use": "Press 3 drops into clean skin, morning or night."},
     9, {"us": False}),
    ("sf-002", "Soft Clay Cleansing Balm, 100ml", "beauty", "skincare", 26,
     "A soft balm with white clay that melts make-up away and rinses off clean. Pairs with our cotton face cloths.",
     ["cleanser", "skincare", "self-care", "for a friend"],
     {"skin_type": "all", "size": "100ml", "scent_family": "unscented", "vegan": "yes",
      "key_ingredients": "kaolin clay, sunflower oil, shea butter (illustrative)", "how_to_use": "Massage onto dry skin, add water, wipe off with a warm cloth.",
      "pairs_with": "sf-008"},
     14, {}),
    ("sf-003", "Overnight Lip Mask", "beauty", "lips", 14,
     "A thick, glossy balm to put on before bed so lips feel soft by morning. In a fig tint or clear.",
     ["lips", "stocking filler", "under £15", "for a friend", "for teens"],
     {"size": "15g", "scent_family": "fig, sweet", "vegan": "no (beeswax)", "key_ingredients": "beeswax, shea butter, castor oil (illustrative)"},
     [("Fig", "shade", 2), ("Plain", "shade", 18)], {}),
    ("sf-004", "Milk & Honey Hand Cream, 75ml", "beauty", "bath and body", 16,
     "A rich hand cream that sinks in fast, in a squeezy tube that lives in a handbag.",
     ["hand cream", "stocking filler", "under £20", "for mum", "for teachers"],
     {"size": "75ml", "scent_family": "warm, honeyed", "vegan": "no (honey)", "key_ingredients": "shea butter, oat milk, honey (illustrative)"},
     22, {}),
    ("sf-005", "Fig Leaf Bath Soak, 400g", "beauty", "bath and body", 22,
     "Mineral salts with a green fig-leaf scent for a long, slow bath. Comes in a glass jar with a wooden scoop.",
     ["bath", "self-care", "relaxing", "for mum", "for her", "for a friend"],
     {"size": "400g", "scent_family": "green, fig", "vegan": "yes", "key_ingredients": "magnesium flakes, sea salt, fig leaf fragrance (illustrative)"},
     11, {}),
    ("sf-006", "Neroli Body Oil, 100ml", "beauty", "bath and body", 30,
     "A silky dry oil with a bright neroli and orange-flower scent. Smooth on after a shower.",
     ["body oil", "self-care", "for her", "for mum"],
     {"size": "100ml", "scent_family": "citrus, floral", "vegan": "yes", "key_ingredients": "sweet almond oil, neroli, sunflower oil (illustrative)"},
     7, {"us": False}),
    ("sf-007", "Silk Eye Mask", "beauty", "sleep", 28,
     "A soft mulberry silk eye mask with a gentle elastic band, for proper dark sleep and long-haul flights.",
     ["sleep", "travel", "self-care", "for her", "for a friend"],
     {"material": "mulberry silk, cotton lining", "care": "Hand wash cold"},
     [("Peony", "colour", 8), ("Pistachio", "colour", 5), ("Cherry", "colour", 0)], {}),
    ("sf-008", "Cotton Face Cloths, set of 3", "beauty", "skincare", 15,
     "Three soft muslin face cloths in pink, green and cream, for taking off cleansing balm.",
     ["skincare", "under £20", "for a friend"],
     {"material": "organic cotton muslin", "size": "30 x 30cm each", "pairs_with": "sf-002"},
     25, {}),
    ("sf-009", "Fig & Cedar Candle, ceramic vessel", "home", "fragrance", 42,
     "Our signature candle: ripe fig and soft cedar, poured into a glazed ceramic vessel you can refill again and again.",
     ["candle", "home fragrance", "refillable", "for mum", "for her", "housewarming"],
     {"scent_family": "fig, woody", "burn_time_hours": "50", "wax": "rapeseed and coconut", "refillable": "yes, with sf-010"},
     6, {"provides": ["candle:vessel-classic"]}),
    ("sf-010", "Fig & Cedar Candle Refill", "home", "fragrance", 24,
     "A refill for the Fig & Cedar ceramic vessel. Drop it in, no tools needed.",
     ["candle", "refill", "home fragrance", "under £25"],
     {"scent_family": "fig, woody", "burn_time_hours": "50", "wax": "rapeseed and coconut"},
     19, {"requires": ["candle:vessel-classic"]}),
    ("sf-011", "Orange Blossom Reed Diffuser, 200ml", "home", "fragrance", 36,
     "A cherry-red glass bottle with natural reeds and a fresh orange-blossom scent for a hallway or bathroom.",
     ["diffuser", "home fragrance", "refillable", "housewarming", "for mum"],
     {"scent_family": "citrus, floral", "size": "200ml", "lasts_weeks": "12", "refillable": "yes, with sf-012"},
     10, {"provides": ["diffuser:reed-200"]}),
    ("sf-012", "Orange Blossom Diffuser Refill, 200ml", "home", "fragrance", 22,
     "A refill for the 200ml Orange Blossom diffuser, with a fresh set of reeds.",
     ["diffuser", "refill", "home fragrance", "under £25"],
     {"scent_family": "citrus, floral", "size": "200ml"},
     14, {"requires": ["diffuser:reed-200"]}),
    ("sf-013", "Brass Candle Snuffer", "home", "fragrance", 16,
     "A small solid-brass snuffer to put candles out without smoke or splashes.",
     ["candle", "stocking filler", "under £20", "housewarming"],
     {"material": "solid brass", "length_cm": "18"},
     12, {}),
    ("sf-014", "Hand-thrown Bud Vase", "home", "ceramics", 28,
     "A small stoneware vase, thrown by hand so each one is slightly different. Just right for three stems.",
     ["vase", "ceramics", "housewarming", "for mum"],
     {"material": "stoneware", "height_cm": "14", "care": "Hand wash"},
     [("Pistachio", "glaze", 4), ("Butter", "glaze", 0)], {}),
    ("sf-015", "Speckled Stoneware Mug", "home", "ceramics", 18,
     "A generous speckled mug with a thumb-rest handle, for slow mornings.",
     ["mug", "ceramics", "under £20", "for a friend", "for dad"],
     {"material": "stoneware", "capacity_ml": "350", "care": "Dishwasher safe"},
     [("Peony", "colour", 16), ("Pine", "colour", 9)], {}),
    ("sf-016", "Scalloped Linen Napkins, set of 4", "home", "table", 38,
     "Washed linen napkins with a scalloped edge, for laid tables and long lunches.",
     ["table", "linen", "housewarming", "hosting"],
     {"material": "washed linen", "size": "45 x 45cm", "care": "Machine wash 40"},
     [("Peony", "colour", 7), ("Pistachio", "colour", 3)], {}),
    ("sf-017", "Screen-printed Tea Towel", "home", "kitchen", 14,
     "A heavy cotton tea towel screen-printed with our fig-leaf motif in poppy red.",
     ["kitchen", "stocking filler", "under £15", "housewarming"],
     {"material": "cotton", "size": "50 x 70cm", "care": "Machine wash 40"},
     30, {}),
    ("sf-018", "Oval Rattan Tray", "home", "living", 32,
     "A hand-woven rattan tray for candles, keys or a breakfast in bed.",
     ["tray", "living", "housewarming"],
     {"material": "rattan", "size": "40 x 28cm"},
     8, {}),
    ("sf-019", "Lambswool Throw", "home", "living", 95,
     "A soft lambswool throw in a big, happy check. Woven in Britain (fictional maker).",
     ["throw", "living", "cosy", "big gift", "for mum"],
     {"material": "lambswool", "size": "130 x 180cm", "care": "Dry clean or cool hand wash"},
     [("Rosehip check", "colour", 3), ("Pistachio check", "colour", 5)], {}),
    ("sf-020", "Linen-bound Notebook, A5", "gifts", "stationery", 18,
     "A lay-flat A5 notebook bound in linen. Add up to three initials, foiled on the cover, for 3 extra days.",
     ["notebook", "stationery", "personalised", "under £20", "for a friend", "for teachers"],
     {"pages": "192 dotted", "size": "A5", "personalisable": "up to 3 initials, adds 3 working days"},
     [("Cherry", "colour", 15), ("Pistachio", "colour", 12)], {"extra_days": 3, "returns": RETURNS_PERSONAL}),
    ("sf-021", "Pressed-flower Cards, set of 6", "gifts", "stationery", 12,
     "Six blank cards printed with pressed-flower photographs, with pink envelopes.",
     ["cards", "stationery", "under £15", "stocking filler"],
     {"size": "A6", "contents": "6 cards, 6 envelopes"},
     40, {}),
    ("sf-022", "Recycled Glass Tumblers, pair", "gifts", "home", 26,
     "Two chunky tumblers in pale green recycled glass, for water, wine or a jug of flowers.",
     ["glassware", "housewarming", "hosting", "for a friend"],
     {"material": "recycled glass", "capacity_ml": "300", "care": "Dishwasher safe"},
     10, {}),
    ("sf-023", "The Slow Sunday Box", "gifts", "gift sets", 78,
     "Our favourite way to spend a Sunday, boxed: the Fig & Cedar candle, the Fig Leaf Bath Soak and a speckled mug in Peony. Wrapped, with a handwritten card.",
     ["gift set", "big gift", "self-care", "for mum", "for her", "birthday"],
     {"contents": "sf-009 candle, sf-005 bath soak, sf-015 mug (Peony)", "gift_wrap": "included"},
     5, {"provides": ["candle:vessel-classic"]}),
    ("sf-024", "The Little Treat Box", "gifts", "gift sets", 36,
     "A small hello in a box: the Overnight Lip Mask, Milk & Honey Hand Cream and Cotton Face Cloths. Wrapped, with a card.",
     ["gift set", "under £40", "self-care", "for a friend", "thank you"],
     {"contents": "sf-003 lip mask (Plain), sf-004 hand cream, sf-008 face cloths", "gift_wrap": "included"},
     13, {}),
]

items = []
for pid, title, cat, sub, gbp, desc, tags, attrs, stock, opt in P:
    attrs = {"subcategory": sub, "gift_wrap": attrs.pop("gift_wrap", "free"), **attrs}
    n = pid.split("-")[1]
    if isinstance(stock, int):
        variants = [{"sku": f"SF-{n}", "title": "One size", "options": {}, "prices": prices(gbp), "stock": stock}]
    else:
        variants = [
            {"sku": f"SF-{n}-{name.split()[0].upper()}", "title": name, "options": {key: name}, "prices": prices(gbp), "stock": s}
            for name, key, s in stock
        ]
    item = {
        "id": pid, "title": title, "brand": "Sorrel & Fig", "category": cat, "description": desc,
        "tags": tags, "attributes": attrs,
        "url": f"{SITE}/products/{pid}",
        "image_url": f"{SITE}/photos/{pid}/hero-1080.webp",
        "image_alt": title,
        "variants": variants,
        "shipping": shipping(us=opt.get("us", True), extra_days=opt.get("extra_days", 0)),
        "returns_policy": opt.get("returns", RETURNS),
    }
    if "provides" in opt or "requires" in opt:
        item["compatibility"] = {"provides": opt.get("provides", []), "requires": opt.get("requires", [])}
    items.append(item)

catalog = {
    "schema_version": "1",
    "store": {
        "name": "Sorrel & Fig (fictional)",
        "base_url": SITE,
        "markets": [{"country": "GB", "currency": "GBP"}, {"country": "IE", "currency": "EUR"}, {"country": "US", "currency": "USD"}],
        "dispatch": NORTHFIELD["store"]["dispatch"],
    },
    "items": items,
}
(HERE / "catalog.json").write_text(json.dumps(catalog, indent=2, ensure_ascii=False) + "\n")
print(f"{len(items)} items written")
