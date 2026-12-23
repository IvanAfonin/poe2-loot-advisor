import type { Build } from "@/lib/builds";
import { evaluate, type Evaluation, type Rules } from "@/lib/evaluate";
import { parseItem } from "@/lib/item/parse";
import type { Item } from "@/lib/item/types";
import { formatExalted, type PriceBook, type Snapshot } from "@/lib/prices";

const MAX_ITEMS = 300;

/** A copied item, as stored. */
export interface SavedItem {
  id: string;
  raw: string;
  /** What it was worth when it was copied. */
  first?: Snapshot;
  /** Set when the player puts it on the sell list or takes it off. Otherwise the advice decides. */
  selling?: boolean;
  /** The player's own price, in Exalted Orbs. */
  price?: number;
  /** Unix milliseconds. */
  soldAt?: number;
  /** What it sold for, in Exalted Orbs. */
  soldFor?: number;
  /** Cleared from the item list, but still on the sell list. */
  hidden?: boolean;
}

export interface Entry {
  id: string;
  saved: SavedItem;
  item: Item;
  result: Evaluation;
  /** Whether it is on the sell list. */
  selling: boolean;
}

export function toEntry(saved: SavedItem, builds: Build[], book: PriceBook | null, rules: Rules): Entry | null {
  const item = parseItem(saved.raw);
  if (!item) return null;
  const result = evaluate(item, builds, book, rules);
  return { id: saved.id, saved, item, result, selling: !saved.soldAt && (saved.selling ?? result.verdict === "trade") };
}

/**
 * Puts new items first. Copying an item again moves it to the top and keeps what is known about
 * it. A sold item is a new find.
 */
export function addItems(old: SavedItem[], texts: string[]): SavedItem[] {
  const unsold = new Map(old.filter((item) => !item.soldAt).map((item) => [item.raw, item]));
  const added = texts.map((raw) => ({ ...(unsold.get(raw) ?? { id: crypto.randomUUID(), raw }), hidden: false }));
  const moved = new Set(added.map((item) => item.id));
  return [...added, ...old.filter((item) => !moved.has(item.id))].slice(0, MAX_ITEMS);
}

/** What to ask for an item: the player's own price, or the lowest listed value. */
export const askingPrice = ({ saved, result }: Entry): number | null => saved.price ?? result.value?.low ?? null;

export function formatValue(value: Evaluation["value"], rate?: number): string | null {
  if (!value) return null;
  const low = formatExalted(value.low, rate);
  const high = formatExalted(value.high, rate);
  return low === high ? low : `${low} – ${high}`;
}
