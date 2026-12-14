"use client";
// The assistant band on the home page (spec §5.1 item 6, §6.1). Three questions a shopper would ask, each
// opening the film of that exact question, answered at build by the store's real tools (lib/mcp-demos.ts).
import { OnwardMark } from "./icons";
import { MarketLink } from "./market";
import { type DemoId, openTryMcp } from "./try-mcp-button";

/** What each answer shows, by demo. The questions themselves come from lib/mcp-demos.ts. */
const SEE: Record<DemoId, string> = {
  jacket: "A shortlist with prices and stock",
  size: "Stock by size, and delivery",
  ship: "Each delivery option and its cost",
  boot: "Materials, weight and sizes in stock",
};
const SHOW: DemoId[] = ["jacket", "size", "ship"];

export function HomeAssist({ asks }: { asks: { id: DemoId; ask: string }[] }) {
  return (
    <section aria-labelledby="assist-h" className="home-assist">
      <div className="assist-intro">
        <p className="assist-k">With your assistant</p>
        <h2 id="assist-h" className="serif">
          Shop this store from Claude.
        </h2>
        <p className="assist-lede">
          Ask in your own words. Your assistant reads the same catalogue as these pages: prices, sizes in stock and
          delivery dates for your country.
        </p>
        <MarketLink href="/connect" className="quiet assist-connect">
          Connect your assistant
          <OnwardMark className="onward" />
        </MarketLink>
      </div>
      <ul className="assist-asks">
        {asks
          .filter((a) => SHOW.includes(a.id))
          .map((a) => (
            <li key={a.id}>
              <button type="button" onClick={() => openTryMcp(a.id)} aria-haspopup="dialog">
                <span className="ask-q serif">“{a.ask}”</span>
                <span className="ask-see">
                  {SEE[a.id]}
                  <span className="ask-play">
                    See the answer
                    <OnwardMark className="onward" />
                  </span>
                </span>
              </button>
            </li>
          ))}
      </ul>
    </section>
  );
}
