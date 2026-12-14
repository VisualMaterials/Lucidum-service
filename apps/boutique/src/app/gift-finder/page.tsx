import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { searchIndex } from "@/lib/site";
import { Finder } from "./finder";

export const metadata = { title: "Gift finder" };

export default function GiftFinder() {
  return (
    <>
      <Header current="/gift-finder" />
      <main id="main">
        <section className="cat-hero cat-butter">
          <div className="wrap">
            <p className="eyebrow">Gift finder</p>
            <h1>
              The right gift, <em>in time.</em>
            </h1>
            <p className="lede">Tell us who it's for, your budget and the day it needs to arrive.</p>
            <Finder index={searchIndex} />
          </div>
        </section>
        <div className="section" />
      </main>
      <Footer />
    </>
  );
}
