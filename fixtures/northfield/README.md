# Northfield Outdoor Supply — FICTIONAL demo store

**This store does not exist.** All brands (Northfield Basics, Fellcrest, Tarnwick, Brackenmoor
Co., Hollin & Pike, Scarrow Gear), products, prices, stock levels and URLs are generated. URLs
use the reserved `northfield.example` domain and do not resolve. Any resemblance to a real
brand is accidental; report it and it will be renamed.

`catalog.json` is generated — do not edit by hand:

```sh
pnpm fixtures:generate            # default seed, byte-identical every run
pnpm fixtures:generate --seed 7   # a different catalogue
pnpm fixtures:validate
```

Shape: about 230 items across 6 categories (Tents & Shelters, Sleeping Bags & Mats,
Backpacks, Footwear, Clothing, Camp Kitchen), each with 1+ variants. Roughly 60% of lines are
priced in GBP with UK/EU shipping and 40% in USD with US shipping. About 10% of variants are
out of stock and 5% are on preorder. Camp Kitchen has a 14-day paid-return policy; everything
else has 30-day free returns. Prices are integer minor units (`28749` USD = $287.49).
