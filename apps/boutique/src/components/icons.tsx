// Small inline SVG icons. Decorative unless given a title.
export const FigLeaf = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M16 2c-1.6 3-4.8 3.6-7.4 3.2.6 2.6-.4 4.8-2.6 6.2 2.2 1 3 3.4 2.4 5.8-2-.2-3.6.6-4.4 2.2 3.4.6 5.8 2.8 6.6 5.8 1.6-1.4 3.6-1.8 5.4-1.2V30h2v-6c1.8-.6 3.8-.2 5.4 1.2.8-3 3.2-5.2 6.6-5.8-.8-1.6-2.4-2.4-4.4-2.2-.6-2.4.2-4.8 2.4-5.8-2.2-1.4-3.2-3.6-2.6-6.2C20.8 5.6 17.6 5 16 2Zm-1 8h2v12h-2V10Z" />
  </svg>
);
export const Arrow = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <path d="M4 10h12M11 5l5 5-5 5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
export const Bag = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <path d="M5 8h14l-1 12H6L5 8Z" strokeLinejoin="round" />
    <path d="M9 8V6a3 3 0 0 1 6 0v2" />
  </svg>
);
export const Search = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <circle cx="11" cy="11" r="6.5" />
    <path d="m16 16 4.5 4.5" strokeLinecap="round" />
  </svg>
);
export const Menu = () => (
  <svg
    viewBox="0 0 24 24"
    width="26"
    height="26"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    aria-hidden="true"
  >
    <path d="M4 7h16M4 12h16M4 17h16" strokeLinecap="round" />
  </svg>
);
export const Gift = () => (
  <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <rect x="5" y="12" width="22" height="15" rx="1.5" />
    <path d="M3 8.5h26V12H3zM16 8.5V27M16 8.5c-2-4-7-5-7-2s5 2 7 2Zm0 0c2-4 7-5 7-2s-5 2-7 2Z" strokeLinejoin="round" />
  </svg>
);
export const Van = () => (
  <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <path d="M3 8h16v14H3zM19 13h6l4 5v4h-10z" strokeLinejoin="round" />
    <circle cx="9" cy="24" r="2.5" fill="var(--shell)" />
    <circle cx="23" cy="24" r="2.5" fill="var(--shell)" />
  </svg>
);
export const Refill = () => (
  <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <path d="M26 12a10 10 0 0 0-18-3M6 20a10 10 0 0 0 18 3" strokeLinecap="round" />
    <path d="M8 4v5h5M24 28v-5h-5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
export const Clock = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" strokeLinecap="round" />
  </svg>
);
