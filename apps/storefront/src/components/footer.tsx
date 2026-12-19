// The footer (spec §4.4.15). States what the store is, where it delivers, and what it doesn't do.
import { categories } from "@/lib/catalog";
import { deliveryFacts } from "@/lib/chrome";
import { categoryName, countryLabel } from "@/lib/format";
import { SurveyMark } from "./icons";
import { MarketLink, MarketSelect } from "./market";

const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

export function Footer() {
  const facts = deliveryFacts();
  const countries = list(facts.markets.map((m) => countryLabel(m.country)));
  return (
    <footer className="site-foot">
      <div className="foot-top wrap">
        <div className="foot-id">
          <p className="foot-wm">
            <SurveyMark className="wm-mark" />
            <span className="serif">Northfield Outdoor</span>
          </p>
          <p className="foot-truth">A fictional store, built to show how a catalogue is shopped by AI assistants.</p>
          <MarketSelect visibleLabel className="foot-market" />
        </div>

        <nav aria-label="Shop" className="foot-col">
          <h2>Shop</h2>
          <ul>
            {categories.map((c) => (
              <li key={c}>
                <MarketLink href={`/c/${c}`} className="quiet">
                  {categoryName(c)}
                </MarketLink>
              </li>
            ))}
            <li>
              <MarketLink href="/search" className="quiet">
                Search
              </MarketLink>
            </li>
          </ul>
        </nav>

        <nav aria-label="Assistants" className="foot-col">
          <h2>Assistants</h2>
          <ul>
            <li>
              <MarketLink href="/connect" className="quiet">
                Connect your assistant
              </MarketLink>
            </li>
            <li>
              <MarketLink href="/how-it-works" className="quiet">
                How it works
              </MarketLink>
            </li>
            <li>
              <MarketLink href="/account" className="quiet">
                Your account
              </MarketLink>
            </li>
          </ul>
        </nav>

        <div className="foot-col">
          <h2>Delivery and returns</h2>
          <p>Delivered to {countries}, where a product ships there.</p>
          {facts.returns && <p>{facts.returns}</p>}
        </div>
      </div>

      <div className="foot-base wrap">
        <p>No cookies. No trackers.</p>
        <p>Nothing here is for sale. Product photography is AI-generated and illustrative.</p>
      </div>
    </footer>
  );
}
