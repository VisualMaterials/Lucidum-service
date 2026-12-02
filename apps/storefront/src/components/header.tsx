import { categories } from "@/lib/catalog";
import { categoryName } from "@/lib/format";
import { SearchMark, SurveyMark } from "./icons";
import { MarketLink, MarketSelect } from "./market";

export function Header() {
  return (
    <header className="rule-b bg-paper">
      <div className="wrap flex flex-wrap items-center gap-x-8 gap-y-2 py-4">
        <MarketLink href="/" className="flex items-center gap-2 text-lg font-extrabold tracking-tight mr-auto">
          <SurveyMark className="w-6 h-6 text-ink" />
          Northfield
        </MarketLink>
        <nav aria-label="Categories" className="order-3 w-full md:order-none md:w-auto">
          <ul className="flex gap-6 overflow-x-auto text-[15px] font-semibold">
            {categories.map((c) => (
              <li key={c}>
                <MarketLink href={`/c/${c}`} className="py-2 block hover:text-water">
                  {categoryName(c)}
                </MarketLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex items-center gap-4">
          <MarketLink href="/search" className="flex items-center gap-1.5 text-[15px] hover:text-water">
            <SearchMark className="w-5 h-5" />
            <span className="sr-only md:not-sr-only">Search</span>
          </MarketLink>
          <MarketSelect />
          <a href="/connect" className="link text-[15px] hidden sm:inline">
            Ask your assistant
          </a>
        </div>
      </div>
    </header>
  );
}
