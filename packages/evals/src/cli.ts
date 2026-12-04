// pnpm evals:run [options]
//
//   --dry-run                  Print calls, estimated tokens and cost. Makes no API calls.
//   --provider <p>             anthropic (default) | scripted | openai (not implemented; see providers/openai.ts)
//   --model <id>               Claude model ID (default claude-opus-5-5; the choice is spec 03 open question 1)
//   --transport <t>            mcp (default: MCP connector, needs server URLs) | local (client tools, in-process server)
//   --repeats <n>              Runs per prompt per condition (default 5)
//   --conditions <list>        full,degraded (default both)
//   --limit <n>                Only the first n prompts (smoke runs)
//   --budget-usd <n>           Refuse to start if the estimate is above this. Or EVALS_BUDGET_USD.
//   --server-url-full <url>    MCP server serving the full catalogue. Or EVALS_SERVER_URL_FULL.
//   --server-url-degraded <url> MCP server serving the degraded catalogue. Or EVALS_SERVER_URL_DEGRADED.
//   --effort <level>           Optional output_config.effort
//   --concurrency <n>          Parallel runs (default 2)
//   --max-tokens <n>           max_tokens per request (default 8000); the budget guard assumes this on every turn
//   --assume-output-tokens <n> Budget at n output tokens per turn instead of max_tokens. Set from an earlier
//                              run's recorded usage; the estimate is then not a worst case (both are printed)
//   --date <YYYY-MM-DD>        Report date (default today, UTC)
//
// The API key is read only from ANTHROPIC_API_KEY.
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { loadCatalog } from "@agent-ready/catalog-core";
import { BASKET_TOOL_NAMES, isAccountTool, loadToolDefinitions } from "@agent-ready/contracts";
import { EVAL_CLOCK, estimateArrivalDates } from "./arrival.ts";
import { budgetRefusal, costUsd, DEFAULT_MAX_TOKENS, defaultAssumptions, formatPlan, planRun } from "./budget.ts";
import { degradeCatalog } from "./degrade.ts";
import { loadPrompts, PROMPTS_DIR, REPO_ROOT } from "./prompts.ts";
import { type AnthropicOptions, anthropicLocalProvider, anthropicMcpProvider } from "./providers/anthropic.ts";
import { openaiProvider } from "./providers/openai.ts";
import { type ModelProvider, SYSTEM_PROMPT } from "./providers/provider.ts";
import { scriptedProvider } from "./providers/scripted.ts";
import { buildReport, type ReportMeta, writeReport } from "./report.ts";
import { runEval } from "./runner.ts";
import { createEvalServer, EVAL_SERVER_LABEL } from "./server.ts";
import { type Condition, isGemIntent } from "./types.ts";

export interface CliIo {
  env: Record<string, string | undefined>;
  log: (line: string) => void;
  /** Injected so tests can assert no provider is built on a dry run. */
  makeProvider?: (kind: string, opts: AnthropicOptions, transport: "mcp" | "local") => ModelProvider;
  reportsDir?: string;
  transcriptsDir?: string;
}

function defaultMakeProvider(kind: string, opts: AnthropicOptions, transport: "mcp" | "local"): ModelProvider {
  if (kind === "scripted") return scriptedProvider();
  if (kind === "openai") return openaiProvider(opts.model);
  if (kind === "anthropic") return transport === "mcp" ? anthropicMcpProvider(opts) : anthropicLocalProvider(opts);
  throw new Error(`Unknown provider ${kind}`);
}

const PIPELINE_DIR = "evals/examples/pipeline-check";
function positiveInt(raw: string | undefined, flag: string): number {
  const n = Number(raw);
  if (raw === undefined || raw.trim() === "" || !Number.isInteger(n) || n < 1) {
    throw new Error(`${flag} must be a positive integer (got ${JSON.stringify(raw)})`);
  }
  return n;
}

const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;

/** Returns the process exit code. */
export async function main(argv: string[], io: CliIo): Promise<number> {
  const { values: v } = parseArgs({
    args: argv,
    options: {
      "dry-run": { type: "boolean", default: false },
      provider: { type: "string", default: "anthropic" },
      model: { type: "string", default: "claude-opus-5-5" },
      transport: { type: "string", default: "mcp" },
      repeats: { type: "string", default: "5" },
      conditions: { type: "string", default: "full,degraded" },
      limit: { type: "string" },
      "budget-usd": { type: "string" },
      "server-url-full": { type: "string" },
      "server-url-degraded": { type: "string" },
      effort: { type: "string" },
      concurrency: { type: "string", default: "2" },
      "max-tokens": { type: "string", default: String(DEFAULT_MAX_TOKENS) },
      "assume-output-tokens": { type: "string" },
      date: { type: "string" },
      prompts: { type: "string", default: PROMPTS_DIR },
    },
    allowPositionals: false,
  });

  const transport = v.transport === "local" ? "local" : "mcp";
  if (v.transport !== "mcp" && v.transport !== "local") throw new Error(`--transport must be mcp or local`);
  const conditions = (v.conditions ?? "").split(",").filter(Boolean) as Condition[];
  for (const c of conditions) if (c !== "full" && c !== "degraded") throw new Error(`Unknown condition ${c}`);
  const repeats = positiveInt(v.repeats, "--repeats");
  const concurrency = positiveInt(v.concurrency, "--concurrency");
  const maxTokens = positiveInt(v["max-tokens"], "--max-tokens");
  const assumedOutputTokens =
    v["assume-output-tokens"] === undefined
      ? maxTokens
      : positiveInt(v["assume-output-tokens"], "--assume-output-tokens");
  const limit = v.limit === undefined ? undefined : positiveInt(v.limit, "--limit");
  if (conditions.length === 0) throw new Error("--conditions must name at least one of full, degraded");
  if (v.effort && !(EFFORTS as readonly string[]).includes(v.effort))
    throw new Error(`--effort must be one of ${EFFORTS.join(", ")}`);

  let prompts = loadPrompts(v.prompts);
  if (limit !== undefined) prompts = prompts.slice(0, limit);
  if (prompts.length === 0) throw new Error(`No prompts found in ${v.prompts}`);
  const scripted = v.provider === "scripted";
  const model = scripted ? "scripted-baseline" : (v.model ?? "claude-opus-5-5");

  const plan = planRun({
    model,
    prompts,
    repeats,
    conditions,
    systemPrompt: SYSTEM_PROMPT,
    // No eval prompt uses the basket tools yet, and the evals run signed out, so the account tools (spec 05) are left out.
    tools: loadToolDefinitions().filter((t) => !BASKET_TOOL_NAMES.includes(t.name) && !isAccountTool(t.name)),
    assumptions: defaultAssumptions(maxTokens, assumedOutputTokens),
  });
  const budgetRaw = v["budget-usd"] ?? io.env.EVALS_BUDGET_USD;
  const refusal = scripted ? null : budgetRefusal(plan, budgetRaw === undefined ? undefined : Number(budgetRaw));

  if (v["dry-run"]) {
    io.log("DRY RUN: no API calls made.");
    io.log(
      scripted
        ? `Scripted baseline: ${plan.runs} in-process runs, 0 API calls, no cost. Writes to ${PIPELINE_DIR}/.`
        : formatPlan(plan),
    );
    io.log(refusal ? `Budget guard: a real run would REFUSE. ${refusal}` : "Budget guard: a real run would start.");
    return 0;
  }
  if (refusal) {
    io.log(formatPlan(plan));
    io.log(`Refusing to start. ${refusal}`);
    return 2;
  }

  const serverUrls: Partial<Record<Condition, string>> = {};
  const fullUrl = v["server-url-full"] ?? io.env.EVALS_SERVER_URL_FULL;
  const degradedUrl = v["server-url-degraded"] ?? io.env.EVALS_SERVER_URL_DEGRADED;
  if (fullUrl) serverUrls.full = fullUrl;
  if (degradedUrl) serverUrls.degraded = degradedUrl;
  const usesMcp = v.provider === "anthropic" && transport === "mcp";
  if (usesMcp) {
    const missing = conditions.filter((c) => !serverUrls[c]);
    if (missing.length > 0) {
      io.log(`The MCP connector needs a reachable server URL for: ${missing.join(", ")}. See evals/README.md.`);
      return 2;
    }
  }

  const apiKey = io.env.ANTHROPIC_API_KEY ?? "";
  if (v.provider === "anthropic" && apiKey === "") {
    io.log("ANTHROPIC_API_KEY is not set. The key is read only from the environment.");
    return 2;
  }
  const provider = (io.makeProvider ?? defaultMakeProvider)(
    v.provider ?? "anthropic",
    v.effort
      ? { apiKey, model, maxTokens, effort: v.effort as NonNullable<AnthropicOptions["effort"]> }
      : { apiKey, model, maxTokens },
    transport,
  );

  // Gem prompts need reproducible arrival dates: the in-process servers run on
  // the fixed clock (spec 02 reads CLOCK_FIXED), and the grader uses the same instant.
  const hasGems = prompts.some((p) => isGemIntent(p.intent));
  if (hasGems) {
    const env = process.env.CLOCK_FIXED;
    if (env !== undefined && env !== EVAL_CLOCK) {
      io.log(`CLOCK_FIXED is ${env}, but the gem prompts are written for ${EVAL_CLOCK}. Unset it or set it to that.`);
      return 2;
    }
    process.env.CLOCK_FIXED = EVAL_CLOCK;
    if (usesMcp) {
      io.log(`Gem prompts: both MCP servers must run with CLOCK_FIXED=${EVAL_CLOCK}, or deadline results are wrong.`);
    }
  }
  const full = loadCatalog();
  const servers = { full: createEvalServer(full), degraded: createEvalServer(degradeCatalog(full)) };
  const date = v.date ?? new Date().toISOString().slice(0, 10);
  const runId = `${date}-${model}-${Date.now().toString(36)}`;
  io.log(formatPlan(plan));
  const out = await runEval({
    runId,
    prompts,
    conditions,
    repeats,
    provider,
    servers,
    serverUrls,
    // Pipeline checks never go in evals/reports or evals/transcripts, which hold real results only.
    transcriptsDir:
      io.transcriptsDir ?? join(REPO_ROOT, scripted ? `${PIPELINE_DIR}/transcripts` : "evals/transcripts"),
    concurrency,
    keepRaw: !scripted,
    ...(scripted
      ? {}
      : {
          costLimit: {
            usd: Number(budgetRaw),
            costOf: (u: { input_tokens: number; output_tokens: number }) => costUsd(model, u),
          },
        }),
    ...(hasGems ? { gem: { catalog: full, now: new Date(EVAL_CLOCK), estimateArrival: estimateArrivalDates } } : {}),
    onProgress: (d, t) => {
      if (d % 10 === 0 || d === t) io.log(`  ${d}/${t} runs`);
    },
  });

  const meta: ReportMeta = {
    kind: scripted ? "pipeline-check" : "model-run",
    model,
    provider: provider.name,
    transport: scripted ? "in-process" : usesMcp ? "mcp-connector" : "local-tools",
    server: usesMcp ? "MCP server at the URLs given for each condition" : EVAL_SERVER_LABEL,
    server_urls: usesMcp ? serverUrls : null,
    date,
    run_id: runId,
    prompt_count: prompts.length,
    runs_per_prompt: repeats,
    conditions,
    transcript_files: out.transcriptFiles,
    usage_total: out.usage,
    stopped_early: out.stopped_early,
    clock_fixed: hasGems ? EVAL_CLOCK : null,
  };
  if (out.stopped_early) io.log(`Stopped early: ${out.stopped_early}`);
  const report = buildReport(meta, out.graded, out.runErrors);
  const paths = writeReport(report, io.reportsDir ?? join(REPO_ROOT, scripted ? PIPELINE_DIR : "evals/reports"));
  io.log(`Report: ${paths.md}`);
  io.log(`        ${paths.json}`);
  if (report.incomplete) {
    io.log(report.incomplete.message);
    return 3;
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2), { env: process.env, log: (l) => console.log(l) }).then(
    (code) => process.exit(code),
    (e: unknown) => {
      console.error(e instanceof Error ? e.message : e);
      process.exit(1);
    },
  );
}
