import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { searchIndex } from "@/lib/site";
import { SearchClient } from "./search-client";

export const metadata = { title: "Search" };

export default function SearchPage() {
  return (
    <>
      <Header />
      <main id="main">
        <section className="cat-hero cat-pistachio">
          <div className="wrap">
            <p className="eyebrow">Search</p>
            <h1>
              What are you <em>looking for?</em>
            </h1>
            <SearchClient index={searchIndex} />
          </div>
        </section>
        <div className="section" />
      </main>
      <Footer />
    </>
  );
}
