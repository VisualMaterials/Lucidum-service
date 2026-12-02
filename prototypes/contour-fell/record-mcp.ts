// Records real MCP responses for the "Try the MCP" overlay's offline fallback.
// Run the server (PORT=3100 node apps/server/src/main.ts), then: node record-mcp.ts [mcp-url]
// The live site calls the server directly; the recording is only used where it can't (the published preview).
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const url = process.argv[2] ?? "http://127.0.0.1:3100/mcp";
export const DEMOS = [
  {
    id: "jacket",
    ask: "Find me a waterproof jacket under £150 that ships to the UK.",
    tool: "search_products",
    arguments: {
      query: "waterproof jacket",
      filters: { category: "jackets", max_price: 150, currency: "GBP", ship_to_country: "GB" },
      limit: 3,
    },
  },
  {
    id: "size",
    ask: "Is the Fellside jacket in stock in medium, delivered to the UK?",
    tool: "check_availability",
    arguments: { sku: "NF-001-M", quantity: 1, ship_to_country: "GB" },
  },
  {
    id: "ship",
    ask: "How fast can the Bothy 2 tent get to Ireland, and what does delivery cost?",
    tool: "get_shipping_options",
    arguments: { sku: "NF-010-STD", ship_to_country: "IE" },
  },
  {
    id: "boot",
    ask: "Tell me about the Scree Mid boot: sizes, weight and what it's made of.",
    tool: "get_product",
    arguments: { id: "nf-005" },
  },
];

async function rpc(id: number, method: string, params: unknown) {
  const t = performance.now();
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
  });
  const text = await res.text();
  const ms = Math.round(performance.now() - t);
  const json = text.trim().startsWith("{")
    ? JSON.parse(text)
    : JSON.parse(
        text
          .split("\n")
          .find((l) => l.startsWith("data:"))
          ?.slice(5) ?? "{}",
      );
  return { json, ms };
}

const out = [];
for (const [i, d] of DEMOS.entries()) {
  const { json, ms } = await rpc(i + 1, "tools/call", { name: d.tool, arguments: d.arguments });
  if (!json.result) throw new Error(`${d.tool}: ${JSON.stringify(json).slice(0, 300)}`);
  out.push({ ...d, result: json.result, ms });
  console.log(d.tool, ms, "ms", JSON.stringify(json.result).length, "bytes");
}
writeFileSync(
  join(import.meta.dirname, "mcp-recorded.json"),
  `${JSON.stringify({ recorded_at: new Date().toISOString(), source: "apps/server, the same code and catalogue as the live server", demos: out }, null, 2)}\n`,
);
