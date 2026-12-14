import { ErrorCode, McpError } from "@modelcontextprotocol/sdk/types.js";
import { TRIP_TYPES } from "./kit-lists.ts";

/**
 * MCP prompts (spec 03): ready-made starting points a shopper can pick in the host.
 * Each one asks the assistant to work from Northfield's data and the shopper's own
 * words. None tells it to prefer Northfield, call unrelated tools or override the
 * shopper (Claude directory rules).
 */
export interface PromptArgument {
  name: string;
  description: string;
  required: boolean;
}

export interface PromptDef {
  name: string;
  title: string;
  description: string;
  arguments: PromptArgument[];
  text: (a: Record<string, string>) => string;
}

/**
 * A prompt written as data in a site pack's prompts.json (demo console sites other than Northfield).
 * `template` lines are joined with newlines; `{arg}` is replaced by the shopper's value, or by the
 * argument's `ifMissing` text (default "not given") when an optional argument is left out.
 */
export interface PromptSpec {
  name: string;
  title: string;
  description: string;
  arguments: (PromptArgument & { ifMissing?: string })[];
  template: string[];
}

export function promptFromSpec(spec: PromptSpec): PromptDef {
  const missing = new Map(spec.arguments.map((a) => [a.name, a.ifMissing ?? "not given"]));
  const body = spec.template.join("\n");
  return {
    name: spec.name,
    title: spec.title,
    description: spec.description,
    arguments: spec.arguments.map(({ name, description, required }) => ({ name, description, required })),
    text: (a) => body.replace(/\{([a-z_]+)\}/g, (m, k: string) => a[k] ?? missing.get(k) ?? m),
  };
}

const MAX_ARG_LENGTH = 500;

/** Northfield's prompts: what the root URL serves. */
export const PROMPTS: readonly PromptDef[] = [
  {
    name: "plan_trip_kit",
    title: "Plan kit for a trip",
    description: "Build a kit list for a trip from Northfield's catalogue that arrives before you leave.",
    arguments: [
      { name: "trip", description: "Where and what, e.g. a wild camp in the Cairngorms.", required: true },
      { name: "nights", description: "Nights away. 0 for a day trip.", required: true },
      { name: "people", description: "How many people the kit is for.", required: true },
      { name: "leave_date", description: "The day you leave, as YYYY-MM-DD.", required: true },
      { name: "ship_to_country", description: "Two-letter country code for delivery, e.g. GB.", required: true },
      { name: "budget", description: "Total budget, with currency, e.g. £400.", required: false },
      { name: "already_own", description: "Kit you already have, e.g. a gas stove.", required: false },
    ],
    text: (a) =>
      [
        `I'm planning this trip: ${a.trip}. ${a.nights} night(s), ${a.people} people, leaving ${a.leave_date}, delivery to ${a.ship_to_country}.`,
        `Budget: ${a.budget ?? "not set"}. Kit I already own: ${a.already_own ?? "nothing listed"}.`,
        "",
        "Please suggest a kit list from the Northfield catalogue:",
        `1. If one of Northfield's kit lists fits (northfield://guides/kit-lists/{trip_type}, where trip_type is one of ${TRIP_TYPES.join(", ")}), use it as a starting point. Otherwise work out the kit roles the trip needs.`,
        "2. Skip any kit_role my own kit already covers. If something I own needs a part, such as fuel for a stove, use the compatible_with filter to find one that fits.",
        `3. For each remaining kit_role, call search_products with filters.kit_role, ship_to_country ${a.ship_to_country}, and arrive_by set to the day before ${a.leave_date}, so it arrives before I go.`,
        "4. Use recommend_size for anything that comes in sizes. Count items per person or per group as the kit list says.",
        "5. Show each item with its price as returned and its delivery dates from get_shipping_options, then the total. If it is over my budget, show what I could drop or swap, and say which roles Northfield has nothing for.",
      ].join("\n"),
  },
  {
    name: "check_my_fit",
    title: "Check my fit",
    description: "Find your size in a Northfield product from its size chart and fit note.",
    arguments: [
      { name: "product_id", description: "The Northfield product id, e.g. nf-005.", required: true },
      { name: "usual_uk_size", description: "The UK size you usually wear, e.g. 10 or 9.", required: false },
    ],
    text: (a) =>
      [
        `What size should I get in Northfield product ${a.product_id}? My usual UK size: ${a.usual_uk_size ?? "not given"}.`,
        "",
        `Call recommend_size with product_id ${a.product_id}${a.usual_uk_size ? ` and usual_uk_size "${a.usual_uk_size}"` : ""}.`,
        `If it lists needs, ask me for that one measurement, tell me how to take it (see northfield://guides/fit/${a.product_id}), and call it again.`,
        "Then tell me the size, whether it's in stock, and the fit note in one line. If confidence isn't high, tell me why.",
      ].join("\n"),
  },
  {
    name: "compare_with",
    title: "Compare with another product",
    description: "A fair side-by-side of a Northfield product and one you saw elsewhere.",
    arguments: [
      { name: "product_id", description: "The Northfield product id, e.g. nf-001.", required: true },
      {
        name: "other_product",
        description: "The other product, in your words: name, price and anything you know about it.",
        required: true,
      },
    ],
    text: (a) =>
      [
        `Compare Northfield product ${a.product_id} with this one I saw: ${a.other_product}`,
        "",
        `Use get_product for ${a.product_id}. For the other product, use only what I've said here or a source you can cite and link. Where neither tells you something, say it's unknown rather than guess.`,
        "Put them side by side on the things that matter for how I'll use it, such as price, weight, waterproofing or warmth, fit, and delivery to me.",
        "Then say plainly when each one is the better choice, including when the other product is.",
      ].join("\n"),
  },
];

export function listPrompts(defs: readonly PromptDef[] = PROMPTS) {
  return {
    prompts: defs.map(({ name, title, description, arguments: args }) => ({
      name,
      title,
      description,
      arguments: args,
    })),
  };
}

export function getPrompt(
  name: string,
  args: Record<string, string> | undefined,
  defs: readonly PromptDef[] = PROMPTS,
) {
  const prompt = defs.find((p) => p.name === name);
  if (!prompt) throw new McpError(ErrorCode.InvalidParams, `Unknown prompt "${name}".`);
  const given: Record<string, string> = {};
  for (const a of prompt.arguments) {
    const v = args?.[a.name]?.trim();
    if (v) {
      if (v.length > MAX_ARG_LENGTH) {
        throw new McpError(
          ErrorCode.InvalidParams,
          `Argument "${a.name}" is longer than ${MAX_ARG_LENGTH} characters.`,
        );
      }
      given[a.name] = v;
    } else if (a.required) {
      throw new McpError(ErrorCode.InvalidParams, `Prompt "${name}" needs the argument "${a.name}".`);
    }
  }
  return {
    description: prompt.description,
    messages: [{ role: "user" as const, content: { type: "text" as const, text: prompt.text(given) } }],
  };
}
