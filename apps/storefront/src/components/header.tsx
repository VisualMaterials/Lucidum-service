// The site header (spec §4.4.2): menu and categories left, wordmark centred, search, Ask and Bag right.
// Server component: the catalogue data is read at build and handed to the client pieces.
import { categories } from "@/lib/catalog";
import { menuCategories } from "@/lib/chrome";
import { categoryName } from "@/lib/format";
import { BagLink } from "./bag-link";
import { HeaderBar, HeaderSearch, SearchLink } from "./header-bar";
import { SurveyMark } from "./icons";
import { MarketLink } from "./market";
import { MegaMenu } from "./mega-menu";
import { TryMcpButton } from "./try-mcp-button";

export function Header() {
  return (
    <HeaderBar>
      <div className="head-l">
        <MegaMenu categories={menuCategories()} />
        <SearchLink />
        <nav aria-label="Categories" className="head-cats">
          <ul>
            {categories.map((c) => (
              <li key={c}>
                <MarketLink href={`/c/${c}`} className="quiet">
                  {categoryName(c)}
                </MarketLink>
              </li>
            ))}
          </ul>
        </nav>
      </div>

      <MarketLink href="/" className="wordmark">
        <SurveyMark className="wm-mark" />
        <span>Northfield</span>
      </MarketLink>

      <div className="head-r">
        <HeaderSearch />
        <TryMcpButton className="head-act head-ask" demo="jacket">
          Ask
        </TryMcpButton>
        <BagLink />
      </div>
    </HeaderBar>
  );
}
