import type { Metadata } from "next";
import { MarketLink } from "@/components/market";
import { editorialPhoto, editorialSrc, editorialSrcSet } from "@/lib/catalog";
import { type KitRow, money, TRIP, wetWeekend } from "@/lib/field-note";
import { formatMoney } from "@/lib/format";
import { chatUrl, tripPrompt } from "@/lib/prompts";

export const metadata: Metadata = {
  title: "Packing for a wet weekend",
  description: "Kit for two nights' wild camping in the rain, from Northfield's own kit list and catalogue.",
};

const ROLE: Record<string, string> = {
  shelter: "Tent",
  sleep: "Sleeping bag",
  cooking: "Stove",
  fuel: "Fuel",
  carry: "Pack",
  shell: "Waterproof jacket",
  insulation: "Warm layer",
  light: "Headtorch",
  hydration: "Water",
  footwear: "Boots",
  socks: "Socks",
  headwear: "Hat",
};

// Field note (spec storefront-finish §5.1.8, §6.7). Server component: every product, price and stock line
// below is a search_products result computed at build (lib/field-note.ts).
export default async function WetWeekend() {
  const note = await wetWeekend();
  const photo = editorialPhoto("E08");
  const shared = note.rows.filter((r) => r.per === "group");
  const each = note.rows.filter((r) => r.per === "person");

  return (
    <article className="fn">
      <header className="wrap fn-head">
        <h1 className="fn-title">Packing for a wet weekend</h1>
        <p className="fn-dek">
          Two nights' wild camping in the Lake District, two of you, rain on the way. Here is the kit, from Northfield's
          own list and what's in stock now.
        </p>
      </header>

      {photo && (
        <figure className="fn-fig">
          <img
            src={editorialSrc(photo)}
            srcSet={editorialSrcSet(photo)}
            sizes="100vw"
            width={photo.w}
            height={photo.h}
            alt={photo.alt}
            fetchPriority="high"
          />
        </figure>
      )}

      <div className="wrap fn-body">
        <div className="fn-prose">
          <p>
            Northfield's <code>plan_trip_kit</code> prompt tells an assistant how to plan a trip like this. Start from
            the store's kit list for the trip, here "{note.title}". Then search the catalogue once for each thing on it,
            filtered to that kind of kit and to delivery in the UK.
          </p>
          <p>
            Below are those searches, run against this catalogue when the page was built, and what each one returned.
            The first result is the pick; the second is there if it suits you better.
          </p>
          <p className="fn-list-note">{note.summary}</p>
        </div>

        <dl className="fn-trip" aria-label="The trip">
          <div>
            <dt>Trip</dt>
            <dd>{TRIP.trip}</dd>
          </div>
          <div>
            <dt>People</dt>
            <dd>{TRIP.people}</dd>
          </div>
          <div>
            <dt>Delivery</dt>
            <dd>United Kingdom</dd>
          </div>
          <div>
            <dt>Kit list</dt>
            <dd>
              <code>northfield://guides/kit-lists/{TRIP.list}</code>
            </dd>
          </div>
        </dl>

        <KitGroup title="Shared between you" rows={shared} />
        <KitGroup title="One each" rows={each} />

        <div className="fn-total">
          <p>
            The first picks for both of you come to{" "}
            <strong className="fn-sum">{money(note.totalPence, note.currency)}</strong>, at the lowest price each comes
            in.
          </p>
          {note.notSoldHere.length > 0 && (
            <p className="fn-also">
              You'll also want {joinList(note.notSoldHere)}. Northfield doesn't sell those; the kit list names them so
              they aren't forgotten.
            </p>
          )}
        </div>

        <aside className="fn-cta" aria-labelledby="own-h">
          <h2 id="own-h" className="serif">
            Plan your own
          </h2>
          <p>
            Tell your assistant where you're going and when you leave. It follows the same steps, checks your sizes with{" "}
            <code>recommend_size</code>, and only picks kit that arrives before you go.
          </p>
          <p className="ai-links">
            <a
              href={chatUrl("claude", tripPrompt("the UK", "claude"))}
              target="_blank"
              rel="noopener noreferrer"
              className="link"
            >
              Plan it in Claude
            </a>
            <a
              href={chatUrl("chatgpt", tripPrompt("the UK", "chatgpt"))}
              target="_blank"
              rel="noopener noreferrer"
              className="link"
            >
              Plan it in ChatGPT
            </a>
            <span className="ai-note">ChatGPT not yet tested with this store</span>
          </p>
          <p className="fn-connect">
            Needs Northfield connected to your assistant.{" "}
            <MarketLink href="/connect" className="link">
              How to connect
            </MarketLink>
          </p>
        </aside>
      </div>
    </article>
  );
}

function KitGroup({ title, rows }: { title: string; rows: KitRow[] }) {
  if (rows.length === 0) return null;
  return (
    <section className="fn-group" aria-label={title}>
      <h2 className="fn-gh">{title}</h2>
      <ul className="fn-rows">
        {rows.map((r) => (
          <KitLine key={r.role} row={r} />
        ))}
      </ul>
    </section>
  );
}

function KitLine({ row }: { row: KitRow }) {
  const [pick, alt] = row.picks;
  return (
    <li className="fn-row">
      <div className="fn-role">
        <h3>{ROLE[row.role] ?? row.role}</h3>
        <p className="fn-advice">{row.advice}</p>
        {row.need !== "essential" && (
          <p className="fn-need">{row.need === "recommended" ? "Recommended" : "Optional"}</p>
        )}
      </div>
      {pick ? (
        <div className="fn-pick">
          <MarketLink href={pick.path} className="fn-img" tabIndex={-1} aria-hidden="true">
            <img src={`/photos/${pick.id}/hero-640.webp`} alt="" width={96} height={120} loading="lazy" />
          </MarketLink>
          <div className="fn-ptext">
            <MarketLink href={pick.path} className="bag-name">
              {pick.title}
            </MarketLink>
            <span className="bag-var">
              {row.qty > 1 ? `${row.qty} × ` : ""}from {formatMoney(pick.price)}
              {!pick.in_stock && <span className="bag-warn"> · Out of stock</span>}
            </span>
            {alt && (
              <span className="fn-alt">
                Or{" "}
                <MarketLink href={alt.path} className="link">
                  {alt.title}
                </MarketLink>
                , from {formatMoney(alt.price)}
              </span>
            )}
          </div>
        </div>
      ) : (
        <p className="fn-none">Northfield has nothing for this.</p>
      )}
      <p className="fn-call">
        <span className="sr-only">The search: </span>
        search_products({"{"} query: "{row.call.query}", filters: {"{"} kit_role: "{row.call.filters.kit_role}",
        ship_to_country: "{row.call.filters.ship_to_country}" {"}"} {"}"})
      </p>
    </li>
  );
}

const joinList = (xs: string[]) =>
  xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
