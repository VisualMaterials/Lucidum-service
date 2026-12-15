import { CopyPrompt } from "@/components/copy-prompt";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";

export const metadata = { title: "Shop from Claude" };

export default function Connect() {
  return (
    <>
      <Header />
      <main id="main" className="wrap">
        <article className="prose">
          <p className="eyebrow">Shop from Claude</p>
          <h1>
            Ask for a gift <em>in your own words</em>
          </h1>
          <p className="lede">
            This shop has its own connection for AI assistants. Add it to Claude as a custom connector, then ask the way
            you'd ask someone who works here.
          </p>
          <h2>1. Add the connector</h2>
          <p>
            In Claude, open Settings, then Connectors, then Add custom connector, and paste this shop's address: the
            page address with <code>/mcp</code> on the end, for example
          </p>
          <p className="copybox">https://&lt;this host&gt;/s/sorrel-and-fig/mcp</p>
          <h2>2. Ask</h2>
          <div className="prompts">
            <CopyPrompt text="My mum's birthday is Saturday. She loves baths and candles, about £60. What would you get her?" />
            <CopyPrompt text="I have the Fig & Cedar candle. What refills fit it?" />
            <CopyPrompt text="Put the lip mask for my sister and the bath soak for my mum in one basket." />
          </div>
          <p>
            Claude searches this shop's own catalogue, checks stock and delivery dates, and can hand you a basket to
            check out here. It's a demo: no order is placed.
          </p>
        </article>
      </main>
      <Footer />
    </>
  );
}
