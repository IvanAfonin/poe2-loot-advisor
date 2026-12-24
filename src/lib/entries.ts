import type { Build } from "@/lib/builds";
import { evaluate, type Evaluation, type Rules } from "@/lib/evaluate";
import { parseItem } from "@/lib/item/parse";
import type { Item } from "@/lib/item/types";
import { formatExalted, type PriceBook, priceChange, type Snapshot } from "@/lib/prices";

const MAX_ITEMS = 300;

/** A copied item, as stored. */
export interface SavedItem {
  id: string;
  raw: string;
  /** Unix milliseconds. */
  copiedAt?: number;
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

const STACK_SIZE = /^Stack Size: ([\d,]+)/m;

/** The text without the size of the stack, which is the same for a stack that grew or shrank. */
const withoutSize = (raw: string) => raw.replace(STACK_SIZE, "");
const stackSize = (raw: string) => Number(STACK_SIZE.exec(raw)?.[1].replaceAll(",", "") ?? 1);

/** An item that was copied again. What is known about a whole stack follows its new size. */
function copiedAgain(old: SavedItem, raw: string): SavedItem {
  if (old.raw === raw) return old;
  const growth = stackSize(raw) / stackSize(old.raw);
  return {
    ...old,
    raw,
    price: old.price && old.price * growth,
    first: old.first && { ...old.first, exalted: old.first.exalted * growth },
  };
}

/**
 * Puts new items first. Copying an item again moves it to the top and keeps what is known about
 * it, so it never counts twice. For a stack, the last copied size counts. A sold item is a new find.
 */
export function addItems(old: SavedItem[], texts: string[]): SavedItem[] {
  const unsold = new Map<string, SavedItem>();
  for (const item of old) {
    const key = withoutSize(item.raw);
    if (!item.soldAt && !unsold.has(key)) unsold.set(key, item);
  }
  // The newest text comes first.
  const newest = texts.filter((raw, index) => texts.findIndex((other) => withoutSize(other) === withoutSize(raw)) === index);
  const added = newest.map((raw) => {
    const known = unsold.get(withoutSize(raw));
    return { ...(known ? copiedAgain(known, raw) : { id: crypto.randomUUID(), raw }), copiedAt: Date.now(), hidden: false };
  });
  const replaced = new Set(added.map(({ raw }) => withoutSize(raw)));
  return [...added, ...old.filter((item) => item.soldAt || !replaced.has(withoutSize(item.raw)))].slice(0, MAX_ITEMS);
}

/** What to ask for an item: the player's own price, or the lowest listed value. */
export const askingPrice = ({ saved, result }: Entry): number | null => saved.price ?? result.value?.low ?? null;

export function changeOf({ saved: { first }, result: { value } }: Entry, rate?: number): number | null {
  return first && value && rate ? priceChange(first, { exalted: value.low, rate }) : null;
}

/** The item to sell first: the one that rose most, or else the one that is dropping fastest. */
export function sellNow(selling: Entry[], rate?: number): { entry: Entry; change: number } | null {
  const moved = selling.flatMap((entry) => {
    const change = changeOf(entry, rate);
    return change === null ? [] : [{ entry, change }];
  });
  if (moved.length === 0) return null;
  const best = moved.reduce((a, b) => (b.change > a.change ? b : a));
  return best.change > 0 ? best : moved.reduce((a, b) => (b.change < a.change ? b : a));
}

/** What was copied and sold since the session started, in Exalted Orbs. */
export function sessionTotals(entries: Entry[], start: number): { found: number; items: number; sold: number } {
  const found = entries.filter(({ saved }) => (saved.copiedAt ?? 0) >= start);
  return {
    found: found.reduce((sum, entry) => sum + (entry.saved.soldFor ?? askingPrice(entry) ?? 0), 0),
    items: found.length,
    sold: entries.reduce((sum, { saved }) => sum + ((saved.soldAt ?? 0) >= start ? (saved.soldFor ?? 0) : 0), 0),
  };
}

export function formatValue(value: Evaluation["value"], rate?: number): string | null {
  if (!value) return null;
  const low = formatExalted(value.low, rate);
  const high = formatExalted(value.high, rate);
  return low === high ? low : `${low} – ${high}`;
}
