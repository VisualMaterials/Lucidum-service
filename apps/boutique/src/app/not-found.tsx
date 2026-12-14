import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { Pic } from "@/components/pic";
import { href } from "@/lib/paths";

export default function NotFound() {
  return (
    <>
      <Header />
      <main id="main" className="wrap">
        <div className="prose">
          <span className="nf-art">
            <Pic name="E10" sizes="200px" />
          </span>
          <h1>
            This page has <em>wandered off.</em>
          </h1>
          <p className="lede">It might have been a gift. Let's find you another.</p>
          <p>
            <a className="btn" href={href("/")}>
              Back to the shop
            </a>
          </p>
        </div>
      </main>
      <Footer />
    </>
  );
}
