import { buildTitle } from "@/lib/builds";
import { askingPrice, changeOf, type Entry, type SavedItem } from "@/lib/entries";
import type { PriceBook } from "@/lib/prices";

/** A change from an AI app. `src-tauri/src/items.rs` has the same shape and checks it. */
export interface ItemChange {
  id: string;
  selling?: boolean;
  priceExalted?: number;
  sold?: boolean;
  soldForExalted?: number;
}

const round = (value: number) => Number(value.toPrecision(4));
const date = (time?: number) => (time ? new Date(time).toISOString() : null);

/** The items as an AI app sees them. The names are written out, because it has no other context. */
export function shareItems(entries: Entry[], book: PriceBook | null) {
  const rate = book?.source.exaltedPerDivine;
  return {
    league: book?.source.league ?? null,
    exaltedPerDivine: rate ? round(rate) : null,
    pricesFrom: date(book ? book.source.fetchedAt * 1000 : undefined),
    items: entries.map((entry) => {
      const { saved, item, result, selling } = entry;
      const change = changeOf(entry, rate);
      return {
        id: saved.id,
        name: item.name,
        base: item.baseType,
        class: item.itemClass,
        rarity: item.rarity,
        stackSize: item.stackSize,
        itemLevel: item.itemLevel ?? null,
        corrupted: item.corrupted,
        advice: result.verdict,
        reason: result.reason,
        valueExalted: result.value && { low: round(result.value.low), high: round(result.value.high) },
        changePercent: change === null ? null : Math.round(change * 100),
        modifierScore: result.score,
        modifiers: item.mods.map((mod) => (mod.tier ? `${mod.text} (tier ${mod.tier})` : mod.text)),
        fitsBuilds: result.builds.map(({ build, score }) => `${buildTitle(build)} (${score}%)`),
        onSellList: selling,
        askingPriceExalted: askingPrice(entry),
        copiedAt: date(saved.copiedAt),
        soldAt: date(saved.soldAt),
        soldForExalted: saved.soldFor ?? null,
      };
    }),
  };
}

/** Applies changes in order. Ids that no longer exist are skipped. */
export function applyChanges(saved: SavedItem[], changes: ItemChange[], prices: Map<string, number | null>, now: number): SavedItem[] {
  return saved.map((item) =>
    changes
      .filter(({ id }) => id === item.id)
      .reduce<SavedItem>((old, change) => {
        const next = { ...old };
        if (change.selling !== undefined) {
          next.selling = change.selling;
          if (!change.selling) next.hidden = false;
        }
        if (change.priceExalted !== undefined) next.price = change.priceExalted || undefined;
        if (change.sold === true) {
          next.soldAt = old.soldAt ?? now;
          next.soldFor = change.soldForExalted ?? old.soldFor ?? next.price ?? prices.get(item.id) ?? undefined;
        } else if (change.sold === false) {
          next.soldAt = undefined;
          next.soldFor = undefined;
          next.selling = change.selling ?? true;
        }
        return next;
      }, item),
  );
}
