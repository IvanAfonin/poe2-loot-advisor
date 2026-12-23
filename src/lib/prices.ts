import type { Item } from "@/lib/item/types";

export interface League {
  id: string;
  name: string;
}

export interface Price {
  name: string;
  category: string;
  unique: boolean;
  divine: number;
  baseType: string | null;
  variant: string | null;
  corrupted: boolean;
  listings: number | null;
  thin?: boolean;
}

export interface Prices {
  league: string;
  fetchedAt: number;
  exaltedPerDivine: number;
  chaosPerDivine: number;
  prices: Price[];
  missing: string[];
}

export interface Quote {
  low: number;
  high: number;
  /** Too few trades to trust the price. */
  thin: boolean;
}

/** Prices indexed for lookup. All amounts are in Exalted Orbs. */
export class PriceBook {
  private readonly byName = new Map<string, Price[]>();
  readonly source: Prices;

  constructor(source: Prices) {
    this.source = source;
    for (const price of source.prices) {
      const key = price.name.toLowerCase();
      this.byName.set(key, [...(this.byName.get(key) ?? []), price]);
    }
  }

  toExalted(divine: number): number {
    return divine * this.source.exaltedPerDivine;
  }

  /** Price range for a unique, narrowed to the item's base and corruption when those are listed. */
  unique(name: string, baseType?: string | null, corrupted?: boolean): Quote | null {
    let found = (this.byName.get(name.toLowerCase()) ?? []).filter((price) => price.unique);
    if (found.length === 0) return null;
    const narrow = (test: (price: Price) => boolean) => {
      const kept = found.filter(test);
      if (kept.length > 0) found = kept;
    };
    if (baseType) narrow((price) => price.baseType === baseType);
    if (corrupted !== undefined) narrow((price) => price.corrupted === corrupted);
    const values = found.map((price) => this.toExalted(price.divine));
    return { low: Math.min(...values), high: Math.max(...values), thin: found.some((price) => price.thin) };
  }

  /** Price of one stackable item, gem, rune or fragment. */
  exchange(name: string): Quote | null {
    const found = (this.byName.get(name.toLowerCase()) ?? []).find((price) => !price.unique);
    if (!found) return null;
    const value = this.toExalted(found.divine);
    return { low: value, high: value, thin: found.thin ?? false };
  }

  forItem(item: Item): Quote | null {
    if (item.rarity === "Unique") return this.unique(item.name, item.baseType, item.corrupted);
    if (item.rarity === "Magic" || item.rarity === "Rare") return null;
    return this.exchange(item.name);
  }
}

export function formatExalted(value: number, exaltedPerDivine?: number): string {
  if (exaltedPerDivine && value >= exaltedPerDivine) {
    return `${round(value / exaltedPerDivine)} div`;
  }
  return value < 0.01 ? "<0.01 ex" : `${round(value)} ex`;
}

/** Reads a price a player types, such as "3", "3 ex" or "1.5 div", in Exalted Orbs. */
export function parseExalted(text: string, exaltedPerDivine?: number): number | null {
  const match = text.trim().toLowerCase().replace(/,(?=\d{3}(?!\d))/g, "").replace(",", ".").match(/^(\d+(?:\.\d+)?|\.\d+)\s*(d|div|divine|e|ex|exalted)?s?$/);
  if (!match) return null;
  const divine = match[2]?.startsWith("d");
  if (divine && !exaltedPerDivine) return null;
  return Number(match[1]) * (divine ? exaltedPerDivine! : 1);
}

/** A price at one moment. The rate is Exalted Orbs per Divine Orb. */
export interface Snapshot {
  exalted: number;
  rate: number;
}

/**
 * How much a price changed, where 0.2 means 20% more. Prices of a Divine Orb and up are compared
 * in Divine Orbs, because the exalted price of everything moves when the exchange rate does.
 */
export function priceChange(before: Snapshot, now: Snapshot): number | null {
  if (before.exalted <= 0 || before.rate <= 0 || now.rate <= 0) return null;
  const inDivine = now.exalted >= now.rate;
  const change = inDivine ? now.exalted / now.rate / (before.exalted / before.rate) - 1 : now.exalted / before.exalted - 1;
  // Below this it is noise.
  return Math.abs(change) >= 0.05 ? change : null;
}

function round(value: number): string {
  const digits = value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return value.toLocaleString("en-US", { maximumFractionDigits: digits });
}
