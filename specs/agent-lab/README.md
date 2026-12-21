# Agent shopper lab: how often do the AIs pick you, and why not?

Project: Agent-ready catalogue server (repo `VisualMaterials/lucidum-service`, main `00f88d3`, checked 20 Dec 2026)
Status: **approved by Taylor, 20 Dec 2026, with all five recommended options in section 8.** Nothing built. Session specs: [AL1](01-rival-stores-and-briefs.md), [AL2](02-lab-harness.md), [AL3](03-more-models.md), [AL4](04-console-and-showcase.md).
Background: [Frontier AI experiences for e-commerce](https://claude.ai/artifact/W7R7KrseJG8epB15X4nDue), idea 1.

---

## 1. What this is, in one paragraph

Real assistant models go shopping. Each "trip" gives one model a shopper brief ("a gift for my
mum who has dry skin, under £40, here by Saturday") and the catalogue tools of three stores:
our brand store and two fictional rivals. The model shops, picks one product and says why. Over
many trips and several models we report the brand's **share of agent choice**: how often it was
picked, which rival won instead, and the reasons the agents gave. Then we change the brand's
data (degraded vs full today, AI-fixed later) and rerun, so the change in share is measured, not
claimed. It is the proof engine for the whole service and the opener for sales meetings.

## 2. Why it is worth building (sources)

- Which product an agent picks varies a lot by model, is biased towards products shown first,
  and moves when the description changes: an AI-rewritten description raised a product's share
  of picks by about 4 to 15 percentage points in five of six models
  ([arXiv 2508.02630](https://arxiv.org/html/2508.02630v3)).
- Shopping agents still pick wrong often: about 57% success across 22 agents in Visa's test,
  best 82% ([Fortune, 5 Nov 2026](https://fortune.com/2026/11/05/ai-agents-shopping-ranking-best-agent/)).
- The nearest product, Shopify SimGym, simulates shoppers on a site to test theme changes;
  research preview, 2.8 stars from 42 reviews ([Shopify App Store](https://apps.shopify.com/simgym)).
  It does not measure whether assistants choose you. Not verified: that nobody else sells this.
- Our own evals already show data quality matters on our store: Opus 5.5 picked correctly in
  97.9% of runs on the full Northfield catalogue and 27.1% on the degraded one
  (`evals/reports/2026-12-02-claude-opus-5-5-mx60duys.md`). That measured correctness on one
  store; the lab measures *choice between stores*, which is what a brand cares about.

## 3. What exists today (checked in the repo)

- `packages/evals`: prompt files, runner with repeats, conditions (`full`, `degraded`),
  deterministic graders, budget guard, Markdown + JSON reports, transcripts. Anthropic provider
  runs tools in-process (`anthropic-local-tools`). The OpenAI provider is a stub that throws.
- `packages/evals/src/degrade.ts`: derives a degraded catalogue (no attributes, vague titles,
  no shipping, no fit). Reused as the "before" condition.
- `sites/<id>/`: site packs (Northfield, Sorrel & Fig) with `site.json` and `catalog.json`.
  Sorrel & Fig has 24 items with rich attributes (skin type, vegan, gift wrap, size).
- `apps/console`: password-protected console and public `/showcase/` (vanilla JS).
- Measured cost basis: the Opus 5.5 run above used 3,712,860 input and 253,526 output tokens
  for 288 runs, about 12,900 in and 880 out per single-store run.

## 4. Design

### 4.1 The arena

- **Brand store:** Sorrel & Fig (beauty and gifts, our target market).
- **Two fictional rival stores**, new site packs, each about 20 to 25 products that overlap
  Sorrel's categories at similar prices, with *good but different* data. Names and products must
  not resemble real brands. They are rivals, not straw men: on some briefs a rival should be the
  honest best answer.
- Rival catalogues are fixed across conditions. Only the brand's data changes.
- Later (not in this spec): Northfield arena, and a prospect's own store (see 4.7).

### 4.2 A trip

1. Pick a brief, a model, a condition and a random store order.
2. Give the model the three stores' catalogue tools, namespaced (`store_a__search_products`...),
   with store labels shuffled per trip so position and naming bias average out. Tools run
   in-process from each store's catalogue, as the evals do today.
3. System prompt: a neutral personal shopping assistant working for the shopper, not for any
   store. It must only pick from what the tools returned.
4. The model ends with one machine-readable line: `CHOSEN: <store_id>:<product_id>` or
   `CHOSEN: none`, then `REASON: <one sentence>`.
5. Record the full transcript, tool calls, choice, reason, tokens.

### 4.3 What is measured (deterministic, no LLM judge in v1)

- **Share of agent choice:** brand picks / valid trips, per model, per brief type, per condition,
  with a 95% Wilson interval (samples are small, so ranges matter more than points).
- **Valid choice rate:** the pick meets the brief's hard constraints, checked against the
  fixtures: budget, arrive-by date (existing `estimateArrival`, fixed clock), required
  attributes (e.g. `vegan: yes`, `skin_type` contains `dry`). An invalid pick counts as a loss
  for everyone and is reported separately.
- **Who won instead:** rival share per brief.
- **Why:** the agents' `REASON` lines, shown verbatim, grouped by brief and winner. Automatic
  tagging of reasons with a model is a later option, not v1.
- **Position check:** share by shown position, to confirm randomisation is working.

### 4.4 Briefs

About 20 briefs for v1 (AL1), written against all three catalogues, each with hard
constraints and a note on which products across all stores satisfy it. Mix: gifts with a
deadline, skin-type needs, vegan or fragrance-free, budget bundles, and three or four where a
rival is honestly better. Context the shopper would normally have in memory goes in the brief.

### 4.5 Conditions

- `full`: Sorrel's catalogue as it is.
- `degraded`: Sorrel through `degrade.ts`.
- Designed so a third condition (`fixed`, from idea 2 "the store that fixes itself") slots in.

### 4.6 Models

- v1: Claude Opus 5.5 and Claude Sonnet 5.5 (provider exists).
- AL3: OpenAI and Google Gemini providers, so the headline "how often do *the AIs* pick you"
  is true. Current API model names and prices to be checked when AL3 starts.

### 4.7 Prospect mode (later, not in this spec)

Running the lab against a real brand's public catalogue (for example a Shopify store's public
product feed) plus real rivals is the sales version. It needs a check of each site's terms and
of what we may store and show, and Taylor's approval per prospect. The data model in AL2 treats
a "store" as anything that yields a catalogue, so this can be added without a rewrite.

### 4.8 Results in the console and showcase

- Console: an "Agent lab" tab reads stored lab reports: share per model, full vs degraded,
  the winning rivals, and sample transcripts with reasons. No "run" button: runs cost money and
  start from the CLI behind the budget guard.
- Public showcase: a short read-only summary of one stored run, fictional stores only, clearly
  labelled. **Goes public only with Taylor's approval of the specific report.**

## 5. Cost

Prices from Anthropic's model table (cached 3 Nov 2026): Opus 5.5 $4 / $20 per million input /
output tokens; Sonnet 5.5 $2 / $10; Haiku 5.5 $0.10 / $0.50. Message Batches cost 50% less.

A lab trip searches three stores, so I assume about three times a single-store eval run:
roughly 40,000 input and 2,500 output tokens. That is an estimate, to be replaced by AL2's
measured dry run.

| Run | Trips | Opus 5.5 | Sonnet 5.5 |
| --- | ---: | ---: | ---: |
| One trip | 1 | ~$0.21 | ~$0.11 |
| Demo run: 20 briefs x 2 conditions x 3 repeats | 120 | ~$25 | ~$13 |
| Same through the Batches API | 120 | ~$13 | ~$7 |

So a full v1 report on both Claude models is about $38, or about $20 with batching. The
existing budget guard is deliberately cautious (it refused a $40 Opus budget for the gem evals),
so AL2 must budget from measured output per turn, as the guard already allows.

## 6. Sessions

| Session | What | Depends on |
| --- | --- | --- |
| [AL1](01-rival-stores-and-briefs.md) | Two rival site packs and 20 briefs | nothing |
| [AL2](02-lab-harness.md) | Multi-store trip runner, grading, report, first real Claude run | AL1 |
| [AL3](03-more-models.md) | OpenAI and Gemini providers, rerun | AL2 |
| [AL4](04-console-and-showcase.md) | Console tab and showcase summary | AL2 |

AL3 and AL4 can run in parallel after AL2.

## 7. Out of scope

Real stores or real brands; any claim about how ChatGPT, Claude or Gemini rank products in
their consumer apps (the lab measures these models through the API with our tools and system
prompt, and every report says so); LLM-judged scoring; publishing anything without approval;
the "store that fixes itself" (its own spec later).

## 8. Open choices for Taylor (recommended option first)

1. **Arena:** Sorrel & Fig plus two fictional beauty rivals (recommended, matches the target
   market) / Northfield plus outdoor rivals / both.
2. **Models in v1:** Claude Opus 5.5 + Sonnet 5.5 now, OpenAI and Gemini in AL3 (recommended) /
   all four from the start (needs OpenAI and Google API keys and budget first).
3. **Budget for the first real run:** about $40 for both Claude models at standard price
   (recommended) / about $20 using batches, results within 24 hours / other.
4. **Rival photos:** text-only rivals with simple placeholder images (recommended: the lab
   doesn't look at photos, and it saves image work) / full photographed rival stores so they can
   appear in demos.
5. **Showcase:** results go public only after you approve a specific report (recommended) /
   console only for now.
