"use client";
// The full-width tile in a collection grid (spec §5.2): a question a shopper would ask, and the way to ask it.
// It opens the Ask panel, with questions about this aisle; the camping tile links its field note (spec §6.7).
import { OnwardMark } from "./icons";
import { MarketLink } from "./market";
import { type DemoId, openTryMcp } from "./try-mcp-button";

export function AskTile({ line, demo, note }: { line: string; demo?: DemoId; note?: { href: string; go: string } }) {
  return (
    <div className="ask-tile">
      <p className="serif">{line}</p>
      {note ? (
        <MarketLink href={note.href} className="quiet ask-go">
          {note.go}
          <OnwardMark className="onward" />
        </MarketLink>
      ) : (
        <button type="button" className="quiet ask-go" onClick={() => openTryMcp(demo)} aria-haspopup="dialog">
          Ask your assistant
          <OnwardMark className="onward" />
        </button>
      )}
      <p className="ask-note">It reads the same catalogue as this page.</p>
    </div>
  );
}
