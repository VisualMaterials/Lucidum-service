import { BagView } from "@/components/bag-view";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { bagIndex } from "@/lib/site";

export const metadata = { title: "Your bag" };

export default function BagPage() {
  return (
    <>
      <Header />
      <main id="main" className="wrap">
        <div className="cat-hero">
          <h1>
            Your <em>bag</em>
          </h1>
        </div>
        <BagView index={bagIndex} mode="bag" />
      </main>
      <Footer />
    </>
  );
}
