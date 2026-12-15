"use client";
import { useState } from "react";
import { href } from "@/lib/paths";
import { DemoSwitch } from "./demo-switch";
import { Bag, FigLeaf, Menu, Search } from "./icons";

const NAV = [
  { path: "/c/beauty", label: "Beauty" },
  { path: "/c/gifts", label: "Gifts" },
  { path: "/c/home", label: "Home" },
  { path: "/gift-finder", label: "Gift finder" },
  { path: "/about", label: "Our story" },
];

export function Header({ current }: { current?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <DemoSwitch />
      <p className="announce">
        <strong>Free gift wrap</strong> on everything · Order by 2pm for next-day UK delivery · A fictional demo shop
      </p>
      <header className="header">
        <div className="wrap header-inner">
          <button
            type="button"
            className="menu-toggle"
            aria-expanded={open}
            aria-controls="nav"
            onClick={() => setOpen((o) => !o)}
          >
            <Menu />
            <span className="visually-hidden">Menu</span>
          </button>
          <nav id="nav" className={`nav${open ? " open" : ""}`} aria-label="Shop">
            {NAV.map((n) => (
              <a key={n.path} href={href(n.path)} aria-current={current === n.path ? "page" : undefined}>
                {n.label}
              </a>
            ))}
          </nav>
          <a className="wordmark" href={href("/")}>
            <FigLeaf />
            Sorrel &amp; Fig
          </a>
          <div className="tools">
            <a href={href("/search")}>
              <Search />
              <span className="label">Search</span>
            </a>
            <a href={href("/bag")} data-gate-cap="basket-handoff">
              <Bag />
              <span className="label">Bag</span>
            </a>
          </div>
        </div>
      </header>
    </>
  );
}
