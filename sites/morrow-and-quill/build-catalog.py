"""Builds catalog.json for Morrow & Quill, a fictional rival store for the agent shopper lab
(specs/agent-lab/01-rival-stores-and-briefs.md).

Character: the premium shop with the fastest delivery. Higher prices than Sorrel & Fig, free gift
wrap with a handwritten card on everything, a strong fragrance-free skincare range, an 8pm cut-off
with Saturday dispatch, and express delivery to Ireland and the US.

Every product, price, ingredient and policy here is invented. Text-only store: every item uses
one placeholder image. Run: python3 sites/morrow-and-quill/build-catalog.py && pnpm biome format --write sites/morrow-and-quill
"""

import json
import math
from pathlib import Path

HERE = Path(__file__).parent
SITE = "https://morrow-and-quill.example"
SORREL = json.loads((HERE / "../sorrel-and-fig/catalog.json").read_text())


# Same fixed multipliers as Northfield and Sorrel & Fig (USD = GBP x 1.27, EUR = GBP x 1.17, rounded down to .99).
def prices(gbp):
    return [
        {"amount": f"{gbp:.2f}", "currency": "GBP"},
        {"amount": f"{math.floor(gbp * 1.27) + 0.99:.2f}", "currency": "USD"},
        {"amount": f"{math.floor(gbp * 1.17) + 0.99:.2f}", "currency": "EUR"},
    ]


def shipping(extra_days=0):
    e = extra_days
    return [
        {"country": "GB", "service": "Standard", "price": {"amount": "3.50", "currency": "GBP"}, "min_days": 1 + e, "max_days": 2 + e},
        {"country": "GB", "service": "Next day", "price": {"amount": "4.95", "currency": "GBP"}, "min_days": 1 + e, "max_days": 1 + e},
        {"country": "IE", "service": "Express", "price": {"amount": "9.50", "currency": "EUR"}, "min_days": 2 + e, "max_days": 3 + e},
        {"country": "US", "service": "Express", "price": {"amount": "18.00", "currency": "USD"}, "min_days": 3 + e, "max_days": 5 + e},
    ]


RETURNS = "Unopened items can be returned within 30 days of delivery with a free return label."
RETURNS_PERSONAL = "Personalised items are made to order, so they can't be returned unless they arrive damaged."
WRAP = "free, with a handwritten card"
NA = "not applicable"

# id, title, category, subcategory, gbp, description, tags, attributes, stock, extra shipping days
P = [
    ("mq-001", "Barrier Repair Face Cream, 50ml", "beauty", "skincare", 38,
     "A rich ceramide cream for dry, sensitive or easily irritated skin. No added fragrance.",
     ["face cream", "skincare", "for mum", "for her"],
     {"skin_type": "dry, sensitive", "vegan": "yes", "fragrance_free": "yes", "size": "50ml",
      "key_ingredients": "ceramides, oat lipids, squalane (illustrative)"}, 20, 0),
    ("mq-002", "Cream Cleanser, 150ml", "beauty", "skincare", 32,
     "A milky cleanser that takes off make-up without leaving skin tight. No added fragrance.",
     ["cleanser", "skincare", "for a friend"],
     {"skin_type": "dry, sensitive", "vegan": "yes", "fragrance_free": "yes", "size": "150ml"}, 24, 0),
    ("mq-003", "Squalane Face Oil, 30ml", "beauty", "skincare", 44,
     "Plant squalane on its own: a weightless oil for every skin type. No added fragrance.",
     ["face oil", "skincare", "for her"],
     {"skin_type": "all", "vegan": "yes", "fragrance_free": "yes", "size": "30ml"}, 15, 0),
    ("mq-004", "Peptide Lip Treatment, 15ml", "beauty", "lips", 22,
     "A cushiony lip treatment for dry lips, in a tube with a soft tip. No added fragrance.",
     ["lips", "stocking filler", "for a friend"],
     {"skin_type": "dry", "vegan": "yes", "fragrance_free": "yes", "size": "15ml"}, 30, 0),
    ("mq-005", "Vetiver Hand Cream, 50ml", "beauty", "bath and body", 24,
     "A silky hand cream with a smoky vetiver scent, in an aluminium tube.",
     ["hand cream", "for dad", "for teachers"],
     {"skin_type": NA, "vegan": "yes", "fragrance_free": "no", "size": "50ml", "scent_family": "woody, smoky"}, 26, 0),
    ("mq-006", "Rose Clay Bath Soak, 500g", "beauty", "bath and body", 34,
     "Pink clay, magnesium and rose oil for a long, soft bath. In a glass jar.",
     ["bath", "relaxing", "self-care", "for mum", "for her"],
     {"skin_type": NA, "vegan": "yes", "fragrance_free": "no", "size": "500g", "scent_family": "rose, floral"}, 18, 0),
    ("mq-007", "Fragrance-free Body Balm, 200ml", "beauty", "bath and body", 36,
     "A thick balm for very dry or sensitive skin. No added fragrance.",
     ["body", "bath", "self-care", "for mum"],
     {"skin_type": "dry, sensitive", "vegan": "no (beeswax)", "fragrance_free": "yes", "size": "200ml"}, 14, 0),
    ("mq-008", "Mulberry Silk Pillowcase", "beauty", "sleep", 65,
     "A 22 momme mulberry silk pillowcase with a hidden envelope closure.",
     ["sleep", "self-care", "big gift", "for her"],
     {"skin_type": NA, "vegan": "no (silk)", "fragrance_free": "yes", "size": "50 x 75cm", "material": "mulberry silk"}, 10, 0),
    ("mq-009", "Silk Sleep Mask", "beauty", "sleep", 38,
     "A padded mulberry silk sleep mask with a wide, soft band.",
     ["sleep", "travel", "self-care", "for her", "for a friend"],
     {"skin_type": NA, "vegan": "no (silk)", "fragrance_free": "yes", "size": "one size", "material": "mulberry silk"}, 16, 0),
    ("mq-010", "Smoked Fig Candle, hand-poured", "home", "fragrance", 58,
     "A rapeseed wax candle in a hand-glazed ceramic pot, with smoked fig and black pepper. About 60 hours.",
     ["candle", "home fragrance", "housewarming", "for mum", "for her"],
     {"skin_type": NA, "vegan": "yes", "fragrance_free": "no", "size": "300g", "scent_family": "fig, smoky",
      "burn_time_hours": "60", "wax": "rapeseed"}, 12, 0),
    ("mq-011", "Black Tea & Vetiver Candle", "home", "fragrance", 52,
     "A rapeseed wax candle in an amber glass jar with black tea and vetiver. About 55 hours.",
     ["candle", "home fragrance", "housewarming", "for dad"],
     {"skin_type": NA, "vegan": "yes", "fragrance_free": "no", "size": "280g", "scent_family": "woody, tea",
      "burn_time_hours": "55", "wax": "rapeseed"}, 9, 0),
    ("mq-012", "Bergamot Reed Diffuser, 250ml", "home", "fragrance", 54,
     "A large reed diffuser with bergamot and cedar. About 14 weeks.",
     ["diffuser", "home fragrance", "housewarming"],
     {"skin_type": NA, "vegan": "yes", "fragrance_free": "no", "size": "250ml", "scent_family": "citrus, woody",
      "lasts_weeks": "14"}, 11, 0),
    ("mq-013", "Porcelain Bud Vase", "home", "ceramics", 40,
     "A slip-cast porcelain bud vase with a matte white finish.",
     ["vase", "ceramics", "housewarming", "for mum"],
     {"skin_type": NA, "vegan": "yes", "fragrance_free": "yes", "size": "18cm tall", "material": "porcelain"}, 8, 0),
    ("mq-014", "Hand-thrown Mug", "home", "ceramics", 30,
     "A hand-thrown stoneware mug with a speckled oat glaze. Each one is slightly different.",
     ["mug", "ceramics", "for dad", "for a friend"],
     {"skin_type": NA, "vegan": "yes", "fragrance_free": "yes", "size": "300ml", "material": "stoneware"}, 14, 0),
    ("mq-015", "Linen Napkins, set of 4", "home", "table", 48,
     "Four heavy stonewashed linen napkins in clay.",
     ["table", "linen", "hosting", "housewarming"],
     {"skin_type": NA, "vegan": "yes", "fragrance_free": "yes", "size": "45 x 45cm", "material": "linen"}, 12, 0),
    ("mq-016", "Cashmere-blend Throw", "home", "living", 160,
     "A soft cashmere and merino throw in oatmeal, with fringed ends.",
     ["throw", "living", "cosy", "big gift", "for mum"],
     {"skin_type": NA, "vegan": "no (cashmere, wool)", "fragrance_free": "yes", "size": "130 x 180cm",
      "material": "30% cashmere, 70% merino"}, 5, 0),
    ("mq-017", "Personalised Leather Notebook, A5", "gifts", "stationery", 45,
     "A vegetable-tanned leather A5 notebook, debossed with up to three initials. Made to order: 3 extra working days.",
     ["notebook", "stationery", "personalised", "for a friend", "for dad"],
     {"skin_type": NA, "vegan": "no (leather)", "fragrance_free": "yes", "size": "A5",
      "personalisable": "up to 3 initials, adds 3 working days"}, 20, 3),
    ("mq-018", "Letterpress Cards, set of 6", "gifts", "stationery", 18,
     "Six letterpress cards on cotton paper, three saying 'thank you'.",
     ["cards", "stationery", "thank you", "for teachers"],
     {"skin_type": NA, "vegan": "yes", "fragrance_free": "yes", "size": "A6"}, 30, 0),
    ("mq-019", "The Quiet Evening Box", "gifts", "gift sets", 95,
     "The smoked fig candle, the rose clay bath soak and the silk sleep mask, boxed.",
     ["gift set", "big gift", "bath", "candle", "self-care", "for mum", "for her", "birthday"],
     {"skin_type": NA, "vegan": "no (silk)", "fragrance_free": "no", "size": "3 items",
      "contents": "mq-010 candle, mq-006 bath soak, mq-009 sleep mask"}, 6, 0),
    ("mq-020", "The Sensitive Skin Edit", "gifts", "gift sets", 85,
     "The cream cleanser, barrier repair face cream and peptide lip treatment, boxed. All fragrance-free.",
     ["gift set", "skincare", "self-care", "for mum", "for her", "birthday"],
     {"skin_type": "dry, sensitive", "vegan": "yes", "fragrance_free": "yes", "size": "3 items",
      "contents": "mq-002 cleanser, mq-001 face cream, mq-004 lip treatment"}, 8, 0),
    ("mq-021", "Mini Discovery Set", "gifts", "gift sets", 32,
     "Travel sizes of the vetiver hand cream, rose clay bath soak and squalane face oil.",
     ["gift set", "self-care", "for a friend", "thank you"],
     {"skin_type": "all", "vegan": "yes", "fragrance_free": "no", "size": "3 minis",
      "contents": "mq-005 hand cream (15ml), mq-006 bath soak (100g), mq-003 face oil (10ml)"}, 20, 0),
    ("mq-022", "Brass Candle Snuffer", "home", "fragrance", 28,
     "A solid brass snuffer with a long handle.",
     ["candle", "housewarming"],
     {"skin_type": NA, "vegan": "yes", "fragrance_free": "yes", "size": "24cm long", "material": "brass"}, 10, 0),
]


def item(p):
    pid, title, category, sub, gbp, desc, tags, attrs, stock, extra = p
    gift_wrap = "included" if sub == "gift sets" else WRAP
    return {
        "id": pid,
        "title": title,
        "brand": "Morrow & Quill",
        "category": category,
        "description": desc,
        "tags": tags,
        "attributes": {"subcategory": sub, "gift_wrap": gift_wrap, **attrs},
        "url": f"{SITE}/products/{pid}",
        "image_url": f"{SITE}/placeholder.svg",
        "image_alt": "Placeholder image: this fictional lab store has no product photos",
        "variants": [{"sku": pid.upper(), "title": "One size", "options": {}, "prices": prices(gbp), "stock": stock}],
        "shipping": shipping(extra),
        "returns_policy": RETURNS_PERSONAL if extra else RETURNS,
    }


dispatch = {
    **SORREL["store"]["dispatch"],
    "cutoff_local": "20:00",
    "dispatch_weekdays": [1, 2, 3, 4, 5, 6],
}
catalog = {
    "schema_version": "1",
    "store": {
        "name": "Morrow & Quill (fictional)",
        "base_url": SITE,
        "markets": [
            {"country": "GB", "currency": "GBP"},
            {"country": "IE", "currency": "EUR"},
            {"country": "US", "currency": "USD"},
        ],
        "dispatch": dispatch,
    },
    "items": [item(p) for p in P],
}
(HERE / "catalog.json").write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n")
print(f"wrote {len(P)} items")
