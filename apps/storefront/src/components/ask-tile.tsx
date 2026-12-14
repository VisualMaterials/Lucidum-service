"use client";
// The full-width tile in a collection grid (spec §5.2): a question a shopper would ask, and the way to ask it.
// Until the Ask panel learns per-page prompts (spec S5) it opens the closest recorded demo, or Connect.
import { OnwardMark } from "./icons";
import { MarketLink } from "./market";
import { type DemoId, openTryMcp } from "./try-mcp-button";

export function AskTile({ line, demo }: { line: string; demo?: DemoId }) {
  return (
    <div className="ask-tile">
      <p className="serif">{line}</p>
      {demo ? (
        <button type="button" className="quiet ask-go" onClick={() => openTryMcp(demo)} aria-haspopup="dialog">
          Ask your assistant
          <OnwardMark className="onward" />
        </button>
      ) : (
        <MarketLink href="/connect" className="quiet ask-go">
          Connect your assistant
          <OnwardMark className="onward" />
        </MarketLink>
      )}
      <p className="ask-note">It reads the same catalogue as this page.</p>
    </div>
  );
}
