import { type Dispatch, type SetStateAction, useEffect, useRef } from "react";
import { toast } from "sonner";
import { isDesktop, onItemChanges, publishItems, takeItemChanges } from "@/lib/backend";
import { askingPrice, type Entry, type SavedItem } from "@/lib/entries";
import type { PriceBook } from "@/lib/prices";
import { applyChanges, shareItems } from "@/lib/share";

/** Lets a connected AI app read the copied items, and applies the changes it makes. */
export function useSharedItems(entries: Entry[], book: PriceBook | null, setSaved: Dispatch<SetStateAction<SavedItem[]>>) {
  const current = useRef(entries);
  useEffect(() => {
    current.current = entries;
  }, [entries]);

  useEffect(() => {
    if (!isDesktop) return;
    // Copying several items in a row should write the file once.
    const timer = setTimeout(() => publishItems(shareItems(entries, book)).catch(console.error), 200);
    return () => clearTimeout(timer);
  }, [entries, book]);

  useEffect(() => {
    if (!isDesktop) return;
    const take = async () => {
      const changes = await takeItemChanges();
      if (changes.length === 0) return;
      const before = current.current;
      const prices = new Map(before.map((entry) => [entry.id, askingPrice(entry)]));
      setSaved((old) => applyChanges(old, changes, prices, Date.now()));

      const touched = new Map(before.filter(({ id }) => changes.some((change) => change.id === id)).map(({ id, saved }) => [id, saved]));
      const [first] = before.filter(({ id }) => touched.has(id));
      if (!first) return;
      toast(touched.size === 1 ? `An AI app changed ${first.item.name}` : `An AI app changed ${touched.size} items`, {
        duration: 15_000,
        action: { label: "Undo", onClick: () => setSaved((old) => old.map((item) => touched.get(item.id) ?? item)) },
      });
    };
    const run = () => void take().catch(console.error);
    // Changes can wait from a time when the app was closed. The desktop side repeats the event for them.
    return onItemChanges(run);
  }, [setSaved]);
}
