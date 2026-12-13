import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { href } from "@/lib/paths";

export const metadata = { title: "Our story" };

export default function About() {
  return (
    <>
      <Header current="/about" />
      <main id="main" className="wrap">
        <article className="prose">
          <p className="eyebrow">Our story</p>
          <h1>
            A little shop that <em>isn't real</em>
          </h1>
          <p className="lede">
            Sorrel &amp; Fig is a fictional boutique, made for the Agent-Ready demo to show how a small shop can be
            found, understood and bought from inside AI assistants such as Claude.
          </p>
          <p>
            If it were real, it would be a narrow shop on a busy street: a small range chosen slowly, everything
            giftable, and someone behind the counter who asks who the present is for before suggesting anything. The
            website tries to do the same, and so does the shop's connection to Claude.
          </p>
          <p>
            The products, prices, ingredients and policies are invented. The photographs are AI-generated. Nothing can
            be bought.
          </p>
          <h2 id="delivery">Delivery and gift wrap</h2>
          <p>
            Orders placed by 2pm UK time on a working day leave the same day. UK next day is £6.95, UK standard £3.95 (2
            to 4 working days), Ireland €6.50 (3 to 6) and the US $12 (5 to 9). Face and body oils ship to the UK and
            Ireland only. Gift wrap is free on everything; a personalised notebook adds 3 working days.
          </p>
          <h2 id="returns">Returns</h2>
          <p>
            Unopened beauty and unused homeware can come back within 30 days for a full refund. Personalised items can't
            be returned unless they arrive damaged.
          </p>
          <p>
            <a className="btn" href={href("/connect")}>
              Shop from Claude
            </a>
          </p>
        </article>
      </main>
      <Footer />
    </>
  );
}
