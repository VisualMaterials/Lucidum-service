import type { Metadata } from "next";
import { Contours } from "@/components/contours";
import { CopyUrl } from "@/components/copy-url";

export const metadata: Metadata = { title: "Connect your assistant" };

const MCP_URL = "https://dry-water-8759.fly.dev/mcp";

const PROMPTS = [
  { ask: "Find me a waterproof jacket for the Lake District under £150.", see: "A shortlist with prices and stock" },
  { ask: "Is the Fellside jacket in stock in medium, delivered to the UK?", see: "Its stock and price for that size" },
  {
    ask: "Which 2-person tent do you have, and how fast can it reach Ireland?",
    see: "The tent and its delivery options",
  },
  { ask: "Compare the two sleeping bags for a spring trip.", see: "Both bags' ratings, weights and prices" },
];

export default function ConnectPage() {
  return (
    <>
      <section className="relative overflow-hidden rule-b">
        <Contours seed="connect" cx={0.82} cy={0.4} className="absolute inset-0 w-full h-full opacity-70" />
        <div className="wrap relative py-14 md:py-20 max-w-none">
          <h1 className="text-[2.5rem] md:text-[3.125rem] max-w-[14ch]">Shop Northfield from your assistant.</h1>
          <p className="mt-4 text-[17px] max-w-[52ch]">
            Northfield's catalogue is open to AI assistants through MCP, the standard way assistants connect to tools.
            Connect once, then ask in your own words. Your assistant reads the same products, sizes, stock and prices as
            this site. It can't buy anything: this is a demo store.
          </p>
          <div className="mt-8">
            <CopyUrl url={MCP_URL} />
          </div>
        </div>
      </section>

      <div className="wrap mt-14 grid gap-14 md:grid-cols-2">
        <section aria-labelledby="claude-h">
          <h2 id="claude-h" className="text-xl">
            Claude
          </h2>
          <ol className="mt-5 grid gap-4 text-[17px]">
            {[
              "Open claude.ai, go to Customize, then Connectors.",
              "Choose Add, then Add custom connector.",
              "Name it Northfield and paste the address above. Choose No sign-in, then Add.",
              "In a new chat, click +, open Connectors and switch Northfield on.",
            ].map((step, i) => (
              <li key={step} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-2 rule-t pt-3">
                <span className="narrow text-contour-deep font-semibold">{i + 1}</span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
          <p className="narrow text-xs text-ink-2 mt-4">
            From Anthropic's guide,{" "}
            <a className="link" href="https://claude.com/docs/connectors/custom/add-unlisted.md">
              Add a connector by URL
            </a>
            , checked 2 December 2026. On Team and Enterprise plans an owner adds it for the organisation.
          </p>
        </section>
        <section aria-labelledby="chatgpt-h">
          <h2 id="chatgpt-h" className="text-xl">
            ChatGPT
          </h2>
          <p className="mt-5 text-[17px]">
            ChatGPT can add a remote MCP server as a custom plugin. We haven't tested this connector there yet, so we're
            not listing steps we haven't checked.
          </p>
          <p className="narrow text-xs text-ink-2 mt-4">Unverified as of 2 December 2026.</p>
        </section>
      </div>

      <section aria-labelledby="ask-h" className="wrap mt-20">
        <h2 id="ask-h" className="text-xl">
          Things to ask
        </h2>
        <ul className="mt-6 grid gap-4 sm:grid-cols-2">
          {PROMPTS.map((p) => (
            <li key={p.ask} className="bg-card p-5 rule-t border-t-ink border-t-[1.5px]">
              <p className="text-lg leading-snug">"{p.ask}"</p>
              <p className="narrow text-[15px] text-ink-2 mt-3">You'll get back: {p.see.toLowerCase()}.</p>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
