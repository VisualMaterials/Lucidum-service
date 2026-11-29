// Dry run and budget guard: no API calls, no provider built, refusals before any spend.
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { budgetRefusal, DEFAULT_ASSUMPTIONS, planRun } from "../src/budget.ts";
import { main } from "../src/cli.ts";
import { loadPrompts } from "../src/prompts.ts";
import { SYSTEM_PROMPT } from "../src/providers/provider.ts";

const noProvider = () => {
  throw new Error("provider must not be built");
};

describe("budget", () => {
  const base = {
    model: "claude-opus-5-5",
    prompts: loadPrompts(),
    repeats: 5,
    conditions: ["full", "degraded"] as const,
    systemPrompt: SYSTEM_PROMPT,
    tools: [],
    assumptions: DEFAULT_ASSUMPTIONS.mcp,
  };
  it("counts runs and requests from prompts x repeats x conditions", () => {
    const plan = planRun({ ...base, conditions: [...base.conditions] });
    expect(plan.runs).toBe(base.prompts.length * 5 * 2);
    expect(plan.api_requests).toBe(plan.runs);
    expect(plan.estimated_input_tokens).toBeGreaterThan(0);
    expect(plan.estimated_cost_usd).toBeGreaterThan(0);
  });
  it("refuses without a budget, above the budget, and for unpriced models", () => {
    const plan = planRun({ ...base, conditions: [...base.conditions] });
    expect(budgetRefusal(plan, undefined)).toMatch(/No budget/);
    expect(budgetRefusal(plan, 0.01)).toMatch(/above the budget/);
    expect(budgetRefusal(plan, 1e9)).toBeNull();
    expect(budgetRefusal({ ...plan, estimated_cost_usd: null }, 1e9)).toMatch(/No price/);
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
    expect(out).toMatch(/API requests:\s+480/);
    expect(out).toMatch(/Est\. input tokens/);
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
    expect(lines.join("\n")).toMatch(/Refusing to start\. Estimated cost .* above the budget/);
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

  it("the scripted baseline runs end to end and writes a labelled report", async () => {
    const dir = mkdtempSync(join(tmpdir(), "evals-"));
    const log: string[] = [];
    const code = await main(["--provider", "scripted", "--repeats", "1", "--date", "2026-11-29", "--limit", "6"], {
      env: {},
      log: (l) => log.push(l),
      reportsDir: join(dir, "reports"),
      transcriptsDir: join(dir, "transcripts"),
    });
    expect(code).toBe(0);
    const md = readFileSync(join(dir, "reports/2026-11-29-scripted-baseline.md"), "utf8");
    expect(md).toMatch(/PIPELINE CHECK, NOT A MODEL RESULT/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
