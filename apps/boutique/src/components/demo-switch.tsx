// The switcher between the demo stores (specs/demo-console/05-store-switcher.md): a small, light, translucent
// notch at the top centre of every page. It opens out when the mouse reaches the top edge (or on focus, or a
// tap on a phone). A native <details> menu, so it needs no JavaScript and works with the keyboard.
// Same component and look on every example store; only CURRENT differs.
import { BASE } from "@/lib/paths";

const STORES = [
  { id: "northfield", name: "Northfield Outdoor", vertical: "Outdoor kit", path: "/" },
  { id: "sorrel-and-fig", name: "Sorrel & Fig", vertical: "Beauty, gifts and home", path: `${BASE}/` },
] as const;
const CURRENT = "sorrel-and-fig";

export function DemoSwitch() {
  const current = STORES.find((s) => s.id === CURRENT) ?? STORES[0];
  return (
    <nav className="demo-switch" aria-label="Demo stores">
      <details className="demo-switch-menu">
        <summary className="demo-notch" aria-label={`Demo store: ${current.name}. Switch store`}>
          <span className="demo-notch-short" aria-hidden="true">
            Demo
          </span>
          <span className="demo-notch-long" aria-hidden="true">
            Demo store <span aria-hidden="true">·</span> {current.name}
          </span>
          <svg viewBox="0 0 10 6" aria-hidden="true" className="demo-switch-chev">
            <path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.3" />
          </svg>
        </summary>
        <ul>
          {STORES.map((s) => (
            <li key={s.id}>
              <a href={s.path} aria-current={s.id === CURRENT ? "page" : undefined}>
                <span className="demo-switch-name">{s.name}</span>
                <span className="demo-switch-sub">{s.vertical}</span>
              </a>
            </li>
          ))}
        </ul>
      </details>
    </nav>
  );
}
