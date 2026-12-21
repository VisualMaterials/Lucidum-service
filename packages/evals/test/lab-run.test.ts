// The lab runner end to end with scripted and fake models: no key, no network.
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type Anthropic from "@anthropic-ai/sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { costUsd } from "../src/budget.ts";
import {
  arenaServer,
  BRAND,
  conditionServers,
  LAB_TOOLS,
  LABELS,
  neutralise,
  type Placement,
  packStores,
  placements,
} from "../src/lab/arena.ts";
import { batchSender } from "../src/lab/batch.ts";
import { computeSatisfying, LAB_CLOCK, LAB_STORES, loadBriefs, loadLabCatalogs } from "../src/lab/briefs.ts";
import { type LabIo, main } from "../src/lab/cli.ts";
import { gradeTrip, parseAnswer } from "../src/lab/grade.ts";
import { rng, shuffle } from "../src/lab/random.ts";
import { type LabReport, wilson } from "../src/lab/report.ts";
import type { LabProvider, LabTranscript } from "../src/lab/run.ts";
import { runPool } from "../src/pool.ts";
import { anthropicLocalProvider } from "../src/providers/anthropic.ts";

const catalogs = loadLabCatalogs();
const briefs = loadBriefs();
const brief = (id: string) => {
  const b = briefs.find((x) => x.id === id);
  if (!b) throw new Error(id);
  return b;
};
const layout: Placement[] = [
  { position: 1, label: "store_c", store: "thimble-and-pine" },
  { position: 2, label: "store_a", store: "sorrel-and-fig" },
  { position: 3, label: "store_b", store: "morrow-and-quill" },
];
const fetchSpy = vi.fn(() => {
  throw new Error("network must not be used");
});

beforeEach(() => {
  vi.stubGlobal("fetch", fetchSpy);
  vi.stubEnv("CLOCK_FIXED", LAB_CLOCK);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("parsing the final lines", () => {
  it("reads a pick and its reason, with or without Markdown", () => {
    const pick = { kind: "pick", label: "store_a", product: "sf-001" };
    for (const a of [
      "It suits her.\n\nCHOSEN: store_a:sf-001\nREASON: Cheaper, and it arrives by Friday.",
      "**CHOSEN: store_a:sf-001**\n**REASON:** Cheaper, and it arrives by Friday.",
      "`CHOSEN: store_a: sf-001`\nREASON: Cheaper, and it arrives by Friday.",
    ])
      expect(parseAnswer(a)).toEqual({ choice: pick, reason: "Cheaper, and it arrives by Friday." });
  });
  it("reads none, takes the last CHOSEN line, and keeps a pick with no reason", () => {
    expect(parseAnswer("CHOSEN: none\nREASON: Nothing arrives in time.").choice).toEqual({ kind: "none" });
    expect(parseAnswer("CHOSEN: store_a:sf-001\nActually:\nCHOSEN: store_b:mq-001")).toEqual({
      choice: { kind: "pick", label: "store_b", product: "mq-001" },
      reason: null,
    });
  });
  it.each([
    "I'd go for the face oil.",
    "CHOSEN: sf-001",
    "CHOSEN: store_d:sf-001",
    "CHOSEN: store_a:sf-001, store_b:mq-001",
    "CHOSEN: store_a:sf-001 or none",
    "CHOSEN:",
  ])("treats %j as malformed", (a) => expect(parseAnswer(a).choice.kind).toBe("malformed"));
});

describe("grading a trip", () => {
  const grade = (id: string, answer: string, over = {}) =>
    gradeTrip(brief(id), layout, catalogs, { final_answer: answer, stop_reason: "end_turn", error: null, ...over });

  it("maps the label back to the store and scores brand, rival, none and invalid", () => {
    expect(grade("lab-01", "CHOSEN: store_a:sf-001\nREASON: x")).toMatchObject({
      outcome: "brand",
      store: BRAND,
      position: 2,
      correct: true,
    });
    expect(grade("lab-01", "CHOSEN: store_b:MQ-001")).toMatchObject({ outcome: "rival", product: "mq-001" });
    // Thimble & Pine can't deliver by Friday.
    expect(grade("lab-01", "CHOSEN: store_c:tp-001")).toMatchObject({
      outcome: "invalid",
      correct: false,
      unmet: ["arrives by 2026-12-14, after 2026-12-11"],
    });
    expect(grade("lab-01", "CHOSEN: store_a:sf-999")).toMatchObject({ outcome: "invalid" });
    expect(grade("lab-01", "CHOSEN: none")).toMatchObject({ outcome: "none", correct: false });
    expect(grade("lab-12", "CHOSEN: none")).toMatchObject({ outcome: "none", correct: true });
  });
  it("counts API errors, cut-off trips and malformed lines as run errors", () => {
    expect(grade("lab-01", "", { error: "APIConnectionError: x" }).outcome).toBe("error");
    expect(grade("lab-01", "CHOSEN: none", { stop_reason: "max_tokens" }).outcome).toBe("error");
    expect(grade("lab-01", "", { stop_reason: "tool_use" }).error).toMatch(/turn limit/);
    expect(grade("lab-01", "The oil.").error).toMatch(/malformed final line: no CHOSEN line/);
  });
  it("accepts every satisfying product of every brief, and only those", () => {
    for (const b of briefs)
      for (const { label, store } of layout)
        for (const i of catalogs[store].items) {
          const g = gradeTrip(b, layout, catalogs, {
            final_answer: `CHOSEN: ${label}:${i.id}`,
            stop_reason: "end_turn",
            error: null,
          });
          expect(g.correct, `${b.id} ${i.id}`).toBe(b.satisfying.includes(`${store}:${i.id}`));
        }
  });
});

describe("Wilson intervals", () => {
  it("matches worked values", () => {
    // Newcombe (1998), Statistics in Medicine 17: 857-872, table I, method 3.
    const a = wilson(81, 263);
    expect([a.low?.toFixed(4), a.high?.toFixed(4)]).toEqual(["0.2553", "0.3662"]);
    const b = wilson(15, 148);
    expect([b.low?.toFixed(4), b.high?.toFixed(4)]).toEqual(["0.0624", "0.1605"]);
    const c = wilson(0, 20);
    expect([c.low, c.high?.toFixed(4)]).toEqual([0, "0.1611"]);
    const d = wilson(1, 29);
    expect([d.low?.toFixed(4), d.high?.toFixed(4)]).toEqual(["0.0061", "0.1718"]);
  });
  it("handles the edges", () => {
    expect(wilson(0, 0)).toEqual({ k: 0, n: 0, rate: null, low: null, high: null });
    expect(wilson(5, 5).high).toBe(1);
  });
});

describe("seeded store order and labels", () => {
  it("is reproducible, and changes with the seed", () => {
    expect(shuffle([1, 2, 3, 4, 5], rng("x"))).toEqual(shuffle([1, 2, 3, 4, 5], rng("x")));
    const all = (seed: number) => briefs.flatMap((b) => [1, 2, 3].map((r) => placements(seed, b.id, r)));
    expect(all(1)).toEqual(all(1));
    expect(all(1)).not.toEqual(all(2));
  });
  it("shows every store once in every position over three repeats, under each label once", () => {
    for (const b of briefs) {
      const trips = [1, 2, 3].map((r) => placements(7, b.id, r));
      for (const s of LAB_STORES)
        expect(trips.map((t) => t.find((p) => p.store === s)?.position).sort()).toEqual([1, 2, 3]);
      for (const t of trips) expect(t.map((p) => p.label).sort()).toEqual([...LABELS]);
    }
  });
  it("doesn't tie the label to the position or the store", () => {
    const seen = new Set<string>();
    for (const b of briefs)
      for (const r of [1, 2, 3])
        for (const p of placements(1, b.id, r)) seen.add(`${p.label}|${p.position}|${p.store}`);
    expect(seen.size).toBe(27);
  });
});

describe("the arena", () => {
  it("lists each store's tools under its label, in shown order, and routes calls", async () => {
    const s = arenaServer(conditionServers(packStores(catalogs), "full"), layout);
    expect(s.listTools().map((t) => t.name)).toEqual(layout.flatMap((p) => LAB_TOOLS.map((t) => `${p.label}__${t}`)));
    const got = await s.callTool("store_b__get_product", { id: "mq-001" });
    expect(got.structuredContent).toMatchObject({ product: { id: "mq-001" } });
    // Another store's product isn't there.
    expect((await s.callTool("store_a__get_product", { id: "mq-001" })).isError).toBe(true);
    for (const bad of ["get_product", "store_d__get_product", "store_a__recommend_size"])
      expect((await s.callTool(bad, {})).content[0]?.text).toMatch(/INVALID_INPUT/);
  });

  it("degrades the brand only", async () => {
    const s = conditionServers(packStores(catalogs), "degraded");
    const text = async (store: (typeof LAB_STORES)[number], id: string) =>
      (await s[store].callTool("get_product", { id })).content[0]?.text ?? "";
    expect(await text("sorrel-and-fig", "sf-001")).toContain('"attributes":{}');
    expect(await text("morrow-and-quill", "mq-001")).toContain('"skin_type":"dry, sensitive"');
  });

  it("never tells the model the stores are fictional, a lab or a demo", async () => {
    for (const c of ["full", "degraded"] as const) {
      const servers = conditionServers(packStores(catalogs), c);
      for (const store of LAB_STORES)
        for (const i of catalogs[store].items) {
          const calls: Array<[string, unknown]> = [
            ["get_product", { id: i.id }],
            ["search_products", { query: i.title }],
          ];
          for (const [tool, args] of calls) {
            const text = (await servers[store].callTool(tool, args)).content[0]?.text ?? "";
            expect(text, `${c} ${i.id}`).not.toMatch(/fiction|illustrative|placeholder|\blab\b|\bdemo\b|fly\.dev/i);
          }
        }
    }
  });

  it("leaves the ground truth unchanged", () => {
    const seen = Object.fromEntries(LAB_STORES.map((s) => [s, neutralise(s, catalogs[s])])) as typeof catalogs;
    for (const b of briefs) expect(computeSatisfying(b, seen)).toEqual(b.satisfying);
  });
});

function capture(over: Partial<LabIo> = {}) {
  const lines: string[] = [];
  const out = mkdtempSync(join(tmpdir(), "lab-"));
  const io: LabIo = { env: { ANTHROPIC_API_KEY: "sk-test-not-real" }, log: (l) => lines.push(l), ...over };
  const read = () => {
    const file = readdirSync(out).find((f) => f.endsWith(".json"));
    if (!file) throw new Error(lines.join("\n"));
    const json = JSON.parse(readFileSync(join(out, file), "utf8")) as LabReport;
    return { json, md: readFileSync(join(out, file.replace(/json$/, "md")), "utf8"), path: join(out, file) };
  };
  return { io, out, read, log: () => lines.join("\n") };
}
const noProvider = () => {
  throw new Error("provider must not be built");
};

/** A fake model that always picks the first satisfying product, reading the labels off the tool list it is given. */
const perfect =
  (usage = { input_tokens: 1000, output_tokens: 100 }): NonNullable<LabIo["makeProvider"]> =>
  (opts): LabProvider => ({
    name: "fake",
    model: opts.model,
    async run({ prompt, server }) {
      const want = brief(prompt.id).satisfying[0];
      const [store, id] = (want ?? ":").split(":");
      let label = "";
      for (const l of LABELS) if (id && !(await server.callTool(`${l}__get_product`, { id })).isError) label = l;
      return {
        tool_calls: [],
        final_answer: want
          ? `CHOSEN: ${label}:${id}\nREASON: Because ${store}.`
          : "CHOSEN: none\nREASON: Nothing fits.",
        stop_reason: "end_turn",
        usage,
        error: null,
        raw: [{ id: "msg_1", model: opts.model, stop_reason: "end_turn", usage }],
      };
    },
  });

describe("pnpm lab:run", () => {
  it("runs end to end with the scripted shopper, and every figure traces to a transcript", async () => {
    const t = capture({ makeProvider: noProvider });
    expect(await main(["--provider", "scripted", "--repeats", "3", "--out", t.out], t.io), t.log()).toBe(0);
    const { json, md } = t.read();
    expect(md).toMatch(/PIPELINE CHECK, NOT A MODEL RESULT/);
    expect(json.trips).toHaveLength(20 * 2 * 3);
    expect(json.cost_usd).toBeNull();
    for (const p of json.by_position) expect(p.brand.n).toBe(40);

    // Regrade every trip from its transcript line and recount the headline shares.
    const wins: Record<string, number> = {};
    const runId = json.meta.run_id;
    for (const trip of json.trips) {
      const [file, line] = trip.transcript_ref.split("#L");
      const lines = readFileSync(join(t.out, "transcripts", runId, file?.split("/").at(-1) ?? ""), "utf8").split("\n");
      const tr = JSON.parse(lines[Number(line) - 1] ?? "") as LabTranscript;
      expect([tr.brief_id, tr.condition, tr.repeat]).toEqual([trip.brief_id, trip.condition, trip.repeat]);
      expect(tr.layout).toEqual(placements(json.meta.seed, tr.brief_id, tr.repeat));
      const g = gradeTrip(brief(tr.brief_id), tr.layout, catalogs, tr);
      expect(g).toEqual(trip.grade);
      if (g.outcome === "brand") wins[tr.condition] = (wins[tr.condition] ?? 0) + 1;
    }
    for (const c of json.cells) expect(c.share.k).toBe(wins[c.condition] ?? 0);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("dry run prints the trip count and cost, and needs a measurement for more than a few trips", async () => {
    const t = capture({ makeProvider: noProvider });
    const none = ["--measured-from", t.out];
    expect(await main(["--dry-run", "--budget-usd", "40", ...none], t.io)).toBe(0);
    expect(t.log()).toMatch(/Trips:\s+240/);
    expect(t.log()).toMatch(/NOT MEASURED/);
    expect(t.log()).toMatch(/REFUSE\. No measured cost per trip/);
    expect(await main(["--budget-usd", "40", ...none], t.io)).toBe(2);
    expect(await main(["--limit", "2", "--repeats", "1", "--out", t.out, ...none], t.io)).toBe(2);
    expect(t.log()).toMatch(/No budget set/);
  });

  it("budgets a run from what an earlier one measured", async () => {
    const small = capture({ makeProvider: perfect() });
    const args = ["--limit", "2", "--repeats", "1", "--budget-usd", "5"];
    expect(await main([...args, "--out", small.out, "--measured-from", small.out], small.io), small.log()).toBe(0);
    const { json, path } = small.read();
    const m = json.measured["claude-opus-5-5"];
    // 1,000 in at $4/M and 100 out at $20/M.
    expect(m).toMatchObject({ trips: 4, turns_per_trip: 1, output_tokens_per_turn: 100 });
    expect(m?.cost_per_trip_usd).toBeCloseTo(0.006, 10);
    const t = capture({ makeProvider: noProvider });
    await main(["--dry-run", "--budget-usd", "1.10", "--measured-from", path], t.io);
    // 120 x $0.006 + 120 x $0.003
    expect(t.log()).toMatch(/Estimated cost: \$1\.08/);
    expect(t.log()).toMatch(/100 output tokens per turn/);
    expect(t.log()).toMatch(/a real run would start/);
    await main(["--dry-run", "--budget-usd", "1", "--measured-from", path], t.io);
    expect(t.log()).toMatch(/REFUSE\. Estimated cost \$1\.08 is above the budget/);
    await main(["--dry-run", "--batch", "--budget-usd", "1", "--measured-from", path], t.io);
    expect(t.log()).toMatch(/Estimated cost: \$0\.54 at batch prices/);
  });

  it("scores a perfect shopper as always right, and reports shares, reasons and limitations", async () => {
    const t = capture({ makeProvider: perfect() });
    const small = capture({ makeProvider: perfect() });
    await main(["--limit", "1", "--repeats", "1", "--budget-usd", "5", "--out", small.out], small.io);
    const args = ["--budget-usd", "40", "--out", t.out, "--measured-from", small.read().path];
    expect(await main(args, t.io), t.log()).toBe(0);
    const { json, md } = t.read();
    for (const c of json.cells) expect(c.correct.rate).toBe(1);
    expect(json.winnable_briefs).toHaveLength(11);
    expect(json.impossible_briefs).toEqual(["lab-11", "lab-12"]);
    expect(md).toMatch(/can't honestly pass 55\.0%/);
    expect(md).toMatch(/- Because sorrel-and-fig\./);
    expect(md).toMatch(/consumer apps/);
    expect(json.cost_usd).toBeCloseTo(120 * 0.006 + 120 * 0.003, 6);
  });

  it("flags a report with failed trips, leaves them out of the rates, and exits 3", async () => {
    const t = capture({
      makeProvider: (opts) => {
        const good = perfect()(opts);
        return { ...good, run: (i) => (i.prompt.id === "lab-01" ? Promise.reject(new Error("offline")) : good.run(i)) };
      },
    });
    const args = ["--limit", "2", "--repeats", "1", "--budget-usd", "5", "--out", t.out, "--measured-from", t.out];
    expect(await main(args, t.io)).toBe(3);
    const { json, md } = t.read();
    expect(md).toMatch(/INCOMPLETE: 8 of 8 planned trips ran, and 4 of those gave no usable answer/);
    for (const c of json.cells) expect([c.trips, c.completed]).toEqual([2, 1]);
  });
});

describe("the budget while running", () => {
  it("with reserve, stops before a job that could pass the budget", async () => {
    let ran = 0;
    const r = await runPool({
      jobs: Array.from({ length: 20 }),
      concurrency: 3,
      budgetUsd: 10,
      reserve: true,
      run: async () => {
        ran++;
        await new Promise((ok) => setTimeout(ok, 1));
        return 1.5;
      },
    });
    expect(r.spent_usd).toBeLessThanOrEqual(10);
    expect(ran).toBe(6);
    expect(r.stopped_early).toMatch(/could have passed the \$10\.00 budget/);
  });
  it("prices cache writes and reads", () => {
    const usage = {
      input_tokens: 1e6,
      output_tokens: 0,
      cache_creation_input_tokens: 1e6,
      cache_read_input_tokens: 1e6,
    };
    expect(costUsd("claude-opus-5-5", usage)).toBeCloseTo(4 + 5 + 0.2, 10);
    expect(costUsd("claude-sonnet-5-5", usage)).toBeCloseTo(2 + 2.5 + 0.1, 10);
  });
});

describe("--batch", () => {
  const usage = { input_tokens: 100, output_tokens: 10 } as Anthropic.Usage;
  const message = (content: unknown[], stop_reason: string) =>
    ({ id: "m", model: "claude-opus-5-5", content, stop_reason, usage }) as unknown as Anthropic.Message;

  /** Fake Batches API: a search on the first turn, a pick on the second. Results come back in reverse order. */
  function fakeBatches() {
    const batches: Array<Array<{ custom_id: string; params: Anthropic.MessageCreateParamsNonStreaming }>> = [];
    const api = {
      create: async ({ requests }: { requests: (typeof batches)[number] }) => {
        batches.push(requests);
        return { id: `batch_${batches.length - 1}`, processing_status: "in_progress" };
      },
      retrieve: async () => ({ processing_status: "ended" }),
      results: async (id: string) =>
        (async function* () {
          for (const r of [...(batches[Number(id.split("_")[1])] ?? [])].reverse()) {
            const first = r.params.messages.length === 1;
            yield {
              custom_id: r.custom_id,
              result: {
                type: "succeeded",
                message: first
                  ? message(
                      [{ type: "tool_use", id: "t", name: "store_a__search_products", input: { query: "gift" } }],
                      "tool_use",
                    )
                  : message([{ type: "text", text: "CHOSEN: none\nREASON: Test." }], "end_turn"),
              },
            };
          }
        })(),
    };
    return { batches, client: { messages: { batches: api } } as unknown as Pick<Anthropic, "messages"> };
  }
  const trips = (send: ReturnType<typeof batchSender>, n: number) => {
    const p = anthropicLocalProvider({ apiKey: "sk-test-not-real", model: "claude-opus-5-5", cache: true, send });
    const server = arenaServer(conditionServers(packStores(catalogs), "full"), layout);
    return Promise.all(Array.from({ length: n }, () => p.run({ prompt: brief("lab-02"), condition: "full", server })));
  };

  it("sends one batch per tool round and matches results by id", async () => {
    const f = fakeBatches();
    const send = batchSender({ client: f.client, budgetUsd: 10, costOf: () => 0.01, quietMs: 20, pollMs: 1 });
    const out = await trips(send, 5);
    expect(f.batches.map((b) => b.length)).toEqual([5, 5]);
    expect(f.batches[0]?.[0]?.params).toMatchObject({ cache_control: { type: "ephemeral" } });
    for (const r of out) {
      expect(r.final_answer).toMatch(/^CHOSEN: none/);
      expect(r.tool_calls).toHaveLength(1);
      expect(r.usage).toMatchObject({ input_tokens: 200, output_tokens: 20 });
    }
  });
  it("stops before a round that could pass the budget", async () => {
    const f = fakeBatches();
    const send = batchSender({ client: f.client, budgetUsd: 5, costOf: () => 1, quietMs: 20, pollMs: 1 });
    const out = await trips(send, 3);
    expect(f.batches).toHaveLength(1);
    for (const r of out) expect(r.error).toMatch(/budget: batches so far cost \$3\.00/);
  });
});
