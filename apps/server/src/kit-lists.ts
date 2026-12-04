import type { KitRole } from "@agent-ready/contracts";

/**
 * Northfield's own kit lists, served as northfield://guides/kit-lists/{trip_type}.
 * Fictional advice written for the demo store (spec 03). Every line is general
 * packing advice, mapped to the catalogue's kit_role values; none makes a claim
 * about a real product, brand or shop.
 */
export interface KitListEntry {
  role: KitRole;
  need: "essential" | "recommended" | "optional";
  /** How many: one per person, or one shared by the group. */
  per: "person" | "group";
  advice: string;
}

export interface KitList {
  id: string;
  title: string;
  summary: string;
  entries: KitListEntry[];
  /** Things the list calls for that Northfield does not sell. */
  not_sold_here: string[];
}

export const KIT_LISTS: readonly KitList[] = [
  {
    id: "wild-camp-2-nights",
    title: "Wild camp, two nights",
    summary:
      "Two nights out in the hills, carrying everything. Pack for wet and cold even in summer, and keep the load light enough to carry all day.",
    entries: [
      {
        role: "shelter",
        need: "essential",
        per: "group",
        advice: "One tent for the group, sized for the number of people sleeping in it.",
      },
      {
        role: "sleep",
        need: "essential",
        per: "person",
        advice: "A sleeping bag each, rated for the coldest night forecast. Check the length against your height.",
      },
      {
        role: "cooking",
        need: "essential",
        per: "group",
        advice: "One stove is usually enough for two people. Skip this if you already have one.",
      },
      {
        role: "fuel",
        need: "essential",
        per: "group",
        advice:
          "Gas that fits your stove. Allow one 230 g canister for two people over two nights; take a spare in cold weather.",
      },
      {
        role: "carry",
        need: "essential",
        per: "person",
        advice: "A 40 to 50 litre pack each, fitted to your back length.",
      },
      {
        role: "shell",
        need: "essential",
        per: "person",
        advice: "A waterproof jacket each, with room for a warm layer underneath.",
      },
      {
        role: "insulation",
        need: "recommended",
        per: "person",
        advice: "A warm layer for camp in the evening and early morning.",
      },
      { role: "light", need: "essential", per: "person", advice: "A headtorch each, charged before you go." },
      { role: "hydration", need: "essential", per: "person", advice: "At least one litre of water capacity each." },
      {
        role: "footwear",
        need: "essential",
        per: "person",
        advice: "Boots you have already walked in. New boots need breaking in before a multi-day trip.",
      },
      { role: "socks", need: "essential", per: "person", advice: "Two pairs each, so one can dry." },
      { role: "headwear", need: "recommended", per: "person", advice: "A warm hat for sleeping and cold mornings." },
    ],
    not_sold_here: ["sleeping mat", "map and compass", "first aid kit", "water treatment"],
  },
  {
    id: "winter-day-hike",
    title: "Winter day hike",
    summary:
      "A day walk in cold weather with short daylight. Layers you can add and remove matter more than one heavy coat.",
    entries: [
      { role: "shell", need: "essential", per: "person", advice: "A waterproof jacket each." },
      {
        role: "midlayer",
        need: "recommended",
        per: "person",
        advice: "A breathable layer to walk in when it is cold but dry.",
      },
      {
        role: "insulation",
        need: "essential",
        per: "person",
        advice: "A warm layer to put on when you stop.",
      },
      { role: "footwear", need: "essential", per: "person", advice: "Waterproof boots with a grippy sole." },
      { role: "socks", need: "essential", per: "person", advice: "Warm socks, and a spare pair in your pack." },
      { role: "headwear", need: "essential", per: "person", advice: "A warm hat." },
      { role: "gloves", need: "essential", per: "person", advice: "Gloves you can keep on while using your phone." },
      {
        role: "light",
        need: "essential",
        per: "person",
        advice: "A headtorch each. Winter days are short and walks often finish in the dark.",
      },
      { role: "hydration", need: "recommended", per: "person", advice: "An insulated bottle for a hot drink." },
      { role: "carry", need: "essential", per: "person", advice: "A 20 to 30 litre daypack for the spare layers." },
      { role: "poles", need: "optional", per: "person", advice: "Poles help on steep or slippery descents." },
    ],
    not_sold_here: [
      "map and compass",
      "first aid kit",
      "winter skills and equipment for snow or ice on the hills; check the forecast and conditions before you go",
    ],
  },
  {
    id: "summer-day-hike",
    title: "Summer day hike",
    summary: "A day walk in mild weather. Travel light, but carry a waterproof: hill weather changes quickly.",
    entries: [
      { role: "carry", need: "essential", per: "person", advice: "A 20 to 30 litre daypack." },
      {
        role: "shell",
        need: "essential",
        per: "person",
        advice: "A light waterproof jacket, even if the forecast is dry.",
      },
      {
        role: "footwear",
        need: "essential",
        per: "person",
        advice: "Trail shoes for dry paths, or boots for rocky or wet ground.",
      },
      { role: "socks", need: "recommended", per: "person", advice: "Walking socks that fit your shoes." },
      { role: "hydration", need: "essential", per: "person", advice: "At least one litre of water each." },
      { role: "light", need: "optional", per: "person", advice: "A headtorch in case the walk runs late." },
      { role: "headwear", need: "optional", per: "person", advice: "A warm hat for summits and breaks." },
    ],
    not_sold_here: ["map and compass", "first aid kit", "sun cream", "sun hat"],
  },
];

export const TRIP_TYPES = KIT_LISTS.map((l) => l.id);
