import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { NORTHFIELD_FIXTURE_PATH } from "@agent-ready/catalog-core";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "How it works" };

interface Spread {
  mean: number;
  min: number;
  max: number;
}
interface Report {
  meta: { model: string; date: string; run_id: string; prompt_count: number; runs_per_prompt: number };
  results: { full?: { overall: { selection: Spread } }; degraded?: { overall: { selection: Spread } } };
  difference_pp: { overall: number | null } | null;
  incomplete?: unknown;
}

/** Eval figures come only from the committed reports in evals/reports (CLAUDE.md: never invent metrics). */
function reports() {
  const dir = join(dirname(NORTHFIELD_FIXTURE_PATH), "..", "..", "evals", "reports");
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => ({ file: `evals/reports/${f}`, r: JSON.parse(readFileSync(join(dir, f), "utf8")) as Report }))
    .filter(({ r }) => !r.incomplete && r.results.full && r.results.degraded)
    .sort((a, b) => a.r.meta.model.localeCompare(b.r.meta.model));
}

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

const STEPS = [
  { name: "You ask", body: "In your own words, in Claude or another assistant." },
  {
    name: "Your assistant calls a tool",
    body: "One of four read-only tools: search, product details, availability, shipping.",
  },
  { name: "Northfield's server answers", body: "From the same catalogue as this site, with errors in plain words." },
  { name: "You see the answer", body: "As text, or as product cards inside the chat, with links back to these pages." },
];

export default function HowItWorks() {
  const runs = reports();
  return (
    <>
      <div className="wrap pt-14">
        <h1 className="text-[2.5rem] md:text-[3.125rem] max-w-[16ch]">One catalogue, read by people and assistants.</h1>
        <p className="mt-4 text-[17px] max-w-[56ch]">
          This store and its MCP server share one product catalogue. The pages you're browsing are built from it, and an
          assistant reads it through four tools. Neither can change it.
        </p>
      </div>

      <section aria-labelledby="flow-h" className="wrap mt-14">
        <h2 id="flow-h" className="sr-only">
          How a question travels
        </h2>
        <ol className="grid gap-0 md:grid-cols-4 rule-t">
          {STEPS.map((s, i) => (
            <li
              key={s.name}
              className="pt-4 pb-6 md:pr-6 md:border-r md:border-rule md:last:border-r-0 md:pl-6 md:first:pl-0 rule-b md:border-b-0"
            >
              <span className="narrow text-contour-deep font-semibold">{i + 1}</span>
              <h3 className="text-lg mt-1 tracking-tight">{s.name}</h3>
              <p className="mt-2 text-[15px] text-ink-2">{s.body}</p>
            </li>
          ))}
        </ol>
      </section>

      {runs.length > 0 && (
        <section
          aria-labelledby="evals-h"
          className="wrap mt-20 grid gap-10 md:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]"
        >
          <div>
            <h2 id="evals-h" className="text-xl">
              Good data, better picks
            </h2>
            <p className="mt-3 text-[15px] text-ink-2 max-w-[42ch]">
              We asked assistants shopper questions against this catalogue, and against a degraded copy with vague
              titles, no details and no shipping data. The share of answers that recommended a suitable product:
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full narrow text-[15px]">
              <thead>
                <tr className="text-left text-ink-2 rule-b">
                  <th className="py-2 font-medium">Model</th>
                  <th className="py-2 font-medium text-right">Full catalogue</th>
                  <th className="py-2 font-medium text-right">Degraded</th>
                </tr>
              </thead>
              <tbody>
                {runs.map(({ file, r }) => (
                  <tr key={file} className="rule-b">
                    <td className="py-2">
                      {r.meta.model}
                      <span className="block text-xs text-ink-2">
                        {r.meta.date}, {r.meta.prompt_count} prompts × {r.meta.runs_per_prompt} runs
                      </span>
                    </td>
                    <td className="py-2 text-right tabular-nums">{pct(r.results.full?.overall.selection.mean ?? 0)}</td>
                    <td className="py-2 text-right tabular-nums">
                      {pct(r.results.degraded?.overall.selection.mean ?? 0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-xs text-ink-2 mt-3 max-w-[60ch]">
              One fictional store, a small prompt set and specific model versions. The two runs were on different days,
              so this isn't a comparison between models. Sources: {runs.map((x) => x.file).join(", ")} in the project
              repository.
            </p>
          </div>
        </section>
      )}

      <section aria-labelledby="privacy-h" className="wrap mt-20">
        <h2 id="privacy-h" className="text-xl">
          What we keep
        </h2>
        <p className="mt-3 text-[15px] max-w-[60ch]">
          Nothing about you. There are no accounts, cookies or trackers on this site. The server logs only the time,
          which tool was called and whether it worked. It doesn't log what you searched for or your address.
        </p>
      </section>
    </>
  );
}
