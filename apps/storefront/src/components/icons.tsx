// A small custom set drawn as map symbols (docs/style.md: no Lucide, no emoji).
// Icons are decorative (aria-hidden); the text beside them carries the meaning.
type P = { className?: string };

/** Ordnance-survey trig point: the brand mark. */
export const SurveyMark = ({ className }: P) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path d="M12 2.5 21.5 20h-19z" fill="none" stroke="currentColor" strokeWidth="1.6" />
    <circle cx="12" cy="14" r="2.4" fill="currentColor" />
  </svg>
);

export const SearchMark = ({ className }: P) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <circle cx="10.5" cy="10.5" r="6" fill="none" stroke="currentColor" strokeWidth="1.6" />
    <path d="M15 15l5.5 5.5" stroke="currentColor" strokeWidth="1.6" />
  </svg>
);

/** A footpath, dashed as on a map: used for links onward to the assistant. */
export const PathMark = ({ className }: P) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path d="M3 18c4-1 5-6 9-7s5-5 9-6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeDasharray="2.5 2.5" />
    <circle cx="21" cy="5" r="1.8" fill="currentColor" />
  </svg>
);

/** A signal: the mark for "Try the MCP". The arcs pulse gently (CSS, off under reduced motion). */
export const SignalMark = ({ className }: P) => (
  <svg viewBox="0 0 20 20" className={`sig ${className ?? ""}`} aria-hidden="true">
    <circle cx="4" cy="15" r="2" fill="currentColor" />
    <path d="M4 9a6 6 0 0 1 6 6M4 4a11 11 0 0 1 11 11" fill="none" stroke="currentColor" strokeWidth="1.7" />
  </svg>
);

/** A generic assistant mark (no provider logos inside our own animation). */
export const AssistantMark = ({ className }: P) => (
  <svg viewBox="0 0 20 20" className={className} aria-hidden="true">
    <path d="M10 2c.6 3.9 2.1 5.4 6 6-3.9.6-5.4 2.1-6 6-.6-3.9-2.1-5.4-6-6 3.9-.6 5.4-2.1 6-6Z" fill="currentColor" />
    <path
      d="M16 13c.3 1.6.9 2.2 2.5 2.5-1.6.3-2.2.9-2.5 2.5-.3-1.6-.9-2.2-2.5-2.5 1.6-.3 2.2-.9 2.5-2.5Z"
      fill="currentColor"
    />
  </svg>
);

/** Category glyphs for photo placeholders. */
export const CategoryGlyph = ({ category, className }: { category: string; className?: string }) => {
  const d: Record<string, string> = {
    jackets: "M9 3c1.5 1 4.5 1 6 0l4 2.5 2 7-3 1-1-4V21H7V9.5l-1 4-3-1 2-7z",
    footwear: "M6 4h6l.6 7 7 2.6c1.4.5 2 1.6 2 3v.9H2.4l.6-4z",
    bags: "M7 6a5 5 0 0 1 10 0v1h2v14H5V7h2zM9 6v1h6V6a3 3 0 0 0-6 0z",
    camping: "M2 20 12 5l10 15zM12 5l-3 15h6z",
    accessories: "M12 3a6 6 0 0 1 6 6c0 4-6 12-6 12S6 13 6 9a6 6 0 0 1 6-6z",
  };
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        d={d[category] ?? d.accessories}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
    </svg>
  );
};

/** Menu: three survey lines of unequal length, like contour ticks. */
export const MenuMark = ({ className }: P) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path d="M3 7h18M3 12h14M3 17h18" fill="none" stroke="currentColor" strokeWidth="1.5" />
  </svg>
);

export const CloseMark = ({ className }: P) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path d="M5.5 5.5l13 13M18.5 5.5l-13 13" fill="none" stroke="currentColor" strokeWidth="1.5" />
  </svg>
);

/** A stuff sack with a drawcord: the bag. */
export const BagMark = ({ className }: P) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path
      d="M6 8.5h12l-1 12H7zM9 8.5V7a3 3 0 0 1 6 0v1.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
  </svg>
);

/** Onward: a contour line that eases level and ends in a single barb, our own arrow (spec §4.4.6). */
export const OnwardMark = ({ className }: P) => (
  <svg viewBox="0 0 22 12" className={className} aria-hidden="true">
    <path
      d="M1 9.5C5 9.5 7 6.5 11 6.5h9M16 2.5l4 4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);
