import { href } from "@/lib/paths";
import { FigLeaf } from "./icons";

export function Footer() {
  return (
    <footer className="footer">
      <div className="wrap">
        <div className="footer-grid">
          <div>
            <a className="wordmark" href={href("/")}>
              <FigLeaf />
              Sorrel &amp; Fig
            </a>
            <p className="lede">Small luxuries, chosen slowly. Wrapped for free, and sent in time.</p>
          </div>
          <div>
            <h3>Shop</h3>
            <ul>
              <li>
                <a href={href("/c/beauty")}>Beauty</a>
              </li>
              <li>
                <a href={href("/c/gifts")}>Gifts</a>
              </li>
              <li>
                <a href={href("/c/home")}>Home</a>
              </li>
              <li>
                <a href={href("/gift-finder")}>Gift finder</a>
              </li>
            </ul>
          </div>
          <div>
            <h3>Help</h3>
            <ul>
              <li>
                <a href={href("/about#delivery")}>Delivery and wrapping</a>
              </li>
              <li>
                <a href={href("/about#returns")}>Returns</a>
              </li>
              <li>
                <a href={href("/search")}>Search</a>
              </li>
            </ul>
          </div>
          <div>
            <h3>With Claude</h3>
            <ul>
              <li>
                <a href={href("/connect")}>Shop from Claude</a>
              </li>
              <li>
                <a href={href("/about")}>Our story</a>
              </li>
            </ul>
          </div>
        </div>
        <div className="fictional">
          <span>
            Sorrel &amp; Fig is a fictional shop, made to demonstrate shopping with AI assistants. Its products, prices
            and policies are invented, and nothing here can be bought.
          </span>
          <span>Photographs are AI-generated and illustrative.</span>
        </div>
      </div>
    </footer>
  );
}
