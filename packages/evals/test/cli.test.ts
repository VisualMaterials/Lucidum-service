// Dry run and budget guard: no API calls, no provider built, refusals before any spend.
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { budgetRefusal, costUsd, defaultAssumptions, formatPlan, planRun } from "../src/budget.ts";
import { main } from "../src/cli.ts";
import { loadPrompts } from "../src/prompts.ts";
import type { ModelProvider } from "../src/providers/provider.ts";
import { SYSTEM_PROMPT } from "../src/providers/provider.ts";

const noProvider = () => {
  throw new Error("provider must not be built");
};

describe("budget", () => {
  const base = {
    model: "claude-opus-5-5",
    prompts: loadPrompts(),
    repeats: 5,
    conditions: ["full", "degraded"] as Array<"full" | "degraded">,
    systemPrompt: SYSTEM_PROMPT,
    tools: [],
    assumptions: defaultAssumptions(),
  };
  it("counts runs and model turns from prompts x repeats x conditions x turns", () => {
    const plan = planRun(base);
    expect(plan.runs).toBe(base.prompts.length * 5 * 2);
    expect(plan.model_turns).toBe(plan.runs * base.assumptions.turns_per_run);
    expect(plan.estimated_input_tokens).toBeGreaterThan(0);
    expect(plan.max_cost_usd).toBeGreaterThan(0);
  });
  it("budgets output at max_tokens on every turn, so a larger max_tokens costs more", () => {
    const small = planRun({ ...base, assumptions: defaultAssumptions(1000) });
    const large = planRun({ ...base, assumptions: defaultAssumptions(16000) });
    expect(small.max_output_tokens).toBe(small.model_turns * 1000);
    expect(large.max_cost_usd ?? 0).toBeGreaterThan(small.max_cost_usd ?? 0);
  });
  it("re-bills input on every turn: input grows faster than linearly in turns", () => {
    const one = planRun({ ...base, assumptions: { ...defaultAssumptions(), turns_per_run: 1 } });
    const five = planRun({ ...base, assumptions: { ...defaultAssumptions(), turns_per_run: 5 } });
    expect(five.estimated_input_tokens).toBeGreaterThan(5 * one.estimated_input_tokens);
  });
  it("refuses without a budget, above the budget, and for unpriced models", () => {
    const plan = planRun(base);
    expect(budgetRefusal(plan, undefined)).toMatch(/No budget/);
    expect(budgetRefusal(plan, 0.01)).toMatch(/above the budget/);
    expect(budgetRefusal(plan, 1e9)).toBeNull();
    expect(budgetRefusal({ ...plan, estimated_cost_usd: null }, 1e9)).toMatch(/No price/);
  });
  it("by default the estimate is the worst case", () => {
    const plan = planRun(base);
    expect(plan.uses_assumed_output).toBe(false);
    expect(plan.estimated_cost_usd).toBe(plan.max_cost_usd);
    expect(plan.estimated_output_tokens).toBe(plan.max_output_tokens);
  });
  it("--assume-output-tokens lowers the estimate the guard uses, but keeps the worst case", () => {
    const worst = planRun({ ...base, assumptions: defaultAssumptions(4000) });
    const measured = planRun({ ...base, assumptions: defaultAssumptions(4000, 500) });
    expect(measured.uses_assumed_output).toBe(true);
    expect(measured.max_cost_usd).toBe(worst.max_cost_usd);
    expect(measured.estimated_output_tokens).toBe(measured.model_turns * 500);
    expect(measured.estimated_cost_usd ?? 0).toBeLessThan(worst.max_cost_usd ?? 0);
    // A budget between the two: refused on the worst case, allowed on the measured estimate.
    const between = ((measured.estimated_cost_usd ?? 0) + (worst.max_cost_usd ?? 0)) / 2;
    expect(budgetRefusal(worst, between)).toMatch(/Worst-case cost/);
    expect(budgetRefusal(measured, between)).toBeNull();
    expect(budgetRefusal(measured, 0.01)).toMatch(/Estimated cost \$[0-9.]+ \(at 500 output tokens per turn\)/);
    expect(formatPlan(measured)).toMatch(/NOT a worst case/);
  });
  it("rejects an assumed output above max_tokens", () => {
    expect(() => defaultAssumptions(1000, 2000)).toThrow(/cannot be above --max-tokens/);
  });
  it("prices usage from the table", () => {
    expect(costUsd("claude-opus-5-5", { input_tokens: 1e6, output_tokens: 1e6 })).toBe(24);
    expect(costUsd("unknown-model", { input_tokens: 1, output_tokens: 1 })).toBeNull();
  });
});

describe("pnpm evals:run", () => {
  const fetchSpy = vi.fn(() => {
    throw new Error("network must not be used");
  });
  beforeEach(() => vi.stubGlobal("fetch", fetchSpy));
  afterEach(() => vi.unstubAllGlobals());

  it("--dry-run prints calls and estimated tokens and makes no API calls", async () => {
    const lines: string[] = [];
    const code = await main(["--dry-run"], {
      env: { ANTHROPIC_API_KEY: "sk-test-not-real" },
      log: (l) => lines.push(l),
      makeProvider: noProvider,
    });
    const out = lines.join("\n");
    expect(code).toBe(0);
    expect(out).toMatch(/DRY RUN: no API calls made/);
    const n = loadPrompts().length; // 48 spec 03 prompts + the spec 07 gem prompts
    expect(out).toMatch(new RegExp(`Total runs:\\s+${n * 5 * 2}\\b`));
    expect(out).toMatch(new RegExp(`Model turns:\\s+${n * 5 * 2 * 5}\\b`));
    expect(out).toMatch(/Est\. input tokens/);
    expect(out).toMatch(/Worst-case cost/);
    expect(out).toMatch(/a real run would REFUSE\. No budget set/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("refuses a real run above the budget before building a provider", async () => {
    const lines: string[] = [];
    const code = await main(["--budget-usd", "0.01"], {
      env: { ANTHROPIC_API_KEY: "x" },
      log: (l) => lines.push(l),
      makeProvider: noProvider,
    });
    expect(code).toBe(2);
    expect(lines.join("\n")).toMatch(/Refusing to start\. Worst-case cost .* above the budget/);
  });

  it("refuses an MCP run with no server URLs, and a run with no key", async () => {
    const env = { EVALS_BUDGET_USD: "1000000" };
    const log: string[] = [];
    expect(
      await main([], { env: { ...env, ANTHROPIC_API_KEY: "x" }, log: (l) => log.push(l), makeProvider: noProvider }),
    ).toBe(2);
    expect(log.join("\n")).toMatch(/needs a reachable server URL/);
    log.length = 0;
    expect(await main(["--transport", "local"], { env, log: (l) => log.push(l), makeProvider: noProvider })).toBe(2);
    expect(log.join("\n")).toMatch(/ANTHROPIC_API_KEY is not set/);
  });

  it.each([
    ["--concurrency", "abc"],
    ["--concurrency", "0"],
    ["--limit", "abc"],
    ["--limit", "0"],
    ["--repeats", "1.5"],
    ["--max-tokens", "0.5"],
  ])("rejects %s %s before doing anything", async (flag, value) => {
    await expect(
      main(["--provider", "scripted", flag, value], { env: {}, log: () => {}, makeProvider: noProvider }),
    ).rejects.toThrow(/must be a positive integer/);
  });

  it("the scripted baseline runs end to end and writes a labelled report named by run id", async () => {
    const dir = mkdtempSync(join(tmpdir(), "evals-"));
    const io = { env: {}, log: () => {}, reportsDir: join(dir, "reports"), transcriptsDir: join(dir, "transcripts") };
    const args = ["--provider", "scripted", "--repeats", "1", "--date", "2026-11-29", "--limit", "6"];
    expect(await main(args, io)).toBe(0);
    // A second run on the same day does not overwrite the first.
    expect(await main(args, io)).toBe(0);
    const mds = readdirSync(join(dir, "reports")).filter((f) => f.endsWith(".md"));
    expect(mds).toHaveLength(2);
    for (const f of mds) expect(f).toMatch(/^2026-11-29-scripted-baseline-[a-z0-9]+\.md$/);
    const md = readFileSync(join(dir, "reports", mds[0] ?? ""), "utf8");
    expect(md).toMatch(/PIPELINE CHECK, NOT A MODEL RESULT/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("stops starting runs once recorded usage reaches the budget", async () => {
    const dir = mkdtempSync(join(tmpdir(), "evals-"));
    let calls = 0;
    // Each fake run reports 1M input tokens: $4 at claude-opus-5-5 prices.
    const pricey: ModelProvider = {
      name: "fake",
      model: "claude-opus-5-5",
      async run() {
        calls++;
        return {
          tool_calls: [],
          final_answer: "RECOMMENDED: none",
          stop_reason: "end_turn",
          usage: { input_tokens: 1_000_000, output_tokens: 0 },
          error: null,
        };
      },
    };
    const log: string[] = [];
    const code = await main(
      [
        "--transport",
        "local",
        "--budget-usd",
        "10",
        "--max-tokens",
        "1",
        "--repeats",
        "1",
        "--conditions",
        "full",
        "--concurrency",
        "1",
        "--limit",
        "48",
      ],
      {
        env: { ANTHROPIC_API_KEY: "x" },
        log: (l) => log.push(l),
        makeProvider: () => ({ ...pricey }),
        reportsDir: join(dir, "reports"),
        transcriptsDir: join(dir, "transcripts"),
      },
    );
    // The worst-case plan fits in $10 (max_tokens 1), so the run starts; each run then
    // records $4 of usage, so the runner stops after the third run ($12 >= $10).
    expect(code, log.join("\n")).toBe(0);
    expect(calls).toBe(3);
    expect(log.join("\n")).toMatch(/Stopped early: Recorded usage cost \$12\.00, reaching the \$10\.00 budget/);
    const md = readFileSync(
      join(dir, "reports", readdirSync(join(dir, "reports")).find((f) => f.endsWith(".md")) ?? ""),
      "utf8",
    );
    expect(md).toMatch(/Stopped early/);
  });

  it("exits with code 3 and flags the report when runs fail with an API error", async () => {
    const dir = mkdtempSync(join(tmpdir(), "evals-"));
    const offline: ModelProvider = {
      name: "fake",
      model: "claude-opus-5-5",
      run: async () => Promise.reject(new Error("APIConnectionError: Connection error.")),
    };
    const log: string[] = [];
    const code = await main(
      ["--transport", "local", "--budget-usd", "10", "--max-tokens", "1", "--repeats", "1", "--limit", "2"],
      {
        env: { ANTHROPIC_API_KEY: "x" },
        log: (l) => log.push(l),
        makeProvider: () => ({ ...offline }),
        reportsDir: join(dir, "reports"),
        transcriptsDir: join(dir, "transcripts"),
      },
    );
    expect(code).toBe(3);
    expect(log.at(-1)).toMatch(/^INCOMPLETE: 4 of 4 runs failed with an API error/);
    const md = readFileSync(
      join(dir, "reports", readdirSync(join(dir, "reports")).find((f) => f.endsWith(".md")) ?? ""),
      "utf8",
    );
    expect(md).toMatch(/INCOMPLETE/);
  });
});
