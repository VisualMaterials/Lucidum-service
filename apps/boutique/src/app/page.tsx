import { CopyPrompt } from "@/components/copy-prompt";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { Arrow, Gift, Refill, Van } from "@/components/icons";
import { OrderBy } from "@/components/order-by";
import { Pic } from "@/components/pic";
import { ProductCard } from "@/components/product-card";
import { href } from "@/lib/paths";
import { byId, CATEGORIES, catalog, photo } from "@/lib/site";

const DOOR_ART: Record<string, string> = { beauty: "E02", gifts: "E03", home: "E04" };
const NEW_IN = ["sf-009", "sf-023", "sf-005", "sf-015", "sf-001", "sf-020", "sf-011", "sf-024"];
const EDITS = [
  { title: "For Mum", note: "Baths, candles and a throw to sink into.", q: "for mum", tint: "peony", art: "E05" },
  {
    title: "Under £30",
    note: "Small, lovely and still beautifully wrapped.",
    q: "under30",
    tint: "butter",
    art: "E06",
  },
  {
    title: "A new home",
    note: "Housewarming gifts they'll actually use.",
    q: "housewarming",
    tint: "pistachio",
    art: "sf-016-detail",
  },
  {
    title: "Just for you",
    note: "Because a long week deserves a long bath.",
    q: "self-care",
    tint: "cherry",
    art: "sf-005-detail",
  },
];

export default function Home() {
  const hero = photo("E01");
  return (
    <>
      <Header />
      <main id="main">
        <section className="hero">
          <div className="hero-media">
            {hero ? (
              <img
                src={hero.src}
                srcSet={hero.srcSet}
                sizes="(max-width: 900px) 100vw, 58vw"
                width={hero.width}
                height={hero.height}
                alt="A sunny bathroom shelf with face oil, cleansing balm, hand cream and sweet peas in a green vase"
                fetchPriority="high"
              />
            ) : null}
          </div>
          <div className="hero-copy">
            <p className="eyebrow rise">Beauty · Gifts · Home</p>
            <h1 className="rise-2">
              Small luxuries, <em>chosen slowly.</em>
            </h1>
            <p className="lede rise-3">
              A little shop of things that make ordinary days feel softer. Everything is wrapped for free and sent in
              time for the day that matters.
            </p>
            <div className="actions rise-3">
              <a className="btn" href={href("/gift-finder")}>
                Find a gift <Arrow />
              </a>
              <a className="btn btn-ghost" href={href("/c/beauty")}>
                Shop beauty
              </a>
            </div>
          </div>
          <div className="hero-stamp" aria-hidden="true">
            Wrapped
            <br />
            for free
          </div>
        </section>

        <OrderBy
          rules={catalog.store.dispatch ?? { cutoff_local: "14:00", dispatch_weekdays: [1, 2, 3, 4, 5], holidays: [] }}
        />

        <section className="section">
          <div className="wrap">
            <div className="section-head">
              <div>
                <p className="eyebrow">Three little shops</p>
                <h2>
                  Where would you <em>like to start?</em>
                </h2>
              </div>
            </div>
            <div className="doors">
              {CATEGORIES.map((c) => {
                const art = photo(DOOR_ART[c.id] ?? "");
                return (
                  <a key={c.id} className={`door door-${c.tint}`} href={href(`/c/${c.id}`)}>
                    <h3>{c.name}</h3>
                    <p>{c.blurb}</p>
                    <span className="go">
                      <Arrow />
                    </span>
                    {art ? (
                      <span className="door-art">
                        <img
                          src={art.src}
                          srcSet={art.srcSet}
                          sizes="(max-width: 900px) 60vw, 25vw"
                          alt=""
                          width={art.width}
                          height={art.height}
                          loading="lazy"
                        />
                      </span>
                    ) : null}
                  </a>
                );
              })}
            </div>
          </div>
        </section>

        <section className="section cat-peony">
          <div className="wrap">
            <div className="section-head">
              <div>
                <p className="eyebrow">Gift edits</p>
                <h2>
                  Who are you <em>shopping for?</em>
                </h2>
              </div>
              <a className="link-arrow" href={href("/gift-finder")}>
                Open the gift finder
              </a>
            </div>
            <div className="edits">
              {EDITS.map((e) => (
                <a
                  key={e.title}
                  className={`edit edit-${e.tint}`}
                  href={href(`/gift-finder?for=${encodeURIComponent(e.q)}`)}
                >
                  <span className="edit-art">
                    <Pic name={e.art} sizes="(max-width: 900px) 50vw, 25vw" />
                  </span>
                  <h3>{e.title}</h3>
                  <p>{e.note}</p>
                </a>
              ))}
            </div>
          </div>
        </section>

        <section className="section">
          <div className="wrap">
            <div className="section-head">
              <div>
                <p className="eyebrow">Loved this week</p>
                <h2>
                  New in and <em>nearly gone</em>
                </h2>
              </div>
              <a className="link-arrow" href={href("/c/gifts")}>
                See all gifts
              </a>
            </div>
            <div className="grid">
              {NEW_IN.map((id, n) => {
                const item = byId(id);
                return item ? <ProductCard key={id} item={item} priority={n < 4} /> : null;
              })}
            </div>
          </div>
        </section>

        <section className="section">
          <div className="wrap">
            <div className="twoup">
              <div className="twoup-media">
                <Pic name="E07" sizes="(max-width: 900px) 50vw, 25vw" />
                <Pic name="E08" sizes="(max-width: 900px) 50vw, 25vw" />
              </div>
              <div className="twoup-copy">
                <p className="eyebrow">The Sunday ritual</p>
                <h2>
                  An hour that's <em>only yours.</em>
                </h2>
                <ol>
                  <li>Light the Fig &amp; Cedar candle and let the wax pool reach the edge.</li>
                  <li>Two scoops of Fig Leaf Bath Soak, water as hot as you like.</li>
                  <li>Phone in another room. Tea in the peony mug. Nowhere to be.</li>
                </ol>
                <p>
                  <a className="btn" href={href("/products/sf-023")}>
                    Get it all in the Slow Sunday Box <Arrow />
                  </a>
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="section" data-gate-cap="guided-prompts">
          <div className="wrap">
            <div className="ask">
              <div>
                <p className="eyebrow">Shop from Claude</p>
                <h2>
                  Ask for a gift <em>in your own words.</em>
                </h2>
                <p className="lede">
                  Add Sorrel &amp; Fig to Claude and ask the way you'd ask a friend who works here. It checks what's in
                  stock and what will arrive in time.
                </p>
                <p>
                  <a className="btn" href={href("/connect")}>
                    How to connect <Arrow />
                  </a>
                </p>
              </div>
              <div className="prompts">
                <CopyPrompt text="My mum's birthday is Saturday. She loves baths and candles, about £60. What would you get her?" />
                <CopyPrompt text="I have the Fig & Cedar candle. What refills fit it?" />
                <CopyPrompt text="Something small for a friend with dry skin, under £40, that ships to Ireland." />
              </div>
            </div>
          </div>
        </section>

        <section className="section">
          <div className="wrap">
            <div className="sent">
              <Pic name="E09" sizes="(max-width: 1240px) 100vw, 1200px" />
            </div>
          </div>
          <div className="wrap promises">
            <div className="promise">
              <Gift />
              <p>
                <strong>Wrapped for free</strong>
                Tissue, ribbon and a handwritten card on every order.
              </p>
            </div>
            <div className="promise">
              <Van />
              <p>
                <strong>Sent in time</strong>
                Order by 2pm on a weekday for next-day UK delivery.
              </p>
            </div>
            <div className="promise">
              <Refill />
              <p>
                <strong>Refill, don't rebuy</strong>
                Our candles and diffusers take refills, again and again.
              </p>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
