import { BagView } from "@/components/bag-view";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { bagIndex } from "@/lib/site";

export const metadata = { title: "Checkout" };

export default function CheckoutPage() {
  return (
    <>
      <Header />
      <main id="main" className="wrap">
        <div className="cat-hero">
          <p className="eyebrow">Checkout</p>
          <h1>
            Nearly <em>there.</em>
          </h1>
        </div>
        <BagView index={bagIndex} mode="checkout" />
      </main>
      <Footer />
    </>
  );
}
