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
  /**
   * Change since a week ago in percent, for each of the last 7 days. The newest comes last. It is
   * measured in Divine Orbs, so use `PriceBook.trend`.
   */
  trend?: number[];
  /** How much was traded, in Divine Orbs. Unknown for uniques. */
  traded?: number | null;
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

/** In Divine Orbs. */
const MIN_TRADED = 200;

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

  /** The listing of one stackable item. */
  listing(name: string): Price | null {
    return (this.byName.get(name.toLowerCase()) ?? []).find((price) => !price.unique) ?? null;
  }

  /**
   * Change since a week ago in percent, day by day, in the currency that the price is shown in:
   * Divine Orbs from one Divine Orb up, and Exalted Orbs below that.
   */
  trend(price: Price): number[] {
    const isDivine = price.name === "Divine Orb";
    if (!isDivine && price.divine >= 1) return price.trend ?? [];
    const exalted = (this.listing("Exalted Orb")?.trend ?? []).filter((change) => change > -100);
    // poe.ninja measures Divine Orbs in Chaos Orbs, so its own numbers don't fit here.
    const own = isDivine ? exalted.map(() => 0) : (price.trend ?? []);
    // Days without trades are missing, so line them up from the newest.
    const days = Math.min(own.length, exalted.length);
    return days === 0 ? [] : own.slice(-days).map((change, day) => ((1 + change / 100) / (1 + exalted.slice(-days)[day] / 100) - 1) * 100);
  }

  /** Change over the last 7 days in percent. */
  change(price: Price): number | null {
    return this.trend(price).at(-1) ?? null;
  }

  /** The most valuable things that can drop and that people actually buy. */
  mostValuable(unique: boolean, count: number): Price[] {
    const best = new Map<string, Price>();
    for (const price of this.source.prices) {
      if (price.unique !== unique || price.thin || price.corrupted || (!unique && (price.traded ?? 0) < MIN_TRADED)) continue;
      // Players make these bases themselves, so they never drop.
      if (/^Rune(forged|mastered) /.test(price.baseType ?? "")) continue;
      // Uniques can have several versions. The cheapest is what an average drop is worth.
      const other = best.get(price.name);
      if (!other || price.divine < other.divine) best.set(price.name, price);
    }
    return [...best.values()].sort((a, b) => b.divine - a.divine).slice(0, count);
  }

  /** Names of everything stackable that has a price. */
  names(): string[] {
    return this.source.prices.filter((price) => !price.unique).map((price) => price.name).sort();
  }

  /** What moved most over the last week, biggest first. Leaves out items that hardly trade. */
  movers(count: number): Price[] {
    return this.source.prices
      .filter((price) => !price.unique && !price.thin && (price.traded ?? 0) >= MIN_TRADED && Math.abs(this.change(price) ?? 0) >= 10)
      .sort((a, b) => Math.abs(this.change(b)!) - Math.abs(this.change(a)!))
      .slice(0, count);
  }

  /** Price of one stackable item, gem, rune or fragment. */
  exchange(name: string): Quote | null {
    const found = this.listing(name);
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
  if (value === 0) return "0 ex";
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
