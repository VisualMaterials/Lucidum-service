import type { Metadata } from "next";
import { Contours } from "@/components/contours";
import { CopyUrl } from "@/components/copy-url";
import { CLAUDE_INSTALL, chatUrl, EXAMPLES, MCP_URL, withTool } from "@/lib/prompts";

export const metadata: Metadata = { title: "Connect your assistant" };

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
          <a className="connect-add" href={CLAUDE_INSTALL} target="_blank" rel="noopener noreferrer">
            Add Northfield to Claude
          </a>
          <p className="mt-3 text-[15px] text-ink-2 max-w-[46ch]">
            Opens Claude's Add custom connector form with Northfield's name and address filled in. Check them, choose No
            sign-in, then Add. Or do it by hand:
          </p>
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
            , and the install link from{" "}
            <a className="link" href="https://claude.com/docs/connectors/building/directory-vs-custom.md">
              Directory listings and custom connectors
            </a>
            , checked 3 December 2026. On Team and Enterprise plans an owner adds it for the organisation.
          </p>
        </section>
        <section aria-labelledby="chatgpt-h">
          <h2 id="chatgpt-h" className="text-xl">
            ChatGPT
          </h2>
          <p className="mt-5 text-[17px]">
            ChatGPT has no install link that fills the form in, so this takes a minute by hand. Copy the address first:{" "}
            <code className="break-all">{MCP_URL}</code>
          </p>
          <a className="connect-add" href="https://chatgpt.com/plugins" target="_blank" rel="noopener noreferrer">
            Open ChatGPT Plugins
          </a>
          <ol className="mt-5 grid gap-2 text-[15px] list-decimal pl-5">
            <li>Select the plus button, then Add custom MCP server.</li>
            <li>Name it Northfield, paste the address and choose No authentication.</li>
            <li>Read the risk warning, select I understand and want to continue, then Create as a plugin.</li>
            <li>Open it under your personal plugins and select the plus button to install it.</li>
            <li>On the ChatGPT home page, switch from Chat to Work, type @ and pick Northfield.</li>
          </ol>
          <p className="narrow text-xs text-ink-2 mt-4">
            From OpenAI's{" "}
            <a className="link" href="https://developers.openai.com/plugins/quickstart">
              plugin quickstart
            </a>
            , checked 3 December 2026. Your account or workspace policy decides whether custom MCP servers are allowed.
            We haven't yet tested Northfield in ChatGPT ourselves.
          </p>
        </section>
      </div>

      <section aria-labelledby="ask-h" className="wrap mt-20">
        <h2 id="ask-h" className="text-xl">
          Things to ask
        </h2>
        <p className="mt-3 text-[15px] text-ink-2 max-w-[60ch]">
          Each opens a new chat with the message ready to send. Connect Northfield first.
        </p>
        <ul className="mt-6 grid gap-4 sm:grid-cols-2">
          {EXAMPLES.map((p) => (
            <li key={p.body} className="bg-card p-5 rule-t border-t-ink border-t-[1.5px] grid gap-3 content-start">
              <p className="text-lg leading-snug">"{p.body}"</p>
              <p className="narrow text-[15px] text-ink-2">You'll get back: {p.see.toLowerCase()}.</p>
              <p className="flex flex-wrap gap-x-5 gap-y-1 text-[15px]">
                <a
                  className="link"
                  href={chatUrl("claude", withTool(p.body, "claude"))}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Ask in Claude
                </a>
                <a
                  className="link"
                  href={chatUrl("chatgpt", withTool(p.body, "chatgpt"))}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Ask in ChatGPT
                </a>
              </p>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
