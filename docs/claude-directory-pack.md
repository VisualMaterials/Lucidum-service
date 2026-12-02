# Claude directory submission pack

Everything the [submission portal](https://claude.ai/directory/manage) asks
for, prepared in advance. **Nothing has been submitted.** Submitting needs
Taylor's explicit approval (spec 05).

The portal's fields come from Anthropic's
[submission guide](https://claude.com/docs/connectors/building/submission.md),
[review criteria](https://claude.com/docs/connectors/building/review-criteria.md)
and [authentication guide](https://claude.com/docs/connectors/building/authentication.md),
all checked on **2 Dec 2026**. Items in **[brackets]** need Taylor.

## Read first: should this be listed at all?

The connector serves a **fictional** store. It works and meets the technical
requirements below, but the directory is where Claude users find connectors to
use. Anthropic says it may escalate listings "flagged as highly useful to
Claude users" to a higher-touch review
([review criteria](https://claude.com/docs/connectors/building/review-criteria.md)).
A demo store doesn't help shoppers.

**Options for Taylor:**
1. Keep it as a custom connector. It's portfolio proof that the server is
   directory-ready, and this pack is the evidence.
2. Submit it as a clearly labelled demo.
3. Submit later, pointed at a real client's catalogue.

This pack works for any of the three.

## Readiness check

| Requirement (source) | Status |
| --- | --- |
| Remote server, reachable over HTTPS on 443 ([submission](https://claude.com/docs/connectors/building/submission.md), [add-unlisted](https://claude.com/docs/connectors/custom/add-unlisted.md)) | `https://dry-water-8759.fly.dev/mcp` on Fly.io |
| Auth: OAuth "if your tools act on a user's account, or no authentication for public data" ([submission](https://claude.com/docs/connectors/building/submission.md)) | No sign-in. It's a public catalogue that never touches a user's account. |
| Every tool has a `title` and `readOnlyHint`/`destructiveHint`; names ≤64 characters ([review criteria](https://claude.com/docs/connectors/building/review-criteria.md)) | Yes. See the tool table below; the contract tests enforce it. |
| No generic errors such as "Bad Request" with no detail ([review criteria](https://claude.com/docs/connectors/building/review-criteria.md)) | Errors carry a code and a plain-language message, e.g. `UNSUPPORTED_COUNTRY: ... does not ship to DE.` |
| Reasonably sized responses ([review criteria](https://claude.com/docs/connectors/building/review-criteria.md)) | At most 20 results; tests keep every result under 25,000 bytes |
| Calls only first-party data ([review criteria](https://claude.com/docs/connectors/building/review-criteria.md)) | Serves its own catalogue file; no outside APIs |
| Doesn't move money or generate media ([review criteria](https://claude.com/docs/connectors/building/review-criteria.md)) | Read-only. No cart, checkout or payments; "View on store" links out. |
| Every tool run by the submitter, through MCP Inspector or as a custom connector ([submission](https://claude.com/docs/connectors/building/submission.md)) | **[Pending: record the date and results of the Claude test from `docs/deploy.md` step 6]** |
| Privacy policy at an HTTPS URL ([submission](https://claude.com/docs/connectors/building/submission.md)) | Draft at [`privacy-policy-draft.md`](privacy-policy-draft.md). **[Finalise it, then publish at a stable URL]** |
| Public setup and usage documentation by the publish date ([review criteria](https://claude.com/docs/connectors/building/review-criteria.md)) | The repository README is public |

## Portal fields

### 1. Connection
- **Server URL:** `https://dry-water-8759.fly.dev/mcp`. The URL is the same
  for every user, so the per-customer URL options don't apply.

### 2. Tools (synced by the portal from the server)

| Name | Title | `readOnlyHint` | `destructiveHint` | `idempotentHint` | `openWorldHint` | UI resource |
| --- | --- | --- | --- | --- | --- | --- |
| `search_products` | Search products | true | false | true | false | `ui://catalog/product-list` |
| `get_product` | Get product details | true | false | true | false | `ui://catalog/product-card` |
| `check_availability` | Check availability | true | false | true | false | none |
| `get_shipping_options` | Get shipping options | true | false | true | false | none |

This table is copied from [`contracts/tools/`](../contracts/tools/), which is
what the server returns from `tools/list`.

### 3. Listing

Limits from the [submission guide](https://claude.com/docs/connectors/building/submission.md):
name up to 100 characters, one-liner up to 200, description up to 2,000,
and one to five categories. The character counts below were checked by script.

- **Server name** (31/100):
  `Northfield Outdoor (demo store)`
- **One-liner** (143/200):
  `Search a demo outdoor-gear catalogue, check stock and price for your country, and see shipping options. Fictional store; read-only; no sign-in.`
- **Description** (713/2,000, paragraph breaks included):

  > Northfield is a demonstration store: a fictional outdoor-gear shop with 20
  > products, built to show how a retailer's catalogue can be made easy for
  > Claude to search and recommend from. Nothing here is for sale.
  >
  > Ask Claude to find products by description or budget, compare items, check
  > whether a size is in stock, or see delivery options and prices for the UK,
  > US, Germany, France or Ireland. Prices are shown in the shopper's currency
  > exactly as the store lists them. Search results and product details can
  > appear as interactive cards, and each one links to the store's own product
  > page.
  >
  > The connector is read-only. It can't place orders, take payments or see
  > anything about you. It needs no account or sign-in.

- **Categories (1–5):** **[choose from the portal's list, which the fetched
  docs don't give]**. Likely fits: shopping or retail, and developer tools.
- **Documentation URL:** `https://github.com/VisualMaterials/Lucidum-service#readme`
- **Privacy policy URL:** **[the HTTPS URL where the final policy is published]**
- **Support contact:** **[support email]**
- **Icon:** **[to be made; the fetched docs don't give the size or format]**
- **URL slug:** **[for example `northfield-demo`]**. "The slug is permanent
  once published" ([submission](https://claude.com/docs/connectors/building/submission.md)).
- **Detail card description:** written in the portal. "Anthropic can't edit
  it" ([submission](https://claude.com/docs/connectors/building/submission.md)).
  Reuse the one-liner, or a shortened description.

### 4. Use cases
- **Primary use cases:**
  1. find a product from a description or budget;
  2. compare products;
  3. check stock for a size or quantity;
  4. check delivery options and costs to a country.
- **What users need before connecting:** nothing. There's no account, plan or setup.
- **Reads or writes data:** reads only.

### 5. Company
- **Company name and website:** **[company or trading name]**, **[website]**
- **Primary contact for review updates:** **[name and email]**

### 6. Authentication
- **Requirement:** none (an authless server, listed as "Supported by default"
  in the [authentication guide](https://claude.com/docs/connectors/building/authentication.md)).
  The exact label for this option in the portal isn't given in the fetched docs.

### 7. Data handling
- **Underlying API:** the operator's own. The server reads its own catalogue
  file; nothing is proxied from a partner or third party.
- **Personal health data:** no.
- **Sponsored content:** no. Ranking is a documented keyword score with no
  paid or hidden boosting ([`apps/server/README.md`](../apps/server/README.md#ranking)).

### 8. Test and launch
- Confirm that every tool was run by hand. **[Date and results from
  `docs/deploy.md` step 6.]**
- No test account is needed, because there's no sign-in. Don't put
  credentials in the portal.

### 9. Compliance

Seven acknowledgements, all required
([submission](https://claude.com/docs/connectors/building/submission.md)):
directory guidelines, first-party API usage, financial transactions, AI media
generation, prompt injection, conversation data collection, and public
documentation.

**[Taylor reads and accepts each one in the portal.]** Notes that may help:
- **Financial transactions:** none. Read-only, no checkout.
- **AI media generation:** none.
- **Prompt injection:** the tool descriptions only describe each tool. None
  tells Claude to call other tools or promote anything.
- **Conversation data collection:** the server never asks for chat history,
  and doesn't log tool arguments. See the privacy policy.

### 10. Carousel screenshots (MCP Apps)

From the [submission guide](https://claude.com/docs/connectors/building/submission.md):

| Rule | Requirement |
| --- | --- |
| Count | 3–5 |
| Format | PNG |
| Width | at least 1000px, any aspect ratio |
| Crop | "to the app response only, without the prompt in the image" |
| Prompt | "provide the prompt text separately for each screenshot" |
| Not accepted | video or GIF |

These must come from Claude, not the local preview (spec 04):

| # | Prompt to use | Should show |
| --- | --- | --- |
| 1 | "Search the Northfield store for a 2-person backpacking tent." | Product list |
| 2 | "Show me waterproof jackets under £150." | Product list with prices and stock |
| 3 | "Show me the full details for product nf-001." | Product card: variants, stock, shipping, returns |
| 4 | (on the card) **Check availability**, for size M to the UK | The out-of-stock answer on the card |

**[Take them during the Claude test and save them to `docs/screenshots/`.]**
Product images show the UI's fallback, because the fictional store's image URLs
don't resolve. Consider fixing that before taking screenshots.

## After submitting (for reference)

"Anthropic scans your submission automatically for policy compliance and, by
default, lists it as a Community connector". Status and feedback appear in the
portal; escalations go to `mcp-review@anthropic.com`
([submission](https://claude.com/docs/connectors/building/submission.md)).
