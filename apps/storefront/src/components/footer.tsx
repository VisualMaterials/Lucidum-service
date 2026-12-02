import { categories } from "@/lib/catalog";
import { categoryName } from "@/lib/format";
import { SurveyMark } from "./icons";

export function Footer() {
  return (
    <footer className="rule-t mt-24">
      <div className="wrap grid gap-10 py-12 md:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))]">
        <div>
          <p className="flex items-center gap-2 text-lg font-extrabold tracking-tight">
            <SurveyMark className="w-6 h-6" />
            Northfield Outdoor
          </p>
          <p className="mt-3 text-ink-2 max-w-[38ch] text-[15px]">
            A fictional store, built to show how a retailer's catalogue can be shopped by AI assistants. Nothing here is
            for sale. Product photography is AI-generated and illustrative.
          </p>
        </div>
        <nav aria-label="Shop">
          <p className="narrow text-xs text-ink-2 mb-3">Shop</p>
          <ul className="grid gap-2 text-[15px]">
            {categories.map((c) => (
              <li key={c}>
                <a href={`/c/${c}`} className="hover:text-water">
                  {categoryName(c)}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <nav aria-label="Assistants">
          <p className="narrow text-xs text-ink-2 mb-3">Assistants</p>
          <ul className="grid gap-2 text-[15px]">
            <li>
              <a href="/connect" className="hover:text-water">
                Connect your assistant
              </a>
            </li>
            <li>
              <a href="/how-it-works" className="hover:text-water">
                How it works
              </a>
            </li>
          </ul>
        </nav>
        <div>
          <p className="narrow text-xs text-ink-2 mb-3">Delivery</p>
          <p className="text-[15px] text-ink-2">
            To the United Kingdom, United States, Germany, France and Ireland, where a product ships there.
          </p>
        </div>
      </div>
    </footer>
  );
}
