import resources from "@/data/resources.json";
import stages from "@/data/stages.json";
import type { OwnBuild } from "@/lib/builds";

/**
 * The loot filter as a short list of choices. The app and the MCP server both edit it, and it is
 * stored in one JSON file. `src-tauri/src/recipe.rs` has the same shape and checks every change.
 */
export interface Recipe {
  name: string;
  strictness: Strictness;
  /** Ids of the built-in and own builds that are on. */
  builds: string[];
  ownBuilds: OwnBuild[];
  /** Highlight items worth at least this many Exalted Orbs. */
  highlightAt: number;
  /** Lowest item level of rare gear to highlight for builds. */
  minItemLevel: number;
  /** Resources that are not listed are shown. */
  resources: Partial<Record<string, Visibility>>;
  rules: Rule[];
  /** Save the game's filter file after every change. */
  autoSave: boolean;
}

export type Visibility = "show" | "valuable" | "hide";
export type RuleAction = "highlight" | "show" | "hide";
export type RuleColor = "gold" | "teal" | "red" | "blue" | "purple" | "white";
export type RuleRarity = "Normal" | "Magic" | "Rare" | "Unique";

export interface Rule {
  id: string;
  note: string;
  action: RuleAction;
  items: string[];
  classes: string[];
  rarities: RuleRarity[];
  minItemLevel: number | null;
  minStackSize: number | null;
  minQuality: number | null;
  minSockets: number | null;
  color: RuleColor;
  sound: boolean;
}

export const STRICTNESS = [
  { id: "soft", label: "Soft", hint: "Shows almost everything. Good for the campaign." },
  { id: "regular", label: "Regular", hint: "Hides only clear junk. Good for early maps." },
  { id: "semi-strict", label: "Semi-strict", hint: "Good for steady mapping." },
  { id: "strict", label: "Strict", hint: "Hides most rare gear on weak bases." },
  { id: "very-strict", label: "Very strict", hint: "For fast farming." },
  { id: "uber-strict", label: "Uber strict", hint: "Only valuable drops." },
  { id: "uber-plus-strict", label: "Uber plus strict", hint: "Only very valuable drops." },
] as const;
export type Strictness = (typeof STRICTNESS)[number]["id"];

/** Settings for a part of the game, applied together with one click. */
export interface Stage {
  id: string;
  label: string;
  hint: string;
  strictness: Strictness;
  highlightAt: number;
  minItemLevel: number;
  /** Area level of the drops in the preview. */
  areaLevel: number;
}
export const STAGES = stages as Stage[];

/** The stage whose settings the filter has now, if any. */
export const currentStage = (recipe: Recipe) =>
  STAGES.find((stage) => stage.strictness === recipe.strictness && stage.highlightAt === recipe.highlightAt && stage.minItemLevel === recipe.minItemLevel);

export interface Resource {
  id: string;
  label: string;
  example: string;
  /** Whether "valuable only" works, which needs prices. */
  priced: boolean;
  classes: string[];
  names: string[];
  /** poe.ninja categories, for items NeverSink's filter does not name. */
  categories: string[];
}
export const RESOURCES: Resource[] = resources;

/** A new rule for one item, as added from the app. */
export function itemRule(id: string, item: string, action: RuleAction): Rule {
  return {
    id,
    note: "",
    action,
    items: [item],
    classes: [],
    rarities: [],
    minItemLevel: null,
    minStackSize: null,
    minQuality: null,
    minSockets: null,
    color: "gold",
    sound: action === "highlight",
  };
}

export function nextRuleId(rules: Rule[]): string {
  const numbers = rules.map((rule) => Number(rule.id.replace("rule-", ""))).filter(Number.isFinite);
  return `rule-${Math.max(0, ...numbers) + 1}`;
}

/** What a rule matches, in words. */
export function describeRule(rule: Rule): string {
  const list = (values: string[]) => (values.length > 3 ? `${values.slice(0, 3).join(", ")} and ${values.length - 3} more` : values.join(", "));
  const what = [list(rule.rarities), list(rule.items) || list(rule.classes) || "items"].filter(Boolean).join(" ");
  const limits = [
    rule.items.length > 0 && rule.classes.length > 0 && `in ${list(rule.classes)}`,
    rule.minItemLevel !== null && `item level ${rule.minItemLevel}+`,
    rule.minStackSize !== null && `stacks of ${rule.minStackSize}+`,
    rule.minQuality !== null && `quality ${rule.minQuality}+`,
    rule.minSockets !== null && `${rule.minSockets}+ sockets`,
  ].filter(Boolean);
  return [what, ...limits].join(", ");
}
