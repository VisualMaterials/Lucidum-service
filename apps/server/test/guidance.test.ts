import { createHash } from "node:crypto";
import { loadCatalog } from "@agent-ready/catalog-core";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import {
  CallToolResultSchema,
  type ElicitRequest,
  ElicitRequestSchema,
  type ElicitResult,
  ErrorCode,
  ResultSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { afterEach, describe, expect, it } from "vitest";
import { createServer, type ServerConfig } from "../src/index.ts";
import { KIT_LISTS } from "../src/kit-lists.ts";
import { FIT_ADJUSTMENTS, recommendSize } from "../src/sizing.ts";
import { parseFrontmatter } from "../src/skills.ts";
import { checkResult, connect, errorOf } from "./helpers.ts";

const catalog = loadCatalog();
const promptText = (r: { messages: { content: unknown }[] }) =>
  (r.messages[0]?.content as { text?: string } | undefined)?.text ?? "";
const resourceText = (r: { contents: unknown[] }) => (r.contents[0] as { text?: string } | undefined)?.text ?? "";
const closers: (() => Promise<void>)[] = [];
afterEach(async () => {
  while (closers.length) await closers.pop()?.();
});

/** An in-process client that declares form elicitation and answers with `answer`. */
async function elicitingClient(answer: (req: ElicitRequest) => ElicitResult, config: ServerConfig = {}) {
  const app = createServer({ rateLimit: false, logger: () => {}, ui: false, ...config });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await app.createMcpServer().connect(serverSide);
  const client = new Client({ name: "eliciting", version: "0.0.0" }, { capabilities: { elicitation: { form: {} } } });
  const asked: ElicitRequest[] = [];
  client.setRequestHandler(ElicitRequestSchema, (req) => {
    asked.push(req);
    return answer(req);
  });
  await client.connect(clientSide);
  const call = async (args: Record<string, unknown>) => {
    const r = await client.request(
      { method: "tools/call", params: { name: "recommend_size", arguments: args } },
      CallToolResultSchema,
    );
    checkResult("recommend_size", r);
    return r.structuredContent as unknown as ReturnType<typeof recommendSize>;
  };
  return { client, call, asked };
}

describe("capabilities", () => {
  it("advertises tools, prompts, resources and the skills extension", async () => {
    const { client } = await connect({ ui: false });
    expect(client.getServerCapabilities()).toMatchObject({
      tools: {},
      prompts: {},
      resources: {},
      extensions: { "io.modelcontextprotocol/skills": {} },
    });
  });
});

describe("prompts", () => {
  it("lists the three prompts in a fixed order with their arguments", async () => {
    const { client } = await connect({ ui: false });
    const { prompts } = await client.listPrompts();
    expect(prompts.map((p) => p.name)).toEqual(["plan_trip_kit", "check_my_fit", "compare_with"]);
    const args = Object.fromEntries(prompts.map((p) => [p.name, p.arguments?.map((a) => [a.name, a.required])]));
    expect(args).toEqual({
      plan_trip_kit: [
        ["trip", true],
        ["nights", true],
        ["people", true],
        ["leave_date", true],
        ["ship_to_country", true],
        ["budget", false],
        ["already_own", false],
      ],
      check_my_fit: [
        ["product_id", true],
        ["usual_uk_size", false],
      ],
      compare_with: [
        ["product_id", true],
        ["other_product", true],
      ],
    });
    expect((await client.listPrompts()).prompts).toEqual(prompts);
  });

  it("plan_trip_kit asks for a kit list by kit_role, filtered with arrive_by, skipping kit already owned", async () => {
    const { client } = await connect({ ui: false });
    const r = await client.getPrompt({
      name: "plan_trip_kit",
      arguments: {
        trip: "a wild camp in the Cairngorms",
        nights: "2",
        people: "2",
        leave_date: "2026-12-11",
        ship_to_country: "GB",
        budget: "£400",
        already_own: "a gas stove",
      },
    });
    expect(r.messages).toHaveLength(1);
    const text = promptText(r);
    expect(r.messages[0]?.role).toBe("user");
    for (const s of [
      "a wild camp in the Cairngorms",
      "£400",
      "a gas stove",
      "kit_role",
      "arrive_by",
      "compatible_with",
      "Skip any kit_role",
      "northfield://guides/kit-lists/",
      "wild-camp-2-nights",
    ]) {
      expect(text).toContain(s);
    }
  });

  it("check_my_fit works with and without a usual size", async () => {
    const { client } = await connect({ ui: false });
    const withSize = await client.getPrompt({
      name: "check_my_fit",
      arguments: { product_id: "nf-005", usual_uk_size: "8" },
    });
    const t1 = promptText(withSize);
    expect(t1).toContain('usual_uk_size "8"');
    expect(t1).toContain("northfield://guides/fit/nf-005");
    const without = await client.getPrompt({ name: "check_my_fit", arguments: { product_id: "nf-005" } });
    expect(promptText(without)).toContain("not given");
  });

  it("compare_with makes no claims about the rival beyond what the shopper or a source gives", async () => {
    const { client } = await connect({ ui: false });
    const r = await client.getPrompt({
      name: "compare_with",
      arguments: { product_id: "nf-001", other_product: "a £120 waterproof I saw in another shop" },
    });
    const text = promptText(r);
    expect(text).toContain("a £120 waterproof I saw in another shop");
    expect(text).toMatch(/only what I've said here or a source you can cite/);
    expect(text).toMatch(/unknown rather than guess/);
    expect(text).toMatch(/including when the other product is/);
  });

  it("no prompt tells the assistant to favour Northfield or ignore the shopper", async () => {
    const { client } = await connect({ ui: false });
    const full = { trip: "t", nights: "1", people: "1", leave_date: "2026-12-11", ship_to_country: "GB" };
    const texts = await Promise.all([
      client.getPrompt({ name: "plan_trip_kit", arguments: full }),
      client.getPrompt({ name: "check_my_fit", arguments: { product_id: "nf-001" } }),
      client.getPrompt({ name: "compare_with", arguments: { product_id: "nf-001", other_product: "x" } }),
    ]);
    for (const r of texts) {
      const text = promptText(r);
      expect(text).not.toMatch(/\b(prefer|always recommend|only recommend|instead of other|ignore)\b/i);
    }
  });

  it("rejects unknown prompts, missing required arguments and over-long ones", async () => {
    const { client } = await connect({ ui: false });
    await expect(client.getPrompt({ name: "nope" })).rejects.toThrow(/Unknown prompt/);
    await expect(client.getPrompt({ name: "check_my_fit", arguments: {} })).rejects.toThrow(
      /needs the argument "product_id"/,
    );
    await expect(
      client.getPrompt({ name: "compare_with", arguments: { product_id: "nf-001", other_product: "x".repeat(501) } }),
    ).rejects.toThrow(/longer than 500/);
  });
});

describe("resources", () => {
  const charts = catalog.store.size_charts ?? [];
  const fitted = catalog.items.filter((i) => i.fit);
  const expected = [
    "northfield://policies/returns",
    "northfield://policies/delivery",
    ...charts.map((c) => `northfield://guides/size-charts/${c.id}`),
    ...fitted.map((i) => `northfield://guides/fit/${i.id}`),
    "northfield://guides/kit-lists/wild-camp-2-nights",
    "northfield://guides/kit-lists/winter-day-hike",
    "northfield://guides/kit-lists/summer-day-hike",
    "skill://northfield-fitting/SKILL.md",
  ];

  it("lists the guides, policies and skill in a stable order", async () => {
    const { client } = await connect({ ui: false });
    const first = (await client.listResources()).resources;
    expect(first.map((r) => r.uri)).toEqual(expected);
    expect((await client.listResources()).resources).toEqual(first);
    for (const r of first) expect(r.mimeType).toBe("text/markdown");
  });

  it("lists the three templates in a stable order", async () => {
    const { client } = await connect({ ui: false });
    const { resourceTemplates } = await client.listResourceTemplates();
    expect(resourceTemplates.map((t) => t.uriTemplate)).toEqual([
      "northfield://guides/size-charts/{chart_id}",
      "northfield://guides/fit/{product_id}",
      "northfield://guides/kit-lists/{trip_type}",
    ]);
    expect((await client.listResourceTemplates()).resourceTemplates).toEqual(resourceTemplates);
  });

  it("reads every listed resource as markdown, the same each time", async () => {
    const { client } = await connect({ ui: false });
    for (const uri of expected) {
      const a = await client.readResource({ uri });
      expect(a.contents).toHaveLength(1);
      expect(a.contents[0]).toMatchObject({ uri, mimeType: "text/markdown" });
      expect(resourceText(a).length).toBeGreaterThan(50);
      expect(await client.readResource({ uri })).toEqual(a);
    }
  });

  it("renders policies and charts from the fixture's own data", async () => {
    const { client } = await connect({ ui: false });
    const text = async (uri: string) => resourceText(await client.readResource({ uri }));
    const returns = await text("northfield://policies/returns");
    expect(returns).toContain(catalog.items[0]?.returns_policy);
    const delivery = await text("northfield://policies/delivery");
    expect(delivery).toContain("14:00");
    expect(delivery).toContain("2026-12-28 (Boxing Day (substitute day))");
    expect(delivery).toContain("| GB | Next day | 9.95 GBP or 12.95 GBP | 1 |");
    const footwear = await text("northfield://guides/size-charts/footwear");
    expect(footwear).toContain("| UK 8 | 8 | 257-264 |");
    const scree = await text("northfield://guides/fit/nf-005");
    expect(scree).toContain("Runs about half a size small");
    expect(scree).toContain("UK 8 (NF-005-UK8): out of stock");
    const camp = await text("northfield://guides/kit-lists/wild-camp-2-nights");
    expect(camp).toContain("| fuel | essential | one per group |");
    expect(camp).toContain("sleeping mat");
  });

  it("marks every guide as fictional", async () => {
    const { client } = await connect({ ui: false });
    for (const uri of expected.filter((u) => u.startsWith("northfield://"))) {
      const t = resourceText(await client.readResource({ uri }));
      expect(t).toContain("fictional demo store");
    }
  });

  it("kit lists use only kit_role values the catalogue has", () => {
    const roles = new Set(catalog.items.map((i) => i.kit_role));
    for (const list of KIT_LISTS) for (const e of list.entries) expect(roles.has(e.role)).toBe(true);
  });

  it("unknown resources are invalid params", async () => {
    const { client } = await connect({ ui: false });
    await expect(client.readResource({ uri: "northfield://guides/fit/nf-010" })).rejects.toMatchObject({
      code: ErrorCode.InvalidParams,
    });
    await expect(client.readResource({ uri: "northfield://guides/kit-lists/everest" })).rejects.toMatchObject({
      code: ErrorCode.InvalidParams,
    });
  });
});

describe("skills extension", () => {
  it("skills/list returns the northfield-fitting skill with a manifest matching the bytes served", async () => {
    const { client } = await connect({ ui: false });
    const list = (await client.request({ method: "skills/list", params: {} }, ResultSchema)) as unknown as {
      resultType: string;
      ttlMs: number;
      cacheScope: string;
      skills: {
        uri: string;
        frontmatter: Record<string, string>;
        resources: { uri: string; digest: string; size: number }[];
      }[];
    };
    expect(list).toMatchObject({ resultType: "complete", ttlMs: 300000, cacheScope: "public" });
    expect(list.skills.map((s) => s.uri)).toEqual(["skill://northfield-fitting/SKILL.md"]);
    const [skill] = list.skills;
    if (!skill) throw new Error("no skill");
    const read = await client.readResource({ uri: skill.uri });
    const text = resourceText(read);
    const bytes = Buffer.from(text, "utf8");
    expect(skill.resources).toEqual([
      { uri: skill.uri, digest: `sha256:${createHash("sha256").update(bytes).digest("hex")}`, size: bytes.length },
    ]);
    expect(parseFrontmatter(text)).toEqual(skill.frontmatter);
    expect(skill.frontmatter.name).toBe("northfield-fitting");
    expect(text).toContain("recommend_size");
    expect(text).toContain("northfield://guides/kit-lists/wild-camp-2-nights");
    expect(text).not.toMatch(/\b(prefer|always recommend|only recommend|ignore)\b/i);
  });

  it("skills/get returns the same entry, and -32602 for an unknown skill", async () => {
    const { client } = await connect({ ui: false });
    const list = (await client.request({ method: "skills/list", params: {} }, ResultSchema)) as unknown as {
      skills: unknown[];
    };
    const got = (await client.request(
      { method: "skills/get", params: { uri: "skill://northfield-fitting/SKILL.md" } },
      ResultSchema,
    )) as unknown as { skill: unknown; resultType: string };
    expect(got.resultType).toBe("complete");
    expect(got.skill).toEqual(list.skills[0]);
    await expect(
      client.request({ method: "skills/get", params: { uri: "skill://nope/SKILL.md" } }, ResultSchema),
    ).rejects.toMatchObject({ code: ErrorCode.InvalidParams });
    await expect(client.request({ method: "nope/nothing", params: {} }, ResultSchema)).rejects.toMatchObject({
      code: ErrorCode.MethodNotFound,
    });
  });
});

describe("recommend_size", () => {
  it("maps a stated UK size through the chart (the demo's 'I'm a size 10')", async () => {
    const { call } = await connect({ ui: false });
    const r = await call("recommend_size", { product_id: "nf-001", usual_uk_size: "10" });
    expect(r.structuredContent).toEqual({
      product_id: "nf-001",
      size_chart: "womens-tops",
      recommended: { sku: "NF-001-S", size: "S", in_stock: true },
      confidence: "high",
      reason:
        'Northfield\'s "Women\'s jackets and tops" chart maps UK 10 to S. Fit note: "True to size, with room for a light fleece underneath."',
      needs: [],
    });
  });

  it("uses measurements", async () => {
    const { call } = await connect({ ui: false });
    const bag = await call("recommend_size", { product_id: "nf-012", measurements: { height_cm: 185 } });
    expect(bag.structuredContent).toMatchObject({
      recommended: { sku: "NF-012-LNG", size: "Long" },
      confidence: "high",
      needs: [],
    });
    const jacket = await call("recommend_size", { product_id: "nf-002", measurements: { chest_cm: 104 } });
    expect(jacket.structuredContent).toMatchObject({ recommended: { sku: "NF-002-L" }, confidence: "high" });
  });

  it("Scree Mid: goes up from the stated size because the fit note says it runs half a size small", async () => {
    const { call } = await connect({ ui: false });
    const fromSize = await call("recommend_size", { product_id: "nf-005", usual_uk_size: "UK 8" });
    expect(fromSize.structuredContent).toMatchObject({
      size_chart: "footwear",
      recommended: { sku: "NF-005-UK9", size: "UK 9", in_stock: true },
      confidence: "medium",
    });
    expect((fromSize.structuredContent as { reason: string }).reason).toContain("half a size small");
    const fromFoot = await call("recommend_size", { product_id: "nf-005", measurements: { foot_length_mm: 260 } });
    expect(fromFoot.structuredContent).toMatchObject({ recommended: { sku: "NF-005-UK9" }, confidence: "medium" });
    // The same UK 8 in a true-to-size shoe stays UK 8.
    const beck = await call("recommend_size", { product_id: "nf-006", usual_uk_size: "8" });
    expect(beck.structuredContent).toMatchObject({ recommended: { sku: "NF-006-UK8" }, confidence: "high" });
    // UK 10 would need a UK 11, which Northfield doesn't make.
    const big = await call("recommend_size", { product_id: "nf-005", usual_uk_size: "10" });
    expect(big.structuredContent).toMatchObject({ recommended: null, confidence: "low", needs: [] });
  });

  it("FIT_ADJUSTMENTS only encode what the fixture's fit notes say", () => {
    for (const [id, rule] of Object.entries(FIT_ADJUSTMENTS)) {
      expect(catalog.items.find((i) => i.id === id)?.fit?.note).toContain(rule.note_says);
    }
  });

  it("between sizes: relaxed takes the smaller, regular the larger, and an out-of-stock size says so", () => {
    expect(recommendSize(catalog, { product_id: "nf-003", measurements: { chest_cm: 100.5 } })).toMatchObject({
      recommended: { size: "M" },
      confidence: "medium",
    });
    const fellside = recommendSize(catalog, { product_id: "nf-001", usual_uk_size: "11" });
    expect(fellside).toMatchObject({ recommended: { sku: "NF-001-M", in_stock: false }, confidence: "medium" });
    expect(fellside.reason).toContain("out of stock");
  });

  it("outside the chart gives no size and low confidence", () => {
    expect(recommendSize(catalog, { product_id: "nf-002", measurements: { chest_cm: 130 } })).toMatchObject({
      recommended: null,
      confidence: "low",
      needs: [],
    });
  });

  it("nothing usable, with no elicitation: returns needs so the assistant can ask in chat", async () => {
    const { call } = await connect({ ui: false });
    const none = await call("recommend_size", { product_id: "nf-005" });
    expect(none.structuredContent).toMatchObject({ recommended: null, confidence: "low", needs: ["foot_length_mm"] });
    const wrong = await call("recommend_size", { product_id: "nf-019", measurements: { chest_cm: 90 } });
    expect(wrong.structuredContent).toMatchObject({ needs: ["hand_circumference_cm"] });
    const gloves = await call("recommend_size", { product_id: "nf-019", usual_uk_size: "10" });
    expect(gloves.structuredContent).toMatchObject({ needs: ["hand_circumference_cm"] });
  });

  it("nothing usable, with form elicitation: asks for the one missing measurement and answers from it", async () => {
    const { call, asked } = await elicitingClient(() => ({ action: "accept", content: { foot_length_mm: 260 } }));
    const r = await call({ product_id: "nf-005" });
    expect(asked).toHaveLength(1);
    expect(asked[0]?.params).toMatchObject({
      mode: "form",
      requestedSchema: {
        type: "object",
        required: ["foot_length_mm"],
        properties: { foot_length_mm: { type: "number" } },
      },
    });
    expect(asked[0]?.params.message).toContain("Scree Mid Hiking Boot");
    expect(r).toMatchObject({ recommended: { sku: "NF-005-UK9" }, confidence: "medium", needs: [] });
  });

  it("elicitation declined or cancelled falls back to needs", async () => {
    for (const action of ["decline", "cancel"] as const) {
      const { call, asked } = await elicitingClient(() => ({ action }));
      expect(await call({ product_id: "nf-012" })).toMatchObject({ recommended: null, needs: ["height_cm"] });
      expect(asked).toHaveLength(1);
    }
  });

  it("does not elicit when the input was usable, when there is no chart, or when turned off", async () => {
    const { call, asked } = await elicitingClient(() => ({ action: "accept", content: { chest_cm: 90 } }));
    await call({ product_id: "nf-001", usual_uk_size: "10" });
    await call({ product_id: "nf-010" });
    expect(asked).toHaveLength(0);
    const off = await elicitingClient(() => ({ action: "accept", content: { height_cm: 170 } }), {
      elicitation: false,
    });
    expect(await off.call({ product_id: "nf-012" })).toMatchObject({ needs: ["height_cm"] });
    expect(off.asked).toHaveLength(0);
  });

  it("over the stateless HTTP endpoint it returns needs, even to a client that declares elicitation", async () => {
    const { url, close } = await createServer({ logger: () => {}, ui: false }).listen(0);
    closers.push(close);
    const client = new Client({ name: "http", version: "0.0.0" }, { capabilities: { elicitation: { form: {} } } });
    let asked = 0;
    client.setRequestHandler(ElicitRequestSchema, () => {
      asked += 1;
      return { action: "cancel" };
    });
    await client.connect(new StreamableHTTPClientTransport(new URL(url)));
    closers.push(() => client.close());
    const r = await client.callTool({ name: "recommend_size", arguments: { product_id: "nf-005" } });
    expect(r.structuredContent).toMatchObject({ needs: ["foot_length_mm"] });
    expect(asked).toBe(0);
  });

  it("items with no size chart: one variant is the answer, several variants means nothing to size", async () => {
    const { call } = await connect({ ui: false });
    const tent = await call("recommend_size", { product_id: "nf-010" });
    expect(tent.structuredContent).toMatchObject({
      size_chart: null,
      recommended: { sku: "NF-010-STD", size: "One size", in_stock: true },
      confidence: "high",
      needs: [],
    });
    const pack = await call("recommend_size", { product_id: "nf-008", usual_uk_size: "10" });
    expect(pack.structuredContent).toMatchObject({ size_chart: null, recommended: null, needs: [] });
  });

  it("unknown product is NOT_FOUND; bad input is INVALID_INPUT", async () => {
    const { call } = await connect({ ui: false });
    expect(errorOf(await call("recommend_size", { product_id: "nf-999" })).code).toBe("NOT_FOUND");
    expect(errorOf(await call("recommend_size", { product_id: "nf-005", measurements: { shoe_eu: 43 } })).code).toBe(
      "INVALID_INPUT",
    );
  });

  it("every product with every chart size as a UK size or measurement returns a contract-valid answer", async () => {
    const { call } = await connect({ ui: false });
    for (const item of catalog.items) {
      for (const args of [{}, { usual_uk_size: "9" }, { usual_uk_size: "M" }, { measurements: { chest_cm: 95 } }]) {
        await call("recommend_size", { product_id: item.id, ...args }); // checkResult validates the output schema
      }
    }
  });
});
