"use client";
// The mega menu (spec §4.4.3): a full-height field-colour panel over the left of the page.
// A modal <dialog>, so focus is held inside it, Escape closes it and the page behind is inert.
// Desktop: categories left; the one in focus shows its products and an image card. Small screens:
// each category opens in place. Everything listed comes from the catalogue.
import { useEffect, useId, useRef, useState } from "react";
import type { MenuCategory } from "@/lib/chrome";
import { CloseMark, MenuMark, OnwardMark } from "./icons";
import { MarketLink, MarketSelect } from "./market";

const srcSet = (id: string, widths: number[]) =>
  widths.map((w) => `/photos/editorial/${id}-${w}.webp ${w}w`).join(", ");

export function MegaMenu({ categories }: { categories: MenuCategory[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const [active, setActive] = useState(categories[0]?.id ?? "");
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const current = categories.find((c) => c.id === active) ?? categories[0];

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    const onClose = () => {
      setOpen(false);
      document.documentElement.classList.remove("menu-open");
      opener.current?.focus();
    };
    d.addEventListener("close", onClose);
    return () => d.removeEventListener("close", onClose);
  }, []);

  const show = () => {
    dialog.current?.showModal();
    setOpen(true);
    document.documentElement.classList.add("menu-open"); // stops the page scrolling behind the panel
  };
  const hide = () => dialog.current?.close();

  if (!current) return null;

  return (
    <>
      <button
        ref={opener}
        type="button"
        className="head-act head-menu"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={show}
      >
        <MenuMark className="ico" />
        <span className="lbl">Menu</span>
      </button>

      {/* biome-ignore lint/a11y/useKeyWithClickEvents: Escape already closes a modal dialog; this is the backdrop click */}
      <dialog
        ref={dialog}
        className="menu"
        aria-labelledby={titleId}
        onClick={(e) => {
          // a click on the backdrop lands on the dialog element itself, outside its box
          if (e.target !== e.currentTarget) return;
          const r = e.currentTarget.getBoundingClientRect();
          if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) hide();
        }}
      >
        <div className="menu-top">
          <button type="button" className="head-act" onClick={hide}>
            <CloseMark className="ico" />
            <span className="lbl">Close</span>
          </button>
          <h2 id={titleId} className="sr-only">
            Menu
          </h2>
        </div>

        <div className="menu-body">
          {/* Desktop: two panes */}
          <nav className="menu-panes" aria-label="Shop by category">
            <ul className="menu-cats">
              {categories.map((c) => (
                <li key={c.id}>
                  <MarketLink
                    href={`/c/${c.id}`}
                    className={`menu-cat ${c.id === current.id ? "on" : ""}`}
                    onPointerEnter={() => setActive(c.id)}
                    onFocus={() => setActive(c.id)}
                  >
                    <span className="serif">{c.name}</span>
                    <span className="n">{c.count}</span>
                  </MarketLink>
                </li>
              ))}
            </ul>
            <div className="menu-detail" aria-live="off">
              <ul className="menu-items">
                <li>
                  <MarketLink href={`/c/${current.id}`} className="quiet menu-all">
                    All {current.name.toLowerCase()}
                    <OnwardMark className="onward" />
                  </MarketLink>
                </li>
                {current.items.map((i) => (
                  <li key={i.id}>
                    <MarketLink href={i.path} className="quiet">
                      {i.title}
                    </MarketLink>
                  </li>
                ))}
              </ul>
              {current.card && (
                <MarketLink href={current.card.path} className="menu-card" tabIndex={-1} aria-hidden="true">
                  <img
                    src={`/photos/editorial/${current.card.photo.id}-${current.card.photo.widths[0]}.webp`}
                    srcSet={srcSet(current.card.photo.id, current.card.photo.widths)}
                    sizes="280px"
                    width={current.card.photo.w}
                    height={current.card.photo.h}
                    alt=""
                    loading="lazy"
                    decoding="async"
                  />
                  <span className="cap serif">{current.card.title}</span>
                </MarketLink>
              )}
            </div>
          </nav>

          {/* Small screens: each category opens in place */}
          <nav className="menu-stack" aria-label="Shop by category">
            {categories.map((c) => (
              <details key={c.id} className="menu-fold">
                <summary>
                  <span className="serif">{c.name}</span>
                  <span className="n">{c.count}</span>
                </summary>
                <ul className="menu-items">
                  <li>
                    <MarketLink href={`/c/${c.id}`} className="quiet menu-all">
                      All {c.name.toLowerCase()}
                      <OnwardMark className="onward" />
                    </MarketLink>
                  </li>
                  {c.items.map((i) => (
                    <li key={i.id}>
                      <MarketLink href={i.path} className="quiet">
                        {i.title}
                      </MarketLink>
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </nav>
        </div>

        <div className="menu-foot">
          <ul>
            <li>
              <MarketLink href="/search" className="quiet">
                Search
              </MarketLink>
            </li>
            <li>
              <MarketLink href="/account" className="quiet">
                Your account
              </MarketLink>
            </li>
            <li>
              <MarketLink href="/connect" className="quiet">
                Connect your assistant
              </MarketLink>
            </li>
            <li>
              <MarketLink href="/how-it-works" className="quiet">
                How it works
              </MarketLink>
            </li>
          </ul>
          <MarketSelect visibleLabel />
        </div>
      </dialog>
    </>
  );
}
