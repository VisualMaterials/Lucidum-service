// The film's script: scene times, captions and which tiles match. Kept apart from mcp-film.ts so the Ask panel can
// render the captions without pulling three.js into every page's bundle; the film itself is imported on open.
export const SCENES = [0, 3.6, 7.0, 10.8, 17.2] as const;
export const END = 17.8;
export const CAPTIONS: [string, string][] = [
  ["It starts with a question.", "Asked in your own words, in any assistant that speaks MCP."],
  [
    "Your assistant makes it precise.",
    "It picks one of Northfield's tools and fills in the details. MCP carries the request.",
  ],
  ["Northfield checks its catalogue.", "The server looks up live facts: price, stock, sizes and delivery."],
  ["You get real products back.", "Your assistant answers with what Northfield actually sells. Nothing is invented."],
];
/** Catalogue tiles in the film: 20 products, three of which match the question. */
export const TILE_COUNT = 20;
export const MATCHED_TILES = [7, 11, 13];
